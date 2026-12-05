// Session engine: (state, utterance) -> (new state, what to say, effects). No UI, no audio.
import { parseUtterance, extractName, CANNED, ParseEvent, ParseResult } from "./parse";
import { parseDateAt, speakDate, toISO } from "./dates";
import { inRange, roundQuarter, validMoney } from "./validate";
import { fmtInches, orderMessage, readyMessage } from "./whatsapp";
import type { Repo } from "./repo";
import {
  BLOUSE_FIELDS,
  CORE_FIELDS,
  isCore,
  FieldEntry,
  FieldKey,
  NewCustomer,
  Snapshot,
  Customer,
  FIELD_LABELS,
  FitNote,
  MeasurementSet,
  MeasurementValues,
  NUMERIC_FIELDS,
  NumericField,
  Order,
  Session,
} from "./types";

export type GlobalIntent =
  | { k: "recall"; name: string }
  | { k: "ready"; name: string }
  | { k: "delivered"; name: string }
  /** Home mic: "Priya, new blouse" / "Priya blouse alavu" starts an order for her and goes to Measure. */
  | { k: "newOrder"; name: string; garment: string }
  | { k: "trial"; name: string; field: NumericField; value: number; dir: string; garment?: string };

export interface EngineState {
  session: Session | null;
  pending?: { intent: GlobalIntent; candidateIds: string[] };
}

export type Effect =
  | { type: "recall"; customerIds: string[] }
  | { type: "today"; orderIds: string[] }
  | { type: "saved"; orderId: string; customerId: string; whatsapp?: { phone: string; text: string } }
  | { type: "ready"; orderId: string; whatsapp?: { phone: string; text: string }; noConsent?: boolean }
  | { type: "fitNote"; noteId: string; customerId: string }
  | { type: "chooseCustomer"; candidateIds: string[] }
  | { type: "practiceDone" }
  | { type: "needOrder" }
  | { type: "delivered"; orderId: string }
  | { type: "cancelled" };

export interface Result {
  state: EngineState;
  /** Spoken aloud. Only when Alavu needs something: a doubtful value, a missing core field, the final confirmation. */
  say?: string;
  /** Shown on screen only, never spoken. */
  show?: string;
  effects: Effect[];
}

export interface Ctx {
  repo: Repo;
  today: Date;
  now?: () => string;
  newId?: () => string;
  /** Speech-to-text confidence 0..1 when known. Below 0.6 every number heard is marked for checking. */
  confidence?: number;
}

const nowOf = (ctx: Ctx) => (ctx.now ? ctx.now() : new Date().toISOString());
const idOf = (ctx: Ctx) => (ctx.newId ? ctx.newId() : crypto.randomUUID());
const isNumeric = (f: string): f is NumericField => (NUMERIC_FIELDS as readonly string[]).includes(f);
const label = (f: NumericField) => FIELD_LABELS[f].en;

export function newSession(ctx: Ctx, mode: Session["mode"] = "live"): Session {
  const t = nowOf(ctx);
  return { id: idOf(ctx), mode, garment: "blouse", fields: {}, order: {}, log: [], startedAt: t, updatedAt: t };
}

/** A reply shown on screen but not spoken (status, prompts the screen already makes obvious). */
function shown(state: EngineState, show?: string, effects: Effect[] = []): Result {
  if (state.session) {
    if (show) state.session.log.push({ kind: "note", text: show });
    state.session.updatedAt = new Date().toISOString();
  }
  return { state, show, effects };
}

function out(state: EngineState, say?: string, effects: Effect[] = []): Result {
  if (state.session) {
    if (say) state.session.log.push({ kind: "said", text: say });
    state.session.updatedAt = new Date().toISOString();
  }
  return { state, say, effects };
}

/** New order. With customer details (name, phone, WhatsApp consent) the customer is set at once. */
export async function startSession(ctx: Ctx, customer?: NewCustomer, mode: Session["mode"] = "live"): Promise<Result> {
  const s = newSession(ctx, mode);
  if (mode === "practice") {
    s.customerName = "Lakshmi";
    s.garmentChosen = true;
    s.stage = "measure";
    return shown({ session: s });
  }
  if (customer) return setNewCustomer({ session: s }, customer, ctx);
  s.awaiting = { k: "name" };
  return shown({ session: s }, CANNED.askName);
}

/**
 * Customer screen "Next": the tailor typed the name, the 10-digit phone, and ticked WhatsApp consent after asking.
 * A phone number already on file is that customer (their record is used). The customer is created on save.
 */
export async function setNewCustomer(state: EngineState, c: NewCustomer, ctx: Ctx): Promise<Result> {
  if (!state.session) return shown(state);
  const s = structuredClone(state.session);
  const name = c.name.trim().replace(/\s+/g, " ");
  if (!name) {
    s.awaiting = { k: "name" };
    return shown({ session: s }, CANNED.askName);
  }
  const digits = c.phone.replace(/\D/g, "");
  const d = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (!PHONE.test(d)) return shown({ session: s }, CANNED.badPhone);
  s.customerConsent = c.consent;
  const existing = await ctx.repo.findCustomerByPhone(d);
  if (existing) {
    const differs = existing.name.toLowerCase() !== name.toLowerCase();
    return withDraft(await customerReady(s, existing, ctx, differs ? `Indha number ${existing.name} per la irukku. ` : ""));
  }
  s.customerName = name;
  s.customerPhone = d;
  s.awaiting = undefined;
  return withDraft(shown({ session: s }));
}

export async function handle(state: EngineState, text: string, ctx: Ctx): Promise<Result> {
  // "thappu": undo the last change, whatever else was said with it.
  if (state.session && parseUtterance(text, ctx.today).events.some((e) => e.t === "undo")) {
    const u = undo(state);
    u.state.session?.log.splice(-1, 0, { kind: "heard", text });
    return withDraft(u);
  }
  const r = await handleUtterance(state, text, ctx);
  recordUndo(state.session, r.state.session);
  // After every utterance, log the whole draft (field: value) so wrong field mapping is easy to spot.
  if (r.state.session) r.state.session.log.push({ kind: "draft", text: "Draft", rows: draftRows(r.state.session) });
  return r;
}

/* ---------------- undo ---------------- */

function snap(s: Session): Snapshot {
  return structuredClone({ fields: s.fields, order: s.order, skipped: s.skipped, lastField: s.lastField });
}

/** Remember the state before a change, so "thappu" / Undo can restore it. */
function recordUndo(before: Session | null, after: Session | null) {
  if (!before || !after) return;
  const a = snap(before);
  if (JSON.stringify(a) === JSON.stringify(snap(after))) return;
  after.undo = [...(after.undo ?? []), a].slice(-20);
}

/** Undo button or "thappu": restore the draft as it was before the last change. Silent. */
export function undo(state: EngineState): Result {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s) return shown(state);
  const last = s.undo?.pop();
  if (!last) return shown({ session: s }, "Undo panna edhuvum illa.");
  s.fields = last.fields;
  s.order = last.order;
  s.skipped = last.skipped;
  s.lastField = last.lastField;
  s.awaiting = undefined;
  s.saveRequested = false;
  return shown({ session: s }, "Undo aachu.");
}

/** The draft as [field, value] rows: filled measurement fields in form order, then order details. "?" marks a flagged value. */
export function draftRows(s: Session): [string, string][] {
  const rows: [string, string][] = [];
  for (const f of BLOUSE_FIELDS) {
    const e = s.fields[f];
    if (!e && s.skipped?.includes(f as NumericField)) {
      const old = s.previous?.[f];
      rows.push([FIELD_LABELS[f].en, old !== undefined ? `blank (last time ${fmtInches(old)})` : "blank"]);
      continue;
    }
    if (!e || e.value === "") continue;
    const v = e.options ? e.options.map(fmtInches).join(" / ") : typeof e.value === "number" ? fmtInches(e.value) : String(e.value);
    rows.push([FIELD_LABELS[f].en, e.status === "check" ? `${v} ?` : v]);
  }
  if (s.order.deliveryDate) rows.push(["Delivery", s.order.deliveryDate]);
  if (s.order.total !== undefined) rows.push(["Total", `Rs ${s.order.total}`]);
  if (s.order.advance !== undefined) rows.push(["Advance", `Rs ${s.order.advance}`]);
  return rows;
}

async function handleUtterance(state: EngineState, text: string, ctx: Ctx): Promise<Result> {
  const p = parseUtterance(text, ctx.today);
  const session = state.session ? structuredClone(state.session) : null;

  if (p.tokens.length === 0) {
    // Empty / noise-only transcript: draft unchanged.
    if (session) session.log.push({ kind: "heard", text: text || "…" });
    return shown({ ...state, session }, CANNED.puriyala);
  }

  if (!session) {
    if (state.pending) {
      const r = await resolvePending(state, text, ctx);
      if (r) return r;
    }
    const today = isTodayQuery(p);
    if (today) return todayDeliveries(ctx);
    const intent = detectGlobal(p);
    if (intent) return runGlobalByName(intent, ctx);
    // Anything else waits for "New order": an order is never started from stray words.
    return { state, effects: [{ type: "needOrder" }] };
  }
  return inSession(session, p, text, ctx);
}

/* ---------------- global commands (no session open) ---------------- */

export function isTodayQuery(p: ParseResult) {
  const t = p.tokens;
  const todayWord = t.some((w) => ["innaiku", "inniki", "innaikku", "today", "indru", "inaiku"].includes(w));
  const deliv = t.some((w) => w.startsWith("deliver"));
  return todayWord && deliv && !p.events.some((e) => e.t === "num" || e.t === "orphanNumber");
}

export function detectGlobal(p: ParseResult): GlobalIntent | null {
  const name = extractName(p.unknownWords);
  if (!name) return null;
  const t = p.tokens;
  if (t.includes("ready")) return { k: "ready", name };
  if (t.includes("delivered")) return { k: "delivered", name };
  const garment = (p.events.find((e) => e.t === "garment") as { value: string } | undefined)?.value;
  const hasNums0 = p.events.some((e) => e.t === "num" || e.t === "orphanNumber");
  // "Priya, new blouse" or "Priya blouse alavu": a new order for her, straight to Measure.
  if (garment && !hasNums0 && (t.includes("new") || t.includes("pudhu") || t.includes("alavu"))) return { k: "newOrder", name, garment };
  const fit = p.events.find((e) => e.t === "text" && e.field === "fit") as Extract<ParseEvent, { t: "text" }> | undefined;
  const num = p.events.find((e) => e.t === "num" && isNumeric(e.target)) as Extract<ParseEvent, { t: "num" }> | undefined;
  if (fit && num && /loose|tight/.test(fit.value) && isNumeric(num.target)) {
    const g = p.events.find((e) => e.t === "garment") as { value: string } | undefined;
    return { k: "trial", name, field: num.target, value: roundQuarter(num.value), dir: fit.value, garment: g?.value };
  }
  const asks = t.some((w) => ["alavu", "measurement", "measurements", "size"].includes(w));
  const hasNums = p.events.some((e) => e.t === "num" || e.t === "orphanNumber");
  if (asks && !hasNums) return { k: "recall", name };
  return null;
}

async function todayDeliveries(ctx: Ctx): Promise<Result> {
  const orders = await ctx.repo.ordersDueOn(toISO(ctx.today));
  if (!orders.length) return shown({ session: null }, "Innaiku delivery edhuvum illa.", [{ type: "today", orderIds: [] }]);
  const parts: string[] = [];
  for (const o of orders) {
    const c = await ctx.repo.getCustomer(o.customerId);
    parts.push(`${c?.name ?? "?"} ${o.garment}${o.status === "ready" ? " ready" : ""}`);
  }
  return shown({ session: null }, `Innaiku ${orders.length} delivery: ${parts.join(", ")}.`, [
    { type: "today", orderIds: orders.map((o) => o.id) },
  ]);
}

async function runGlobalByName(intent: GlobalIntent, ctx: Ctx): Promise<Result> {
  const matches = await ctx.repo.findCustomersByName(intent.name);
  if (!matches.length && intent.k === "newOrder") {
    // New customer: ask for the phone on the number pad, then Measure.
    const s = newSession(ctx);
    s.customerName = intent.name;
    s.garment = intent.garment;
    s.garmentChosen = true;
    s.stage = "measure";
    s.awaiting = { k: "phone" };
    return withDraft(shown({ session: s }, CANNED.askPhone));
  }
  if (!matches.length) return shown({ session: null }, `${intent.name} customer illa.`);
  if (matches.length > 1) {
    const ids = matches.map((m) => m.id);
    return shown({ session: null, pending: { intent, candidateIds: ids } }, `Endha ${intent.name}? Last four digits?`, [
      { type: "chooseCustomer", candidateIds: ids },
    ]);
  }
  return runGlobal(intent, matches[0], ctx);
}

async function resolvePending(state: EngineState, text: string, ctx: Ctx): Promise<Result | null> {
  const pend = state.pending!;
  const digits = text.replace(/\D/g, "");
  if (digits.length >= 4) {
    for (const id of pend.candidateIds) {
      const c = await ctx.repo.getCustomer(id);
      if (c?.phone?.endsWith(digits.slice(-4))) return runGlobal(pend.intent, c, ctx);
    }
    return shown(state, `Andha number illa. Endha ${pend.intent.name}? Last four digits?`, [
      { type: "chooseCustomer", candidateIds: pend.candidateIds },
    ]);
  }
  return null; // something else: drop the pending question
}

export async function chooseCustomer(state: EngineState, customerId: string, ctx: Ctx): Promise<Result> {
  const c = await ctx.repo.getCustomer(customerId);
  if (!c) return out(state);
  if (state.session && customerStep(state.session)) {
    return customerReady(structuredClone(state.session), c, ctx);
  }
  if (state.pending) return runGlobal(state.pending.intent, c, ctx);
  return out(state);
}

async function runGlobal(intent: GlobalIntent, c: Customer, ctx: Ctx): Promise<Result> {
  if (intent.k === "newOrder") {
    const s = newSession(ctx);
    attach(s, c);
    s.customerPhone = c.phone;
    s.garment = intent.garment;
    s.garmentChosen = true;
    s.stage = "measure";
    await refreshFitHint(s, ctx);
    return withDraft(shown({ session: s }));
  }
  if (intent.k === "delivered") {
    const o = (await ctx.repo.orders(c.id)).find((x) => x.status !== "delivered");
    if (!o) return shown({ session: null }, `${c.name} order edhuvum illa.`);
    await ctx.repo.saveOrder({ ...o, status: "delivered", synced: false });
    return shown({ session: null }, `${c.name} ${o.garment} delivered.`, [{ type: "delivered", orderId: o.id }]);
  }
  if (intent.k === "recall") {
    return shown({ session: null }, `${c.name} alavu screen la irukku.`, [{ type: "recall", customerIds: [c.id] }]);
  }
  if (intent.k === "ready") {
    const o = await ctx.repo.latestOrder(c.id, { status: "pending" });
    if (!o) return shown({ session: null }, `${c.name} pending order illa.`);
    const updated: Order = { ...o, status: "ready", synced: false };
    await ctx.repo.saveOrder(updated);
    const canSend = c.whatsappConsent && !!c.phone;
    return shown({ session: null }, `${c.name} ${o.garment} ready. Balance ${o.balance}.`, [
      {
        type: "ready",
        orderId: o.id,
        whatsapp: canSend ? { phone: c.phone!, text: readyMessage(updated) } : undefined,
        noConsent: !canSend,
      },
    ]);
  }
  // trial -> fit note against the latest order (and its fabric)
  const o = await ctx.repo.latestOrder(c.id, { garment: intent.garment });
  const adjustment = `${label(intent.field).toLowerCase()} ${fmtInches(intent.value)} inch ${intent.dir}`;
  const note: FitNote = {
    id: idOf(ctx),
    customerId: c.id,
    garment: o?.garment ?? intent.garment ?? "blouse",
    fabric: o?.fabric,
    orderId: o?.id,
    adjustment,
    date: nowOf(ctx),
  };
  await ctx.repo.saveFitNote(note);
  return shown({ session: null }, `${c.name} fit note save aachu.`, [{ type: "fitNote", noteId: note.id, customerId: c.id }]);
}

/* ---------------- inside a session ---------------- */

function attach(s: Session, c: Customer) {
  s.customerId = c.id;
  s.customerName = c.name;
}

async function refreshFitHint(s: Session, ctx: Ctx) {
  s.fitHint = undefined;
  if (!s.customerId || s.mode === "practice") return;
  s.previous = (await ctx.repo.latestMeasurement(s.customerId, s.garment))?.fields;
  const fabric = s.fields.fabric?.value as string | undefined;
  const n = await ctx.repo.latestFitNote(s.customerId, s.garment, fabric);
  if (n && (!fabric || n.fabric === fabric))
    s.fitHint = `Last ${n.fabric ? n.fabric + " " : ""}${n.garment}: ${n.adjustment} after trial.`;
  // Every earlier note for this garment; once the fabric is said, only that fabric's (and notes with no fabric).
  const all = (await ctx.repo.fitNotes(s.customerId)).filter((x) => x.garment === s.garment && (!fabric || !x.fabric || x.fabric === fabric));
  s.fitNotes = all.map((x) => `${x.fabric ? x.fabric + " " : ""}${x.garment}: ${x.adjustment}`);
}

/** "waist arai inch loose" -> "waist 0.5 inch loose". Anything the parser can't read is kept as typed. */
export function formatFitNote(text: string, today: Date): string {
  const p = parseUtterance(text, today);
  const fit = p.events.find((e) => e.t === "text" && e.field === "fit") as Extract<ParseEvent, { t: "text" }> | undefined;
  const num = p.events.find((e) => e.t === "num" && isNumeric(e.target)) as Extract<ParseEvent, { t: "num" }> | undefined;
  if (fit && num && isNumeric(num.target) && /loose|tight/.test(fit.value))
    return `${label(num.target).toLowerCase()} ${fmtInches(roundQuarter(num.value))} inch ${fit.value}`;
  return text.trim().replace(/\s+/g, " ");
}

/** "Add fit note" on an order or the customer page. Saved with that order's garment and fabric (else the latest order's). */
export async function addFitNote(ctx: Ctx, customerId: string, text: string, orderId?: string): Promise<FitNote | undefined> {
  if (!text.trim()) return undefined;
  const o = orderId ? await ctx.repo.getOrder(orderId) : await ctx.repo.latestOrder(customerId);
  const note: FitNote = {
    id: idOf(ctx),
    customerId,
    garment: o?.garment ?? "blouse",
    fabric: o?.fabric,
    orderId: o?.id,
    adjustment: formatFitNote(text, ctx.today),
    date: nowOf(ctx),
  };
  await ctx.repo.saveFitNote(note);
  return note;
}

function isClearYes(p: ParseResult): boolean {
  const meaningful = p.events.filter((e) => e.t !== "yes" && e.t !== "save");
  return p.events.some((e) => e.t === "yes" || e.t === "save") && meaningful.length === 0 && p.unknownWords.length === 0;
}

/** What to ask about a flagged value. */
function flagQuestion(f: NumericField, fe: FieldEntry): string {
  const L = label(f);
  if (fe.options) return `${L} ${fe.options.map(fmtInches).join("-aa ")}-aa?`;
  if (fe.suggest !== undefined) return `${L} ${fmtInches(fe.value as number)}-aa? Romba adhigama irukku. ${fmtInches(fe.suggest)}-aa?`;
  if (inRange(f, fe.value as number)) return `${L} ${fmtInches(fe.value as number)}-aa?`; // heard unclearly
  return isCore(f) ? `${L} thirumba sollunga.` : `${L} thirumba sollunga, illa vidunga.`;
}

/** "vidunga" aimed at a core field (the one being asked about, or the only flagged ones are core): refused. */
function coreSkipTarget(s: Session): NumericField | undefined {
  if (s.awaiting?.k === "field") return isCore(s.awaiting.field) ? s.awaiting.field : undefined;
  const flagged = NUMERIC_FIELDS.filter((f) => s.fields[f]?.status === "check");
  return flagged.length && flagged.every(isCore) ? flagged[0] : undefined;
}

/** Leave a flagged field blank. Returns its label, or undefined if there was nothing flagged to skip. */
function skipFlagged(s: Session): string | undefined {
  const target =
    s.awaiting?.k === "field" ? s.awaiting.field : NUMERIC_FIELDS.find((f) => s.fields[f]?.status === "check" && !isCore(f));
  if (!target || s.fields[target]?.status !== "check") {
    if (s.awaiting?.k === "field") s.awaiting = undefined;
    return undefined;
  }
  markSkipped(s, target);
  if (s.awaiting?.k === "field") s.awaiting = undefined;
  return label(target);
}

function markSkipped(s: Session, f: NumericField) {
  delete s.fields[f];
  s.skipped = [...new Set([...(s.skipped ?? []), f])];
}

const previousOf = (s: Session, f: NumericField) => {
  const v = s.previous?.[f];
  return typeof v === "number" ? v : undefined;
};

/** Set a numeric field, validating it. Returns a question to ask, or undefined if fine. */
function setNumeric(s: Session, field: NumericField, raw: number, ctx: Ctx, options?: number[]): string | undefined {
  const v = roundQuarter(raw);
  s.lastField = field;
  if (s.skipped?.includes(field)) s.skipped = s.skipped.filter((f) => f !== field);
  if (options && options.length > 1) {
    const opts = options.map(roundQuarter);
    s.fields[field] = { value: v, status: "check", options: opts };
    s.awaiting = { k: "field", field };
    return `${label(field)} ${opts.map(fmtInches).join("-aa ")}-aa?`;
  }
  if (!inRange(field, v)) {
    // 140 for shoulder is usually 14 heard without its decimal point: offer the tenth when that is in range.
    const tenth = roundQuarter(v / 10);
    s.fields[field] = inRange(field, tenth) ? { value: v, status: "check", suggest: tenth } : { value: v, status: "check" };
    s.awaiting = { k: "field", field };
    return flagQuestion(field, s.fields[field]!);
  }
  if (ctx.confidence !== undefined && ctx.confidence < 0.6) {
    s.fields[field] = { value: v, status: "check" };
    s.awaiting = { k: "field", field };
    return `${label(field)} ${fmtInches(v)}-aa?`;
  }
  s.fields[field] = { value: v, status: "ok" };
  if (s.awaiting?.k === "field" && s.awaiting.field === field) s.awaiting = undefined;
  return undefined;
}

async function inSession(s: Session, p: ParseResult, text: string, ctx: Ctx): Promise<Result> {
  s.log.push({ kind: "heard", text });
  const ev = p.events;
  const aw = s.awaiting;

  if (aw?.k === "confirmSave") {
    if (isClearYes(p)) return doSave(s, ctx);
    s.awaiting = undefined;
    s.saveRequested = false;
    const edits = ev.filter((e) => e.t !== "no" && e.t !== "yes");
    if (!edits.length) {
      s.stage = "review";
      return shown({ session: s }, CANNED.notSaved);
    }
  }
  if (aw?.k === "confirmCancel") {
    if (isClearYes(p) || (ev.length > 0 && ev.every((e) => e.t === "cancel")))
      return { state: { session: null }, show: CANNED.cancelled, effects: [{ type: "cancelled" }] };
    s.awaiting = undefined;
    const edits = ev.filter((e) => e.t !== "no");
    if (!edits.length) return shown({ session: s }, "Sari, continue pannalam.");
  }
  // Customer first: nothing is measured until the order has a customer.
  if (customerStep(s)) return customerStage(s, p, text, ctx);

  // A plain yes to "Shoulder 140-aa? ... 14-aa?" takes the suggestion; to "Chest 34-aa?" confirms it.
  if (aw?.k === "field" && ev.length > 0 && ev.every((e) => e.t === "yes") && p.unknownWords.length === 0) {
    const fe = s.fields[aw.field];
    const v = fe?.status === "check" && !fe.options ? (fe.suggest ?? (inRange(aw.field, fe.value as number) ? (fe.value as number) : undefined)) : undefined;
    if (v !== undefined) {
      s.fields[aw.field] = { value: v, status: "ok" };
      s.lastField = aw.field;
      s.awaiting = undefined;
      return s.saveRequested ? saveCheck(s, ctx) : shown({ session: s });
    }
  }
  // "illa" to a suggestion: ask for the value again.
  if (aw?.k === "field" && s.fields[aw.field]?.suggest !== undefined && ev.length > 0 && ev.every((e) => e.t === "no")) {
    delete s.fields[aw.field]!.suggest;
    return out({ session: s }, `${label(aw.field)} thirumba sollunga.`);
  }

  let ask: string | undefined;
  let meaningful = false;
  let showNote: string | undefined;
  let fabricChanged = false;
  const firstAsk = (q?: string) => {
    if (q && !ask) ask = q;
  };

  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    switch (e.t) {
      case "num":
        meaningful = true;
        if (e.target === "advance" || e.target === "total") {
          if (validMoney(e.value)) s.order[e.target] = e.value;
          else firstAsk(`${e.target} ${e.value}? Thirumba sollunga.`);
        } else {
          firstAsk(setNumeric(s, e.target, e.value, ctx, e.options));
        }
        break;
      case "fraction": {
        // "chest 30" ... "arai" -> chest 30.5. Replaces any fraction already there (30.25 + "arai" -> 30.5).
        meaningful = true;
        const f = s.lastField;
        const cur = f ? s.fields[f]?.value : undefined;
        if (f && typeof cur === "number") {
          firstAsk(setNumeric(s, f, Math.floor(cur) + e.value, ctx));
        } else {
          s.awaiting = { k: "unknownField", value: e.value };
          firstAsk(CANNED.whichField);
        }
        break;
      }
      case "orphanNumber": {
        meaningful = true;
        const a = s.awaiting;
        if (a?.k === "field") firstAsk(setNumeric(s, a.field, e.value, ctx));
        else if (a?.k === "missing" && a.what === "total") {
          if (validMoney(e.value)) s.order.total = e.value;
        } else if (a?.k === "missing" && a.what === "deliveryDate" && e.value >= 1 && e.value <= 31) {
          const d = parseDateAt([String(e.value)], 0, ctx.today, true);
          if (d) s.order.deliveryDate = d.iso;
        } else {
          s.awaiting = { k: "unknownField", value: e.value };
          firstAsk(CANNED.whichField);
        }
        break;
      }
      case "fieldOnly": {
        const a = s.awaiting;
        const next = ev[i + 1];
        const hasOwnNumber = next && next.t === "num" && next.target === e.field;
        if (a?.k === "unknownField" && !hasOwnNumber) {
          meaningful = true;
          s.awaiting = undefined;
          firstAsk(setNumeric(s, e.field, a.value, ctx));
        }
        break;
      }
      case "text":
        meaningful = true;
        if (e.field === "notes" && s.fields.notes?.value) {
          s.fields.notes = { value: `${s.fields.notes.value}; ${e.value}`, status: "ok" };
        } else {
          s.fields[e.field] = { value: e.value, status: "ok" };
        }
        if (e.field === "fabric") fabricChanged = true;
        break;
      case "delivery":
        meaningful = true;
        s.order.deliveryDate = e.iso;
        break;
      case "garment":
        meaningful = true;
        s.garment = e.value;
        fabricChanged = true;
        break;
      case "cancel":
        s.awaiting = { k: "confirmCancel" };
        return out({ session: s }, CANNED.cancelQ);
      case "save":
        meaningful = true;
        s.saveRequested = true;
        break;
      case "skip": {
        meaningful = true;
        const core = coreSkipTarget(s);
        if (core) {
          firstAsk(`${label(core)} kandippa venum. ${label(core)} alavu sollunga.`);
          break;
        }
        skipFlagged(s); // silent: the field shows "blank" (and "Last time" when there is one)
        break;
      }
      case "same": {
        // Use the old value only when the tailor asks: for the named field, else the one being asked about, else the last skipped one.
        meaningful = true;
        const f = e.field ?? (s.awaiting?.k === "field" ? s.awaiting.field : s.skipped?.[s.skipped.length - 1]);
        if (!f) {
          firstAsk("Endha alavu pazhaya maadhiri?");
          break;
        }
        const old = previousOf(s, f);
        if (old === undefined) {
          showNote ??= `${label(f)} pazhaya alavu illa.`;
          break;
        }
        s.fields[f] = { value: old, status: "ok" };
        s.lastField = f;
        if (s.skipped?.includes(f)) s.skipped = s.skipped.filter((x) => x !== f);
        if (s.awaiting?.k === "field" && s.awaiting.field === f) s.awaiting = undefined;
        break;
      }
      case "yes":
      case "no":
        break;
    }
  }
  if (fabricChanged) await refreshFitHint(s, ctx);
  if (s.awaiting?.k === "missing") {
    // Clear a "missing" question once answered.
    const w = s.awaiting.what;
    if ((w === "total" && s.order.total !== undefined) || (w === "deliveryDate" && s.order.deliveryDate) || (w === "measurements" && hasMeasurements(s)))
      s.awaiting = undefined;
  }

  if (ask) return out({ session: s }, ask);
  if (showNote) return shown({ session: s }, showNote);
  if (s.saveRequested) return saveCheck(s, ctx);
  if (!meaningful) {
    // Background talk with no field/number/command: ignore silently.
    s.log[s.log.length - 1] = { kind: "ignored", text };
    return out({ session: s });
  }
  return out({ session: s });
}

/* ---------------- customer first ---------------- */

/** Which customer step is still open: "name", "pick" (name matched existing customers) or "phone". */
export function customerStep(s: Session): "name" | "pick" | "phone" | undefined {
  if (s.mode === "practice") return s.customerName ? undefined : "name";
  if (s.customerId) return undefined;
  if (s.awaiting?.k === "whichCustomer") return "pick";
  if (!s.customerName) return "name";
  if (!s.customerPhone) return "phone";
  return undefined;
}

const PHONE = /^[6-9]\d{9}$/; // Indian mobile numbers: 10 digits starting 6-9

async function customerStage(s: Session, p: ParseResult, text: string, ctx: Ctx): Promise<Result> {
  const step = customerStep(s);
  const ev = p.events;
  if (ev.some((e) => e.t === "cancel")) {
    s.awaiting = { k: "confirmCancel" };
    return out({ session: s }, CANNED.cancelQ);
  }
  const digits = text.replace(/\D/g, "");
  if (step === "pick" && s.awaiting?.k === "whichCustomer") {
    const aw = s.awaiting;
    if (digits.length >= 4) {
      for (const id of aw.candidateIds) {
        const c = await ctx.repo.getCustomer(id);
        if (c?.phone?.endsWith(digits.slice(-4))) return customerReady(s, c, ctx);
      }
    }
    if (p.tokens.some((w) => ["pudhu", "puthu", "new"].includes(w))) {
      s.customerName = aw.name;
      s.awaiting = { k: "phone" };
      return shown({ session: s }, CANNED.askPhone);
    }
    if (!text) return shown({ session: s }, `Endha ${aw.name}? Screen la pick pannunga.`, [{ type: "chooseCustomer", candidateIds: aw.candidateIds }]);
    s.log[s.log.length - 1] = { kind: "ignored", text };
    return shown({ session: s });
  }
  if (step === "phone") {
    s.awaiting = { k: "phone" };
    // "chest 34" here is a measurement said too early, not a phone number.
    const measuring = ev.some((e) => e.t === "num" || e.t === "fieldOnly" || e.t === "fraction" || e.t === "text");
    if (!text || measuring) return shown({ session: s }, CANNED.askPhone);
    if (digits.length) return applyPhone(s, digits, ctx);
    s.log[s.log.length - 1] = { kind: "ignored", text };
    return shown({ session: s });
  }
  // name
  s.awaiting = { k: "name" };
  const name = extractName(p.unknownWords);
  if (!name) {
    const measuring = ev.some((e) => e.t !== "yes" && e.t !== "no");
    return shown({ session: s }, measuring ? CANNED.nameFirst : CANNED.askName);
  }
  if (s.mode === "practice") {
    s.customerName = name;
    s.awaiting = undefined;
    return shown({ session: s });
  }
  const matches = await ctx.repo.findCustomersByName(name);
  if (matches.length) {
    const ids = matches.map((m) => m.id);
    s.awaiting = { k: "whichCustomer", name, candidateIds: ids };
    return shown({ session: s }, `Endha ${name}? Screen la pick pannunga.`, [{ type: "chooseCustomer", candidateIds: ids }]);
  }
  s.customerName = name;
  s.awaiting = { k: "phone" };
  return shown({ session: s }, CANNED.askPhone);
}

async function customerReady(s: Session, c: Customer, ctx: Ctx, prefix = ""): Promise<Result> {
  s.awaiting = undefined;
  attach(s, c);
  s.customerPhone = c.phone;
  await refreshFitHint(s, ctx);
  return shown({ session: s }, prefix ? prefix.trim() : undefined);
}

async function applyPhone(s: Session, digits: string, ctx: Ctx): Promise<Result> {
  const d = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  if (!PHONE.test(d)) {
    s.awaiting = { k: "phone" };
    return shown({ session: s }, CANNED.badPhone);
  }
  const existing = await ctx.repo.findCustomerByPhone(d);
  if (existing) {
    // The number is already a customer: use that record, and say so if the name differs.
    const differs = existing.name.toLowerCase() !== (s.customerName ?? "").toLowerCase();
    return customerReady(s, existing, ctx, differs ? `Indha number ${existing.name} per la irukku. ` : "");
  }
  s.customerPhone = d;
  s.awaiting = undefined;
  return shown({ session: s });
}

/* ---------------- screen actions (buttons) ---------------- */

/** Customer page: "New order, same measurements" (reuse) or "Re-measure". */
export async function startForCustomer(ctx: Ctx, customerId: string, reuse: boolean): Promise<Result> {
  const c = await ctx.repo.getCustomer(customerId);
  const s = newSession(ctx);
  if (!c) return startSession(ctx);
  attach(s, c);
  s.customerPhone = c.phone;
  await refreshFitHint(s, ctx);
  if (reuse) {
    const prev = await ctx.repo.latestMeasurement(c.id, s.garment);
    for (const [k, v] of Object.entries(prev?.fields ?? {})) if (v !== undefined && v !== "") s.fields[k as keyof typeof s.fields] = { value: v, status: "ok" };
    s.garmentChosen = true;
    s.stage = "details";
  }
  return withDraft(shown({ session: s }));
}

/** Garment screen tap. */
export function chooseGarment(state: EngineState, garment: string): Result {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s) return shown(state);
  s.garment = garment;
  s.garmentChosen = true;
  s.stage = "measure";
  return shown({ session: s });
}

/** Back from Measure to the Garment screen (values are kept). */
export function backToGarment(state: EngineState): Result {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s) return shown(state);
  s.garmentChosen = false;
  return shown({ session: s });
}

/** Back/forward buttons between Measure, Order details and Review. Leaving Review cancels the pending confirmation. */
export function setStage(state: EngineState, stage: NonNullable<Session["stage"]>): Result {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s) return shown(state);
  s.stage = stage;
  if (stage !== "review") {
    s.saveRequested = false;
    if (s.awaiting?.k === "confirmSave" || s.awaiting?.k === "missing") s.awaiting = undefined;
  }
  return shown({ session: s });
}

/** After a side edit, go back to the doubtful value Alavu was asking about, so "aamaa" still answers it. */
function reaskFlagged(s: Session) {
  if (s.awaiting) return;
  const f = NUMERIC_FIELDS.find((x) => s.fields[x]?.status === "check");
  if (f) s.awaiting = { k: "field", field: f };
}

/** Measure screen: tap a field and type its value ("" leaves an optional field blank). */
export function setFieldValue(state: EngineState, f: FieldKey, raw: string, ctx: Ctx): Result {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s) return shown(state);
  const v = raw.trim();
  let ask: string | undefined;
  if (isNumeric(f)) {
    if (v === "") {
      if (isCore(f)) return shown({ session: s }, `${label(f)} kandippa venum.`);
      markSkipped(s, f);
    } else {
      const n = Number(v.replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) return shown({ session: s }, `${label(f)}: number type pannunga.`);
      ask = setNumeric(s, f, n, { ...ctx, confidence: undefined });
    }
  } else if (v === "") {
    delete s.fields[f];
  } else {
    s.fields[f] = { value: v, status: "ok" };
  }
  if (!ask && s.awaiting?.k === "field" && s.awaiting.field === f) s.awaiting = undefined;
  reaskFlagged(s);
  recordUndo(state.session, s);
  return withDraft(ask ? out({ session: s }, ask) : shown({ session: s }));
}

/** Measure screen: tap a field, then say just its value ("14 arai"): the next number spoken goes to this field. */
export function focusField(state: EngineState, f: NumericField | null): Result {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s) return shown(state);
  if (f) s.awaiting = { k: "field", field: f };
  else if (s.awaiting?.k === "field") {
    s.awaiting = undefined; // sheet closed without an answer
    reaskFlagged(s);
  }
  return shown({ session: s });
}

/** Order details typed or tapped (date chips, amount boxes). Silent. */
export function setOrderDetails(state: EngineState, d: { deliveryDate?: string; total?: number; advance?: number }): Result {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s) return shown(state);
  if (d.deliveryDate !== undefined) s.order.deliveryDate = d.deliveryDate || undefined;
  if (d.total !== undefined) s.order.total = Number.isFinite(d.total) && validMoney(d.total) ? d.total : undefined;
  if (d.advance !== undefined) s.order.advance = Number.isFinite(d.advance) && validMoney(d.advance) ? d.advance : undefined;
  if (s.awaiting?.k === "missing") s.awaiting = undefined;
  recordUndo(state.session, s);
  return shown({ session: s });
}

/** "Next" on Measure or Order details: the same checks as saying "mudinjichu". */
export async function proceed(state: EngineState, ctx: Ctx): Promise<Result> {
  if (!state.session) return shown(state);
  const s = structuredClone(state.session);
  s.saveRequested = true;
  return withDraft(await saveCheck(s, ctx));
}

/** "Save" button on Review (same as saying "sari" there). Re-checks everything first. */
export async function confirmSave(state: EngineState, ctx: Ctx): Promise<Result> {
  if (!state.session) return shown(state);
  const s = structuredClone(state.session);
  s.saveRequested = true;
  const r = await saveCheck(s, ctx);
  if (r.state.session?.awaiting?.k === "confirmSave") return doSave(r.state.session, ctx);
  return withDraft(r);
}

/** Number pad "OK". */
export async function setPhone(state: EngineState, phone: string, ctx: Ctx): Promise<Result> {
  if (!state.session || customerStep(state.session) !== "phone") return out(state);
  const s = structuredClone(state.session);
  return withDraft(await applyPhone(s, phone.replace(/\D/g, ""), ctx));
}

/** "New customer" on the pick sheet: the name was a different person; ask for the phone. */
export async function newCustomer(state: EngineState): Promise<Result> {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s || s.awaiting?.k !== "whichCustomer") return out(state);
  s.customerName = s.awaiting.name;
  s.awaiting = { k: "phone" };
  return withDraft(shown({ session: s }, CANNED.askPhone));
}

/** Change the name typed so far (before measuring starts). */
export async function resetCustomer(state: EngineState): Promise<Result> {
  const s = state.session ? structuredClone(state.session) : null;
  if (!s || (s.garmentChosen && !customerStep(s))) return out(state); // only before measuring
  s.customerId = undefined;
  s.fitHint = undefined;
  s.previous = undefined;
  s.customerName = undefined;
  s.customerPhone = undefined;
  s.awaiting = { k: "name" };
  return shown({ session: s }, CANNED.askName);
}

function withDraft(r: Result): Result {
  if (r.state.session) r.state.session.log.push({ kind: "draft", text: "Draft", rows: draftRows(r.state.session) });
  return r;
}

function hasMeasurements(s: Session) {
  return NUMERIC_FIELDS.some((f) => s.fields[f]?.status === "ok");
}

async function saveCheck(s: Session, ctx: Ctx): Promise<Result> {
  if (customerStep(s)) {
    s.saveRequested = false;
    return customerStage(s, parseUtterance("", ctx.today), "", ctx);
  }
  // Core fields must be filled: ask for each missing or flagged one by name, and don't save until it is.
  for (const f of CORE_FIELDS) {
    const fe = s.fields[f];
    if (fe?.status === "ok") continue;
    s.stage = "measure";
    s.awaiting = { k: "field", field: f };
    if (fe && (fe.options || fe.suggest !== undefined)) return out({ session: s }, flagQuestion(f, fe));
    const hint = previousOf(s, f) !== undefined ? " Pazhaya alavu venumna 'same' sollunga." : "";
    return out({ session: s }, `${label(f)} alavu sollunga.${hint}`);
  }
  // A flagged optional field never blocks saving: ask about it once here, and if it is still flagged next time, leave it blank.
  const blanked: string[] = [];
  s.flagAskedAtSave ??= [];
  for (const f of NUMERIC_FIELDS) {
    const fe = s.fields[f];
    if (fe?.status !== "check") continue;
    const key = `${f}=${fe.options ? fe.options.join("/") : fe.value}`;
    if (s.flagAskedAtSave.includes(key)) {
      markSkipped(s, f);
      if (s.awaiting?.k === "field" && s.awaiting.field === f) s.awaiting = undefined;
      blanked.push(label(f));
      continue;
    }
    s.flagAskedAtSave.push(key);
    s.stage = "measure";
    s.awaiting = { k: "field", field: f };
    const q = flagQuestion(f, fe);
    return out({ session: s }, q.includes("vidunga") ? q : `${q} Illa vidunga.`);
  }
  const blankNote = blanked.length ? `${blanked.join(", ")} blank. ` : "";
  if (!s.order.deliveryDate) {
    // Order details are a screen of their own: shown there, not asked aloud.
    s.awaiting = { k: "missing", what: "deliveryDate" };
    s.stage = "details";
    return shown({ session: s }, CANNED.deliveryQ);
  }
  if (s.order.total === undefined) {
    s.awaiting = { k: "missing", what: "total" };
    s.stage = "details";
    return shown({ session: s }, CANNED.totalQ);
  }
  const adv = s.order.advance ?? 0;
  const bal = s.order.total - adv;
  if (bal < 0) {
    s.awaiting = { k: "missing", what: "total" };
    s.order.total = undefined;
    s.stage = "details";
    return shown({ session: s }, `Advance total-ai vida adhigam. ${CANNED.totalQ}`);
  }
  s.awaiting = { k: "confirmSave" };
  s.stage = "review";
  // Speak only non-sensitive details. Measurements are never read aloud.
  return out(
    { session: s },
    `${blankNote}${s.customerName}, ${s.garment}, ${speakDate(s.order.deliveryDate, ctx.today)} delivery, advance ${adv}, balance ${bal}. Sariya?`,
  );
}

async function doSave(s: Session, ctx: Ctx): Promise<Result> {
  if (s.mode === "practice") {
    return { state: { session: null }, show: "Super! Practice mudinjichu.", effects: [{ type: "practiceDone" }] };
  }
  const t = nowOf(ctx);
  let c: Customer | undefined = s.customerId ? await ctx.repo.getCustomer(s.customerId) : undefined;
  if (!c) {
    c = { id: idOf(ctx), name: s.customerName!, phone: s.customerPhone, whatsappConsent: s.customerConsent ?? false, createdAt: t };
    await ctx.repo.saveCustomer(c);
  } else if (s.customerConsent !== undefined && c.whatsappConsent !== s.customerConsent) {
    c = { ...c, whatsappConsent: s.customerConsent }; // the tailor asked again on this order
    await ctx.repo.saveCustomer(c);
  }
  const prev = await ctx.repo.latestMeasurement(c.id, s.garment);
  const values: MeasurementValues = {};
  for (const [k, fe] of Object.entries(s.fields)) if (fe && fe.status === "ok") values[k as keyof MeasurementValues] = fe.value;

  let ms: MeasurementSet;
  if (Object.keys(values).length || s.skipped?.length) {
    // New version every save; never overwrite. Unspoken fields carry over from the previous version.
    ms = {
      id: idOf(ctx),
      customerId: c.id,
      garment: s.garment,
      fields: { ...withoutSkipped(prev?.fields, s.skipped), ...values },
      date: t,
      version: (prev?.version ?? 0) + 1,
      previousId: prev?.id,
    };
    await ctx.repo.saveMeasurement(ms);
  } else {
    ms = prev!;
  }
  const advance = s.order.advance ?? 0;
  const order: Order = {
    id: idOf(ctx),
    customerId: c.id,
    garment: s.garment,
    measurementSetId: ms.id,
    fabric: (ms.fields.fabric as string | undefined) ?? undefined,
    fit: (ms.fields.fit as string | undefined) ?? undefined,
    deliveryDate: s.order.deliveryDate!,
    total: s.order.total!,
    advance,
    balance: s.order.total! - advance,
    status: "pending",
    createdAt: t,
    synced: false,
  };
  await ctx.repo.saveOrder(order);
  const canSend = c.whatsappConsent && !!c.phone;
  return {
    state: { session: null },
    show: "Save aachu.",
    effects: [
      {
        type: "saved",
        orderId: order.id,
        customerId: c.id,
        whatsapp: canSend ? { phone: c.phone!, text: orderMessage(c, order, ms.fields) } : undefined,
      },
    ],
  };
}

function withoutSkipped(fields: MeasurementValues | undefined, skipped: NumericField[] = []): MeasurementValues {
  const out: MeasurementValues = { ...(fields ?? {}) };
  for (const f of skipped) delete out[f];
  return out;
}

const ALIAS: Record<string, string> = {
  length: "length", chest: "chest", waist: "waist", shoulder: "shoulder", sleeveLength: "sleeve length",
  sleeveRound: "sleeve round", armhole: "armhole", frontNeck: "front neck", backNeck: "back neck",
};

/** Turn a validated LLM proposal into canonical text the rule parser understands, so one code path applies it. */
export function proposalToText(p: import("./validate").Proposal): string {
  const parts: string[] = [];
  let note = "";
  for (const f of p.fields) {
    if (f.field in ALIAS && typeof f.value === "number") parts.push(`${ALIAS[f.field]} ${f.value}`);
    else if (f.field === "neckStyle") parts.push(`${String(f.value).toLowerCase()} neck`);
    else if (f.field === "notes") note = String(f.value);
    else if (typeof f.value === "string") parts.push(f.value.toLowerCase());
  }
  if (p.deliveryDate && /^\d{4}-\d{2}-\d{2}$/.test(p.deliveryDate)) parts.push(`delivery ${p.deliveryDate.replace(/-/g, "_")}`);
  if (p.advance !== null) parts.push(`advance ${p.advance}`);
  if (p.total !== null) parts.push(`total ${p.total}`);
  if (p.command === "save") parts.push("save");
  if (p.command === "cancel") parts.push("cancel");
  if (p.command === "yes") parts.push("sari");
  if (p.command === "undo") parts.push("thappu");
  if (p.command === "skip") parts.push("skip");
  if (p.command === "same") parts.push("same");
  if (p.command === "no") parts.push("no");
  if (note) parts.push(`note ${note}`);
  return parts.join(" ");
}
