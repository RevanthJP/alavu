import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addFitNote, chooseGarment, Ctx, customerStep, EngineState, focusField, formatFitNote, handle, Result, setFieldValue,
  setNewCustomer, setOrderDetails, startSession, undo,
} from "@/lib/engine";
import { parseUtterance } from "@/lib/parse";
import { makeRepo, memoryStore } from "@/lib/repo";

const TODAY = new Date(2026, 10, 24);
const CORE = "length 15, chest 34, waist 29, shoulder 14, sleeve 10";

function setup() {
  let n = 0;
  const repo = makeRepo(memoryStore());
  const ctx: Ctx = { repo, today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = { session: null };
  const run = async (f: Result | Promise<Result>) => {
    const r = await f;
    st = r.state;
    return r;
  };
  const say = (t: string) => run(handle(st, t, ctx));
  return { repo, ctx, run, say, get st() { return st; }, get s() { return st.session!; } };
}

async function measuring(t: ReturnType<typeof setup>, consent = true) {
  await t.run(startSession(t.ctx, { name: "Priya", phone: "9876543210", consent }));
  await t.run(chooseGarment(t.st, "blouse"));
}

async function saveOrder(t: ReturnType<typeof setup>, extra = "") {
  await t.say(`${CORE}${extra}, delivery Friday, total 1000`);
  await t.say("mudinjichu");
  return t.say("sari");
}

describe("QR check-in removed: fully offline", () => {
  it("no check-in page, API, store or Supabase/QR packages", () => {
    for (const f of ["app/checkin/page.tsx", "app/api/checkin/route.ts", "lib/checkinStore.ts", "supabase"]) expect(existsSync(f)).toBe(false);
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.filter((d) => /supabase|qrcode/.test(d))).toEqual([]);
  });
});

describe("customer screen: name, phone pad, WhatsApp checkbox", () => {
  it("needs a name and a valid 10-digit mobile number", async () => {
    const t = setup();
    await t.run(startSession(t.ctx));
    let r = await t.run(setNewCustomer(t.st, { name: " ", phone: "9876543210", consent: true }, t.ctx));
    expect(customerStep(t.s)).toBe("name");
    r = await t.run(setNewCustomer(t.st, { name: "Divya", phone: "12345", consent: true }, t.ctx));
    expect(r.show).toBe("Phone number sariya illa. 10 digit number type pannunga.");
    expect(customerStep(t.s)).toBe("name");
    r = await t.run(setNewCustomer(t.st, { name: "Divya", phone: "98765 01234", consent: false }, t.ctx));
    expect(customerStep(t.s)).toBeUndefined();
    expect(t.s).toMatchObject({ customerName: "Divya", customerPhone: "9876501234", customerConsent: false });
  });

  it("an unticked box means no WhatsApp: the saved customer has no consent and no message is offered", async () => {
    const t = setup();
    await measuring(t, false);
    const r = await saveOrder(t);
    expect((await t.repo.customers())[0].whatsappConsent).toBe(false);
    expect(r.effects[0]).toMatchObject({ type: "saved", whatsapp: undefined });
  });

  it("a number already on file uses that customer, and this order's tick updates her consent", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "p1", name: "Priya", phone: "9876543210", whatsappConsent: false, createdAt: "1" });
    await measuring(t, true);
    expect(t.s.customerId).toBe("p1");
    await saveOrder(t);
    expect(await t.repo.getCustomer("p1")).toMatchObject({ whatsappConsent: true });
    expect(await t.repo.customers()).toHaveLength(1);
  });
});

describe("undo: button and 'thappu'", () => {
  it("parser: 'thappu' is an undo event", () => {
    expect(parseUtterance("thappu", TODAY).events).toEqual([{ t: "undo" }]);
  });

  it("'thappu' takes back the last change only, silently", async () => {
    const t = setup();
    await measuring(t);
    await t.say("chest 34");
    await t.say("waist 28");
    const r = await t.say("thappu");
    expect(r.say).toBeUndefined();
    expect(t.s.fields.waist).toBeUndefined();
    expect(t.s.fields.chest).toEqual({ value: 34, status: "ok" });
    await t.say("thappu");
    expect(t.s.fields.chest).toBeUndefined();
    expect((await t.say("thappu")).show).toBe("Undo panna edhuvum illa.");
  });

  it("the Undo button undoes a correction, a skip, and typed order details", async () => {
    const t = setup();
    await measuring(t);
    await t.say("waist 28");
    await t.say("waist 30");
    await t.run(undo(t.st));
    expect(t.s.fields.waist?.value).toBe(28);
    await t.say("armhole 40");
    await t.say("vidunga");
    await t.run(undo(t.st));
    expect(t.s.fields.armhole?.status).toBe("check");
    await t.run(setOrderDetails(t.st, { total: 1500 }));
    await t.run(undo(t.st));
    expect(t.s.order.total).toBeUndefined();
  });

  it("chatter that changes nothing adds no undo step", async () => {
    const t = setup();
    await measuring(t);
    await t.say("chest 34");
    await t.say("anna tea kudunga");
    await t.run(undo(t.st));
    expect(t.s.fields.chest).toBeUndefined();
  });
});

describe("tap a field on Measure to edit it", () => {
  it("typing a value sets just that field, with the same range checks", async () => {
    const t = setup();
    await measuring(t);
    let r = await t.run(setFieldValue(t.st, "chest", "34.5", t.ctx));
    expect(t.s.fields.chest).toEqual({ value: 34.5, status: "ok" });
    expect(r.say).toBeUndefined();
    r = await t.run(setFieldValue(t.st, "shoulder", "140", t.ctx));
    expect(r.say).toBe("Shoulder 140-aa? Romba adhigama irukku. 14-aa?");
    r = await t.run(setFieldValue(t.st, "neckStyle", "boat", t.ctx));
    expect(t.s.fields.neckStyle).toEqual({ value: "boat", status: "ok" });
  });

  it("clearing: optional fields go blank, core fields can't", async () => {
    const t = setup();
    await measuring(t);
    await t.say("armhole 16, chest 34");
    await t.run(setFieldValue(t.st, "armhole", "", t.ctx));
    expect(t.s.fields.armhole).toBeUndefined();
    expect(t.s.skipped).toContain("armhole");
    const r = await t.run(setFieldValue(t.st, "chest", "", t.ctx));
    expect(r.show).toBe("Chest kandippa venum.");
    expect(t.s.fields.chest?.value).toBe(34);
  });

  it("re-speaking just that field: the next number goes to the tapped field", async () => {
    const t = setup();
    await measuring(t);
    await t.say("waist 28");
    await t.run(focusField(t.st, "sleeveRound"));
    await t.say("12 arai");
    expect(t.s.fields.sleeveRound).toEqual({ value: 12.5, status: "ok" });
    expect(t.s.fields.waist?.value).toBe(28);
  });

  it("editing another field doesn't lose the pending suggestion: 'aamaa' still answers it", async () => {
    const t = setup();
    await measuring(t);
    await t.say("shoulder 140");
    await t.run(focusField(t.st, "sleeveLength"));
    await t.run(setFieldValue(t.st, "sleeveLength", "10.5", t.ctx));
    await t.say("aamaa");
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
    expect(t.s.fields.sleeveLength?.value).toBe(10.5);
    await t.say("thappu");
    expect(t.s.fields.shoulder?.status).toBe("check");
    expect(t.s.fields.sleeveLength?.value).toBe(10.5);
  });

  it("closing the edit sheet without an answer also goes back to the pending suggestion", async () => {
    const t = setup();
    await measuring(t);
    await t.say("shoulder 140");
    await t.run(focusField(t.st, "armhole"));
    await t.run(focusField(t.st, null));
    expect(t.s.awaiting).toEqual({ k: "field", field: "shoulder" });
  });

  it("a typed edit can be undone", async () => {
    const t = setup();
    await measuring(t);
    await t.say("chest 34");
    await t.run(setFieldValue(t.st, "chest", "36", t.ctx));
    await t.run(undo(t.st));
    expect(t.s.fields.chest?.value).toBe(34);
  });
});

describe("fit notes", () => {
  it("'waist arai inch loose' is tidied; free text is kept as typed", () => {
    expect(formatFitNote("waist arai inch loose", TODAY)).toBe("waist 0.5 inch loose");
    expect(formatFitNote("  sleeve konjam tight  ", TODAY)).toBe("sleeve konjam tight");
  });

  it("is saved with the order's fabric and shows on Measure for the same fabric only", async () => {
    const t = setup();
    await measuring(t);
    await saveOrder(t, ", cotton");
    const cust = (await t.repo.customers())[0];
    const order = (await t.repo.orders(cust.id))[0];
    const note = await addFitNote(t.ctx, cust.id, "waist arai inch loose", order.id);
    expect(note).toMatchObject({ fabric: "cotton", garment: "blouse", orderId: order.id, adjustment: "waist 0.5 inch loose" });
    await addFitNote(t.ctx, cust.id, "sleeve quarter tight"); // customer page: goes with the latest order (cotton)
    await t.repo.saveFitNote({ id: "silk1", customerId: cust.id, garment: "blouse", fabric: "silk", adjustment: "chest 1 inch tight", date: "2026-01-01" });

    await t.run(startSession(t.ctx, { name: "Priya", phone: "9876543210", consent: true }));
    await t.run(chooseGarment(t.st, "blouse"));
    expect(t.s.fitNotes).toHaveLength(3); // fabric not said yet: all blouse notes
    await t.say("silk");
    expect(t.s.fitNotes).toEqual(["silk blouse: chest 1 inch tight"]);
    await t.say("cotton");
    expect(t.s.fitNotes?.every((n) => n.startsWith("cotton"))).toBe(true);
    expect(t.s.fitNotes).toContain("cotton blouse: waist 0.5 inch loose");
  });

  it("an empty note is not saved", async () => {
    const t = setup();
    expect(await addFitNote(t.ctx, "x", "   ")).toBeUndefined();
  });
});

describe("no-key mode", () => {
  it("placeholder or empty keys count as no key", async () => {
    const { realKey } = await import("@/lib/keys");
    expect(realKey(undefined)).toBeUndefined();
    expect(realKey("")).toBeUndefined();
    expect(realKey("your-sarvam-api-key-here")).toBeUndefined();
    expect(realKey(" sk_real_value ")).toBe("sk_real_value");
  });
  it(".env.example lists every variable the code reads, with placeholders only", () => {
    const ex = readFileSync(".env.example", "utf8");
    for (const v of ["SARVAM_API_KEY", "SARVAM_STT_MODEL", "SARVAM_STT_MODE", "SARVAM_TTS_MODEL", "SARVAM_TTS_SPEAKER", "ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"]) expect(ex).toMatch(new RegExp(`^${v}=`, "m"));
    for (const m of ex.matchAll(/^[A-Z_]*KEY=(.*)$/gm)) expect(m[1]).toMatch(/^your-.*-here$/);
  });
  it("config reports no speech key when none is set", async () => {
    const saved = process.env.SARVAM_API_KEY;
    delete process.env.SARVAM_API_KEY;
    const { GET } = await import("@/app/api/config/route");
    expect(await GET().json()).toMatchObject({ stt: false, tts: false });
    if (saved !== undefined) process.env.SARVAM_API_KEY = saved;
  });
});
