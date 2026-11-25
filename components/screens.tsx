"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Repo } from "@/lib/repo";
import { displayDate, toISO } from "@/lib/dates";
import { fmtInches } from "@/lib/whatsapp";
import { NOISY_DB } from "@/lib/vad";
import { BLOUSE_FIELDS, CheckIn, Customer, FIELD_LABELS, FieldKey, isCore, Order, Session } from "@/lib/types";
import { Icon, L, PhonePad, TopBar } from "./ui";

export const PRACTICE_SCRIPT = [
  "chest 34 arai",
  "waist 28… illa 29",
  "length 15, shoulder 14",
  "sleeve 10 mukkal, boat neck, cotton",
  "mudinjichu",
  "delivery Friday, advance 500, total 1500",
  "sari",
];

/* ---------------- Home ---------------- */

export type Delivery = { order: Order; customer?: Customer };

export function Home(props: {
  repo: Repo;
  today: Delivery[];
  resume: Session | null;
  onResume: (yes: boolean) => void;
  onNewOrder: () => void;
  onDelivery: (d: Delivery) => void;
  onCustomer: (id: string) => void;
  onPractice: () => void;
  install?: () => void;
  online: boolean;
}) {
  return (
    <>
      <header className="top" style={{ gridTemplateColumns: "1fr auto" }}>
        <div className="brandmark">அளவு <span style={{ fontSize: "0.8rem", color: "var(--ink-2)", fontWeight: 600 }}>Alavu</span></div>
        <span className="muted">{props.online ? "" : "Offline · saved on phone"}</span>
      </header>

      {props.resume && (
        <div className="banner stack">
          <p>
            <b>{props.resume.customerName ?? "Customer"} — ஆர்டர் முடியவில்லை</b>
            <br />
            <span className="muted">Unfinished order. Continue?</span>
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => props.onResume(true)}><L ta="தொடர்" en="Continue" /></button>
            <button className="btn" onClick={() => props.onResume(false)}><L ta="நீக்கு" en="Discard" /></button>
          </div>
        </div>
      )}

      <button className="btn primary block huge" onClick={props.onNewOrder}>
        {Icon.plus()}
        <L ta="புதிய ஆர்டர்" en="New order" />
      </button>

      <h2 className="section-title"><L ta="இன்றைய டெலிவரி" en="Today's deliveries" /></h2>
      <div className="card" style={{ padding: "4px 14px" }}>
        {props.today.length === 0 ? (
          <p className="empty">இன்று டெலிவரி இல்லை · None today</p>
        ) : (
          <ul className="list">
            {props.today.map((d) => (
              <li key={d.order.id}>
                <button className="item" onClick={() => props.onDelivery(d)}>
                  <span>
                    <span className="big">{d.customer?.name ?? "?"}</span>
                    <br />
                    <span className="muted">{d.order.garment} · balance ₹{d.order.balance}</span>
                  </span>
                  <StatusPill s={d.order.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <h2 className="section-title"><L ta="வாடிக்கையாளர் தேடு" en="Find a customer" /></h2>
      <CustomerSearch repo={props.repo} onPick={props.onCustomer} />

      <div className="row" style={{ justifyContent: "center", marginTop: 26, flexWrap: "wrap" }}>
        <button className="btn link" onClick={props.onPractice}>பயிற்சி · Practice</button>
        {props.install && <button className="btn link" onClick={props.install}>Install app</button>}
      </div>
    </>
  );
}

export function StatusPill({ s }: { s: Order["status"] }) {
  const t = { pending: ["தைக்கணும்", "Pending"], ready: ["தயார்", "Ready"], delivered: ["கொடுத்தாச்சு", "Delivered"] }[s];
  return <span className={`pill ${s}`}><L ta={t[0]} en={t[1]} /></span>;
}

export function CustomerSearch({ repo, onPick, autoFocus }: { repo: Repo; onPick: (id: string) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [all, setAll] = useState<Customer[]>([]);
  useEffect(() => {
    repo.customers().then(setAll);
  }, [repo]);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const digits = t.replace(/\D/g, "");
    return all.filter((c) => c.name.toLowerCase().includes(t) || (digits.length >= 3 && c.phone?.includes(digits))).slice(0, 8);
  }, [q, all]);
  return (
    <div className="stack">
      <div style={{ position: "relative" }}>
        <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--ink-2)" }}>{Icon.search(26)}</span>
        <input
          className="input"
          style={{ paddingLeft: 52 }}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="பெயர் / நம்பர்"
          aria-label="Search customers by name or phone"
          autoFocus={autoFocus}
          autoComplete="off"
        />
      </div>
      {q.trim() && (
        <div className="card" style={{ padding: "4px 14px" }}>
          {hits.length === 0 ? (
            <p className="empty">யாரும் இல்லை · No match</p>
          ) : (
            <ul className="list">
              {hits.map((c) => (
                <li key={c.id}>
                  <button className="item" onClick={() => onPick(c.id)}>
                    <span className="big">{c.name}</span>
                    <span className="muted">{c.phone ? `…${c.phone.slice(-4)}` : "no phone"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- 1. Customer ---------------- */

export function CustomerScreen(props: {
  session: Session;
  step: "name" | "pick" | "phone";
  repo: Repo;
  qr: string;
  checkins: CheckIn[];
  prompt?: string;
  onCheckin: (c: CheckIn) => void;
  onName: (name: string) => void;
  onPhone: (d: string) => void;
  onPick: (id: string) => void;
  onNew: () => void;
  onChangeName: () => void;
  onBack: () => void;
}) {
  const { session: s, step } = props;
  const [open, setOpen] = useState<"qr" | "type" | "find" | null>(step === "name" ? null : "type");
  const [name, setName] = useState("");
  // Option A: while the QR is up, the next customer to check in is attached automatically.
  const seen = useRef(new Set(props.checkins.map((c) => c.id)));
  useEffect(() => {
    if (open !== "qr") {
      props.checkins.forEach((c) => seen.current.add(c.id));
      return;
    }
    const fresh = props.checkins.find((c) => !seen.current.has(c.id));
    if (fresh) props.onCheckin(fresh);
  }, [open, props.checkins]); // eslint-disable-line react-hooks/exhaustive-deps

  const bad = props.prompt?.startsWith("Phone number sariya illa");
  const toggle = (k: "qr" | "type" | "find") => setOpen((o) => (o === k ? null : k));

  if (step === "phone" || step === "pick") {
    return (
      <>
        <TopBar title={<L ta="வாடிக்கையாளர்" en="Customer" />} onBack={props.onChangeName} step={1} />
        {step === "pick" && s.awaiting?.k === "whichCustomer" && (
          <div className="stack">
            <p style={{ fontSize: "1.2rem" }}>
              <b>{s.awaiting.name}</b> ஏற்கனவே இருக்காங்க. அதே ஆளா?
              <br />
              <span className="muted">Already a customer. Same person?</span>
            </p>
            <PickList repo={props.repo} ids={s.awaiting.candidateIds} onPick={props.onPick} />
            <button className="btn block" onClick={props.onNew}><L ta={`புதியவர்: ${s.awaiting.name}`} en="No, a new customer" /></button>
          </div>
        )}
        {step === "phone" && (
          <div className="stack">
            <p style={{ fontSize: "1.25rem" }}>
              <b>{s.customerName}</b> · <L ta="கைபேசி எண்" en="Phone number" />
            </p>
            <PhonePad onDone={props.onPhone} bad={bad} />
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <TopBar title={<L ta="யாருக்கு?" en="Who is it for?" />} onBack={props.onBack} step={1} />
      {props.checkins.length > 0 && (
        <div className="card stack" style={{ marginBottom: 14 }}>
          <b><L ta="வந்து பதிவு செய்தவர்" en="Checked in just now" /></b>
          {props.checkins.map((c) => (
            <button key={c.id} className="btn block" style={{ justifyContent: "space-between" }} onClick={() => props.onCheckin(c)}>
              <span className="big">{c.name}</span>
              <span className="muted">…{c.phone.slice(-4)} {c.consent ? "· WhatsApp ✓" : ""}</span>
            </button>
          ))}
        </div>
      )}
      <div className="tiles">
        <button className={`tile ${open === "qr" ? "open" : ""}`} onClick={() => toggle("qr")} aria-expanded={open === "qr"}>
          <span className="ic">{Icon.qr()}</span>
          <L ta="QR ஸ்கேன் செய்யட்டும்" en="Customer scans the shop QR" />
          <span className="chev">{open === "qr" ? "▾" : "›"}</span>
        </button>
        {open === "qr" && (
          <div className="panel qr">
            {props.qr ? <img src={props.qr} alt="Shop check-in QR code" /> : <p>…</p>}
            <p style={{ textAlign: "center" }}>
              <b>காத்திருக்கிறது…</b>
              <br />
              <span className="muted">Waiting. She enters name, phone and WhatsApp consent on her phone; it fills in here.</span>
            </p>
          </div>
        )}
        <button className={`tile ${open === "type" ? "open" : ""}`} onClick={() => toggle("type")} aria-expanded={open === "type"}>
          <span className="ic">{Icon.keypad()}</span>
          <L ta="பெயர், நம்பர் டைப் செய்" en="Type name and phone" />
          <span className="chev">{open === "type" ? "▾" : "›"}</span>
        </button>
        {open === "type" && (
          <form className="panel stack" onSubmit={(e) => { e.preventDefault(); if (name.trim()) props.onName(name.trim()); }}>
            <label htmlFor="custname" className="field-label"><L ta="பெயர்" en="Name" /></label>
            <input id="custname" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="words" autoFocus />
            <button className="btn primary block" disabled={!name.trim()}><L ta="அடுத்து: நம்பர்" en="Next: phone" /></button>
          </form>
        )}
        <button className={`tile ${open === "find" ? "open" : ""}`} onClick={() => toggle("find")} aria-expanded={open === "find"}>
          <span className="ic">{Icon.search()}</span>
          <L ta="பழைய வாடிக்கையாளர்" en="Returning customer" />
          <span className="chev">{open === "find" ? "▾" : "›"}</span>
        </button>
        {open === "find" && (
          <div className="panel">
            <CustomerSearch repo={props.repo} onPick={props.onPick} autoFocus />
          </div>
        )}
      </div>
    </>
  );
}

function PickList({ repo, ids, onPick }: { repo: Repo; ids: string[]; onPick: (id: string) => void }) {
  const [list, setList] = useState<Customer[]>([]);
  useEffect(() => {
    Promise.all(ids.map((id) => repo.getCustomer(id))).then((l) => setList(l.filter(Boolean) as Customer[]));
  }, [repo, ids]);
  return (
    <div className="stack">
      {list.map((c) => (
        <button key={c.id} className="btn block" style={{ justifyContent: "space-between", minHeight: 72 }} onClick={() => onPick(c.id)}>
          <span className="big">{c.name}</span>
          <span className="muted">{c.phone ? `…${c.phone.slice(-4)}` : "no phone"} · {displayDate(c.createdAt.slice(0, 10))}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------------- 2. Garment ---------------- */

export function GarmentScreen({ name, onPick, onBack }: { name?: string; onPick: (g: string) => void; onBack: () => void }) {
  return (
    <>
      <TopBar title={<L ta="என்ன தைக்கணும்?" en="Which garment?" />} onBack={onBack} step={2} />
      <p className="muted" style={{ marginBottom: 12 }}>{name}</p>
      <button className="tile garment" onClick={() => onPick("blouse")}>
        <span className="ic">{Icon.blouse()}</span>
        <L ta="ரவிக்கை" en="Blouse" />
      </button>
      <p className="muted" style={{ textAlign: "center", marginTop: 14 }}>மற்ற உடைகள் விரைவில் · More garments later</p>
    </>
  );
}

/* ---------------- 3. Measure (voice) ---------------- */

export function MeasureScreen(props: {
  session: Session;
  prompt?: { text: string; spoken: boolean };
  onBack: () => void;
  onCancel: () => void;
  dock: React.ReactNode;
  debug: React.ReactNode;
}) {
  const s = props.session;
  const asking = s.awaiting?.k === "field" ? s.awaiting.field : undefined;
  return (
    <>
      <TopBar
        title={<L ta={s.customerName ?? "?"} en={s.mode === "practice" ? "Practice · blouse" : "Blouse measurements"} />}
        onBack={props.onBack}
        step={3}
        right={<button className="btn ghost" onClick={props.onCancel} aria-label="Cancel order">✕</button>}
      />
      {props.prompt?.text && <div className={`prompt ${props.prompt.spoken ? "" : "warn"}`} aria-live="polite">{props.prompt.spoken ? "🔊" : "ℹ︎"} {props.prompt.text}</div>}
      {s.fitHint && <div className="hint">⚠ {s.fitHint}</div>}
      {s.mode === "practice" && (
        <div className="card" style={{ marginBottom: 12 }}>
          <b><L ta="இதைச் சொல்லுங்கள்" en="Say this" /></b>
          <ol className="script">{PRACTICE_SCRIPT.map((l) => <li key={l}>{l}</li>)}</ol>
        </div>
      )}
      <div className="legend"><span><span className="core" />அவசியம் · required</span></div>
      <div className="notebook" role="table" aria-label="Measurements">
        {BLOUSE_FIELDS.map((f) => <NoteRow key={f} f={f} s={s} asking={asking === f} />)}
      </div>
      {props.debug}
      {props.dock}
    </>
  );
}

function NoteRow({ f, s, asking }: { f: FieldKey; s: Session; asking: boolean }) {
  const e = s.fields[f];
  const skipped = !e && s.skipped?.includes(f as never);
  const last = s.previous?.[f];
  let val: React.ReactNode = "—";
  let cls = "";
  let sub: string | undefined;
  if (e) {
    cls = e.status;
    val = e.options ? e.options.map(fmtInches).join(" / ") : fmtInches(e.value);
    if (e.status === "check") sub = e.suggest !== undefined ? `${fmtInches(e.suggest)}-ஆ? · say "aamaa"` : "சரி பாருங்க · check";
  } else if (skipped) {
    cls = "blank";
    val = "காலி · blank";
  }
  if (last !== undefined && (skipped || e?.status === "check")) sub = `Last time ${fmtInches(last)} · say "same"`;
  const label = FIELD_LABELS[f];
  return (
    <div className={`nrow ${cls} ${asking ? "ask" : ""}`} role="row">
      <span role="cell">{isCore(f) ? <span className="core" title="Required" aria-label="Required" /> : null}</span>
      <span className="name" role="cell"><L ta={label.ta} en={label.en} /></span>
      <span role="cell" className={`val ${typeof e?.value === "string" ? "txt" : ""} ${!e && !skipped ? "none" : ""}`}>
        {val}
        {sub && <span className="sub">{sub}</span>}
      </span>
    </div>
  );
}

/** Mic + noise meter + main action, fixed at the bottom of Measure. */
export function MicDock(props: {
  listening: boolean;
  talking: boolean;
  holding: boolean;
  mode: "auto" | "hold";
  enabled: boolean;
  noise: { levelDb: number; floorDb: number } | null;
  onMic: () => void;
  onHoldStart: (e: React.PointerEvent) => void;
  onHoldEnd: () => void;
  onMode: (m: "auto" | "hold") => void;
  onMicOff: () => void;
  action: React.ReactNode;
}) {
  const state = !props.enabled
    ? ["மைக் இல்லை", "Speech not set up – use debug typing"]
    : !props.listening
      ? ["தொட்டு பேசுங்க", "Tap the mic to start"]
      : props.mode === "hold"
        ? props.holding ? ["கேட்கிறது…", "Listening – let go to send"] : ["அழுத்திப் பேசுங்க", "Too noisy: hold while speaking"]
        : ["கேட்கிறது", "Listening – tap to stop"];
  return (
    <div className="dock">
      <div className="in">
        {props.listening && props.noise && <NoiseMeter {...props.noise} />}
        {props.listening && (
          <div className="holdbar">
            {props.mode === "hold" ? (
              <>
                <button className="btn link" onClick={() => props.onMode("auto")}>Back to auto-listen</button>
                <button className="btn link" onClick={props.onMicOff}>Mic off</button>
              </>
            ) : (
              <button className="btn link" onClick={() => props.onMode("hold")}>Use hold-to-talk</button>
            )}
          </div>
        )}
        <div className="actions">
          <button
            className={`mic ${props.listening ? (props.mode === "hold" ? "hold" : "on") : ""} ${props.talking || props.holding ? "talking" : ""}`}
            onClick={props.onMic}
            onPointerDown={props.onHoldStart}
            onPointerUp={props.onHoldEnd}
            onPointerCancel={props.onHoldEnd}
            onContextMenu={(e) => props.mode === "hold" && e.preventDefault()}
            disabled={!props.enabled}
            aria-label={state[1]}
            aria-pressed={props.listening}
          >
            {Icon.mic()}
          </button>
          <div className="stack" style={{ gap: 8 }}>
            <span className="micstate"><L ta={state[0]} en={state[1]} /></span>
            {props.action}
          </div>
        </div>
      </div>
    </div>
  );
}

function NoiseMeter({ levelDb, floorDb }: { levelDb: number; floorDb: number }) {
  const lo = -75;
  const hi = -10;
  const pct = (db: number) => `${Math.max(0, Math.min(100, ((db - lo) / (hi - lo)) * 100))}%`;
  const loud = floorDb > NOISY_DB;
  return (
    <div className="meter" aria-label={`Background noise ${Math.round(floorDb)} dB`}>
      <span className="meterlabel">சத்தம்</span>
      <div className="meterbar">
        <div className="meterfill" style={{ width: pct(levelDb) }} />
        <div className="meterfloor" style={{ left: pct(floorDb) }} />
        <div className="meterlimit" style={{ left: pct(NOISY_DB) }} />
      </div>
      <span className={loud ? "meterlabel loud" : "meterlabel"}>Noise {Math.round(floorDb)} dB{loud ? " · too loud" : ""}</span>
    </div>
  );
}

/** Small mic toggle for the top bar on Order details / Review (voice still works there). */
export function MicChip({ on, onClick, enabled }: { on: boolean; onClick: () => void; enabled: boolean }) {
  if (!enabled) return null;
  return (
    <button className={`micchip ${on ? "on" : ""}`} onClick={onClick} aria-pressed={on} aria-label={on ? "Mic on, tap to stop" : "Mic off, tap to listen"}>
      <span className="dot" /> {on ? "🎤 On" : "🎤 Off"}
    </button>
  );
}

/* ---------------- 4. Order details ---------------- */

function nextWeekday(today: Date, wd: number): Date {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const add = (wd - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + add);
  return d;
}

export function DetailsScreen(props: {
  session: Session;
  prompt?: { text: string; spoken: boolean };
  micChip: React.ReactNode;
  onBack: () => void;
  onChange: (d: { deliveryDate?: string; total?: number; advance?: number }) => void;
  onNext: () => void;
}) {
  const o = props.session.order;
  const today = new Date();
  const chips: [string, string, string][] = [
    ["இன்று", "Today", toISO(today)],
    ["நாளை", "Tomorrow", toISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1))],
    ["வெள்ளி", "Friday", toISO(nextWeekday(today, 5))],
  ];
  const isChip = chips.some((c) => c[2] === o.deliveryDate);
  const [total, setTotal] = useState(o.total?.toString() ?? "");
  const [adv, setAdv] = useState(o.advance?.toString() ?? "");
  // Voice may fill these too.
  useEffect(() => setTotal(o.total?.toString() ?? ""), [o.total]);
  useEffect(() => setAdv(o.advance?.toString() ?? ""), [o.advance]);
  const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));
  const bal = o.total !== undefined ? o.total - (o.advance ?? 0) : undefined;
  return (
    <>
      <TopBar title={<L ta="ஆர்டர் விவரம்" en="Order details" />} onBack={props.onBack} step={4} right={props.micChip} />
      {props.prompt?.text && <div className={`prompt ${props.prompt.spoken ? "" : "warn"}`} aria-live="polite">{props.prompt.spoken ? "🔊" : "ℹ︎"} {props.prompt.text}</div>}
      <h2 className="section-title" style={{ marginTop: 0 }}><L ta="டெலிவரி தேதி" en="Delivery date" /></h2>
      <div className="chips" role="radiogroup" aria-label="Delivery date">
        {chips.map(([ta, en, iso]) => (
          <button key={en} className={`chip ${o.deliveryDate === iso ? "on" : ""}`} role="radio" aria-checked={o.deliveryDate === iso} onClick={() => props.onChange({ deliveryDate: iso })}>
            <L ta={ta} en={`${en} · ${displayDate(iso)}`} />
          </button>
        ))}
        <label className={`chip ${o.deliveryDate && !isChip ? "on" : ""}`} style={{ display: "grid", placeItems: "center" }}>
          <L ta="தேதி தேர்வு" en={o.deliveryDate && !isChip ? displayDate(o.deliveryDate) : "Pick date"} />
          <input
            type="date"
            aria-label="Pick a delivery date"
            min={toISO(today)}
            value={o.deliveryDate && !isChip ? o.deliveryDate : ""}
            onChange={(e) => e.target.value && props.onChange({ deliveryDate: e.target.value })}
          />
        </label>
      </div>

      <h2 className="section-title"><L ta="மொத்தம் · முன்பணம்" en="Total and advance" /></h2>
      <div className="card stack">
        <label>
          <span className="field-label"><L ta="மொத்தம்" en="Total" /></span>
          <div className="money"><span>₹</span>
            <input className="input" inputMode="numeric" value={total} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setTotal(v); props.onChange({ total: num(v) }); }} placeholder="0" />
          </div>
        </label>
        <label>
          <span className="field-label"><L ta="முன்பணம்" en="Advance" /></span>
          <div className="money"><span>₹</span>
            <input className="input" inputMode="numeric" value={adv} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setAdv(v); props.onChange({ advance: num(v) }); }} placeholder="0" />
          </div>
        </label>
        <div className="balance">
          <L ta="மீதி" en="Balance" />
          <b style={{ color: bal !== undefined && bal < 0 ? "var(--danger)" : undefined }}>{bal !== undefined ? `₹${bal}` : "—"}</b>
        </div>
      </div>
      <p className="muted" style={{ marginTop: 10 }}>Or say it: “delivery Friday, total 1500, advance 500”</p>
      <div className="dock"><div className="in">
        <button className="btn primary block" style={{ minHeight: 64 }} disabled={!o.deliveryDate || o.total === undefined} onClick={props.onNext}>
          <L ta="அடுத்து: சரிபார்" en="Next: review" />
        </button>
      </div></div>
    </>
  );
}

/* ---------------- 5. Review ---------------- */

export function ReviewScreen(props: {
  session: Session;
  prompt?: { text: string; spoken: boolean };
  micChip: React.ReactNode;
  onSave: () => void;
  onEditMeasure: () => void;
  onEditDetails: () => void;
}) {
  const s = props.session;
  const o = s.order;
  const adv = o.advance ?? 0;
  const rows = BLOUSE_FIELDS.filter((f) => s.fields[f] && s.fields[f]!.value !== "");
  return (
    <>
      <TopBar title={<L ta="சரிபார்" en="Review" />} onBack={props.onEditDetails} step={5} right={props.micChip} />
      <div className="card summary stack">
        <div className="row between">
          <h2>{s.customerName}</h2>
          <span className="muted">{s.customerPhone ? `…${s.customerPhone.slice(-4)}` : ""} · ரவிக்கை blouse</span>
        </div>
        <dl>
          {rows.map((f) => (
            <FragmentRow key={f} k={<L ta={FIELD_LABELS[f].ta} en={FIELD_LABELS[f].en} />} v={fmtInches(s.fields[f]!.value)} />
          ))}
          {s.skipped?.map((f) => <FragmentRow key={f} k={<L ta={FIELD_LABELS[f].ta} en={FIELD_LABELS[f].en} />} v="—" />)}
        </dl>
        <dl>
          <FragmentRow k={<L ta="டெலிவரி" en="Delivery" />} v={o.deliveryDate ? displayDate(o.deliveryDate) : "—"} />
          <FragmentRow k={<L ta="மொத்தம்" en="Total" />} v={`₹${o.total ?? "—"}`} />
          <FragmentRow k={<L ta="முன்பணம்" en="Advance" />} v={`₹${adv}`} />
        </dl>
        <dl className="total">
          <FragmentRow k={<L ta="மீதி" en="Balance" />} v={o.total !== undefined ? `₹${o.total - adv}` : "—"} />
        </dl>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn block" onClick={props.onEditMeasure}><L ta="அளவு மாற்று" en="Edit measurements" /></button>
        <button className="btn block" onClick={props.onEditDetails}><L ta="விவரம் மாற்று" en="Edit details" /></button>
      </div>
      <div className="dock"><div className="in">
        <button className="btn primary block" style={{ minHeight: 72 }} onClick={props.onSave}>
          <L ta="சேமி" en="Save · or say “sari”" />
        </button>
      </div></div>
    </>
  );
}

function FragmentRow({ k, v }: { k: React.ReactNode; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

/* ---------------- 6. After save ---------------- */

export function SavedScreen({ name, whatsapp, waHref, practice, onHome }: { name?: string; whatsapp?: string; waHref?: string; practice?: boolean; onHome: () => void }) {
  return (
    <div className="done">
      <div className="tick">{Icon.check()}</div>
      <h1><L ta={practice ? "பயிற்சி முடிந்தது" : "சேமிக்கப்பட்டது"} en={practice ? "Practice done. Nothing was saved." : `Saved${name ? ` · ${name}` : ""}`} /></h1>
      {waHref && whatsapp && (
        <>
          <pre className="wa" style={{ width: "100%", textAlign: "left" }}>{whatsapp}</pre>
          <a className="btn go block" style={{ minHeight: 72 }} href={waHref} target="_blank" rel="noreferrer">
            <L ta="WhatsApp-ல் அனுப்பு" en="Send on WhatsApp" />
          </a>
        </>
      )}
      {!practice && !waHref && <p className="muted">WhatsApp ஒப்புதல் இல்லை · No WhatsApp consent, so no message.</p>}
      <button className={`btn block ${waHref ? "" : "primary"}`} style={{ minHeight: 64 }} onClick={onHome}>
        <L ta="முகப்பு" en="Home" />
      </button>
    </div>
  );
}

