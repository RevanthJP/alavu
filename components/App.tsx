"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { idbStore } from "@/lib/idb";
import { makeRepo, Repo } from "@/lib/repo";
import {
  attachCheckin, backToGarment, chooseCustomer, chooseGarment, confirmSave, Ctx, customerStep, Effect, EngineState, handle, newCustomer,
  proceed, proposalToText, resetCustomer, Result, setOrderDetails, setPhone, setStage, startForCustomer, startSession,
} from "@/lib/engine";
import { ChunkRecorder } from "@/lib/recorder";
import { speak, stopSpeaking } from "@/lib/speak";
import { beep } from "@/lib/beep";
import { toISO } from "@/lib/dates";
import { readyMessage, waLink } from "@/lib/whatsapp";
import type { CheckIn, Session } from "@/lib/types";
import { ProposalSchema } from "@/lib/validate";
import CustomerView from "./CustomerView";
import { CustomerScreen, Delivery, DetailsScreen, GarmentScreen, Home, MeasureScreen, MicChip, MicDock, ReviewScreen, SavedScreen, StatusPill } from "./screens";
import { L } from "./ui";

/** Extra quiet time after a reply ends before the mic listens again (speaker tail, room echo). */
const ECHO_TAIL_MS = 500;
/** Spoken once, ever, the first time the mic is used. */
const MIC_TIP = "Phone-ah pakkathula vechukonga.";
/** Noise floor stayed above the threshold (lib/vad.ts NOISY_DB). */
const NOISY_SAY = "Romba sathama irukku, phone pakkathula pesunga.";

type Config = { stt: boolean; tts: boolean; llm: boolean; checkins: string };
type View =
  | { k: "home" }
  | { k: "customer"; id: string }
  | { k: "saved"; name?: string; whatsapp?: { phone: string; text: string }; practice?: boolean };
type Prompt = { text: string; spoken: boolean } | undefined;

export default function App() {
  // Created after mount: the server render and the first client render must match (no IndexedDB on the server).
  const [repo, setRepo] = useState<Repo | null>(null);
  useEffect(() => setRepo(makeRepo(idbStore())), []);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [st, setSt] = useState<EngineState>({ session: null });
  const stRef = useRef(st);
  stRef.current = st;
  const [view, setView] = useState<View>({ k: "home" });
  const [prompt, setPrompt] = useState<Prompt>();
  const [sheet, setSheet] = useState<Delivery | "cancel" | null>(null);
  const [resume, setResume] = useState<Session | null>(null);
  const [shop, setShop] = useState("");
  const [qr, setQr] = useState("");
  const [checkins, setCheckins] = useState<CheckIn[]>([]);
  const [today, setToday] = useState<Delivery[]>([]);
  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(false);
  const [noise, setNoise] = useState<{ levelDb: number; floorDb: number } | null>(null);
  const [micMode, setMicMode] = useState<"auto" | "hold">("auto");
  const [holding, setHolding] = useState(false);
  const lastMeter = useRef(0);
  const [debug, setDebug] = useState(false);
  const [typed, setTyped] = useState("");
  const [online, setOnline] = useState(true);
  const [installEvt, setInstallEvt] = useState<(Event & { prompt: () => void }) | null>(null);
  const [refresh, setRefresh] = useState(0);
  const recRef = useRef<ChunkRecorder | null>(null);
  /** Bumped every time the mic starts or stops; audio from an older mic session is thrown away. */
  const micGen = useRef(0);
  /** Bumped for every reply; only the latest reply may un-pause the mic. */
  const sayGen = useRef(0);
  const micModeRef = useRef<"auto" | "hold">("auto");
  micModeRef.current = micMode;
  /** True from the start of a reply until the mic is allowed to listen again. */
  const speakingNow = useRef(false);
  const queue = useRef(Promise.resolve());

  const ctx = useCallback((extra: Partial<Ctx> = {}): Ctx => ({ repo: repo!, today: new Date(), ...extra }), [repo]);

  /* ---------- boot ---------- */
  useEffect(() => {
    if (!repo) return;
    (async () => {
      let id = await repo.getMeta<string>("shopId");
      if (!id) {
        id = crypto.randomUUID();
        await repo.setMeta("shopId", id);
      }
      setShop(id);
      setQr(await QRCode.toDataURL(`${location.origin}/checkin?shop=${id}`, { margin: 1, width: 440 }));
      const draft = await repo.getDraft();
      if (draft && draft.mode === "live") setResume(draft);
    })();
    fetch("/api/config").then((r) => r.json()).then(setCfg).catch(() => setCfg({ stt: false, tts: false, llm: false, checkins: "offline" }));
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js");
    const onBip = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as Event & { prompt: () => void });
    };
    window.addEventListener("beforeinstallprompt", onBip);
    const net = () => setOnline(navigator.onLine);
    net();
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, [repo]);

  useEffect(() => {
    if (!repo) return;
    (async () => {
      const orders = await repo.ordersDueOn(toISO(new Date()));
      setToday(await Promise.all(orders.map(async (o) => ({ order: o, customer: await repo.getCustomer(o.customerId) }))));
    })();
  }, [repo, refresh, st.session]);

  // Poll check-ins (the customer's phone posts them).
  useEffect(() => {
    if (!shop || !repo) return;
    let stop = false;
    const tick = async () => {
      if (!navigator.onLine) return;
      try {
        const r = await fetch(`/api/checkin?shop=${shop}`);
        const { checkins: list } = await r.json();
        const consumed = await repo.consumedCheckins();
        if (!stop) setCheckins((list ?? []).filter((c: CheckIn) => !consumed.includes(c.id)));
      } catch {
        /* offline */
      }
    };
    tick();
    const t = setInterval(tick, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [shop, repo, refresh]);

  /* ---------- speech ---------- */
  const say = useCallback(
    async (text?: string) => {
      if (!text) return;
      const id = ++sayGen.current;
      // Don't transcribe our own voice: the mic ignores everything until the last reply has finished, plus a short tail.
      speakingNow.current = true;
      if (recRef.current) recRef.current.paused = true;
      await speak(text, !!cfg?.tts);
      if (id !== sayGen.current) return; // a newer reply is playing; it will un-pause
      await new Promise((r) => setTimeout(r, ECHO_TAIL_MS));
      if (id !== sayGen.current) return;
      speakingNow.current = false;
      if (recRef.current) recRef.current.paused = false;
    },
    [cfg],
  );

  const stopMic = useCallback(() => {
    micGen.current++; // drops chunks still in flight
    recRef.current?.stop();
    recRef.current = null;
    setListening(false);
    setTalking(false);
    setHolding(false);
    setNoise(null);
  }, []);

  /* ---------- engine plumbing ---------- */
  const applyEffects = useCallback(
    async (effects: Effect[], before: Session | null) => {
      for (const e of effects) {
        if (e.type === "saved") {
          const c = await repo!.getCustomer(e.customerId);
          setView({ k: "saved", name: c?.name, whatsapp: e.whatsapp });
        } else if (e.type === "practiceDone") {
          await repo!.setMeta("onboarded", true);
          setView({ k: "saved", practice: true, name: before?.customerName });
        } else if (e.type === "cancelled") {
          setView({ k: "home" });
        }
      }
      setRefresh((x) => x + 1);
    },
    [repo],
  );

  const commit = useCallback(
    async (r: Result) => {
      const before = stRef.current.session;
      setSt(r.state);
      stRef.current = r.state;
      if (r.state.session?.mode === "live") await repo!.saveDraft(r.state.session); // autosave after every step
      else if (!r.state.session) await repo!.clearDraft();
      setPrompt(r.say ? { text: r.say, spoken: true } : r.show ? { text: r.show, spoken: false } : undefined);
      await applyEffects(r.effects, before);
      if (!r.state.session) stopMic();
      void say(r.say); // only what needs the tailor is spoken
    },
    [repo, applyEffects, say, stopMic],
  );

  /** Run one engine step in order with voice results. */
  const run = useCallback(
    (f: () => Result | Promise<Result>) => {
      queue.current = queue.current.then(async () => commit(await f()));
      return queue.current;
    },
    [commit],
  );

  const processText = useCallback(
    (text: string) =>
      run(async () => {
        const before = stRef.current;
        let r = await handle(before, text, ctx());
        const last = r.state.session?.log.at(-1);
        // Fallback: rules understood nothing -> ask Claude, then apply its validated JSON through the same rules.
        if (cfg?.llm && navigator.onLine && last?.kind === "ignored" && /[a-z஀-௿]{3}/i.test(text)) {
          try {
            const resp = await fetch("/api/extract", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ text, today: toISO(new Date()) }),
            });
            const { proposal } = await resp.json();
            const ok = ProposalSchema.safeParse(proposal);
            if (ok.success && !ok.data.unclear) {
              const canon = proposalToText(ok.data);
              if (canon) {
                const lowConf = ok.data.fields.some((f) => !f.confident);
                r = await handle(before, canon, ctx(lowConf ? { confidence: 0.5 } : {}));
                r.state.session?.log.push({ kind: "heard", text: `(AI read "${text}" as) ${canon}` });
              }
            }
          } catch {
            /* keep rule result */
          }
        }
        return r;
      }),
    [ctx, cfg, run],
  );

  /* ---------- mic ---------- */
  const startMic = useCallback(async () => {
    if (!cfg?.stt) return;
    const gen = ++micGen.current;
    const rec = new ChunkRecorder(
      async (blob) => {
        if (gen !== micGen.current) return; // mic was turned off: discard
        const fd = new FormData();
        fd.append("audio", blob, "chunk.wav");
        try {
          const r = await fetch("/api/stt", { method: "POST", body: fd });
          const { transcript, error } = await r.json();
          if (gen !== micGen.current) return; // turned off while this was being transcribed: discard
          if (error) setPrompt({ text: `Speech error: ${error}`, spoken: false });
          else processText(transcript ?? "");
        } catch {
          if (gen === micGen.current) setPrompt({ text: "Network illa – debug box-la type pannunga.", spoken: false });
        }
      },
      (t) => setTalking(t),
      {
        onLevel: (l) => {
          const now = performance.now();
          if (now - lastMeter.current < 150) return;
          lastMeter.current = now;
          setNoise({ levelDb: l.levelDb, floorDb: l.floorDb });
        },
        onNoisy: () => {
          if (gen !== micGen.current) return;
          setMicMode("hold");
          if (recRef.current) recRef.current.mode = "hold";
          setPrompt({ text: NOISY_SAY, spoken: true });
          void say(NOISY_SAY);
        },
      },
    );
    rec.mode = micModeRef.current;
    rec.paused = true; // until the start beep has played
    recRef.current = rec;
    try {
      await rec.start();
      if (gen !== micGen.current) return rec.stop();
      setListening(true);
      await beep(); // no speech: a short beep and the mic turns green
      if (gen === micGen.current) rec.paused = speakingNow.current;
    } catch {
      if (recRef.current === rec) recRef.current = null;
      setPrompt({ text: "Mic permission illa.", spoken: false });
    }
  }, [cfg, processText, say]);

  async function micTap() {
    if (listening) {
      if (micMode === "hold") return; // in hold mode the big button is press-and-hold; "Mic off" stops
      return stopMic();
    }
    if (!(await repo!.getMeta("micTipShown"))) {
      await repo!.setMeta("micTipShown", true); // once, ever
      setPrompt({ text: MIC_TIP, spoken: true });
      await say(MIC_TIP);
    }
    await startMic();
  }

  /** Hold-to-talk: pressing interrupts Alavu and records; releasing sends what was said. */
  function holdStart(e: React.PointerEvent) {
    if (micMode !== "hold" || !listening || !recRef.current) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    sayGen.current++;
    stopSpeaking();
    speakingNow.current = false;
    recRef.current.paused = false;
    recRef.current.held = true;
    setHolding(true);
  }
  function holdEnd() {
    if (!holding) return;
    if (recRef.current) recRef.current.held = false;
    setHolding(false);
  }
  function setMode(m: "auto" | "hold") {
    setMicMode(m);
    if (recRef.current) {
      recRef.current.held = false;
      recRef.current.mode = m;
    }
    setHolding(false);
  }

  /* ---------- order actions ---------- */
  async function newOrder(mode: "live" | "practice" = "live") {
    setView({ k: "home" });
    setResume(null);
    await run(() => startSession(ctx(), undefined, mode));
  }
  async function takeCheckin(c: CheckIn) {
    await run(() => attachCheckin(stRef.current, c, ctx()));
    fetch(`/api/checkin?shop=${shop}&id=${c.id}`, { method: "DELETE" }).catch(() => {});
    setCheckins((l) => l.filter((x) => x.id !== c.id));
  }
  async function discardOrder() {
    setSheet(null);
    stopMic();
    stopSpeaking();
    await run(() => ({ state: { session: null }, effects: [] }));
    setView({ k: "home" });
  }
  async function continueDraft(yes: boolean) {
    if (yes && resume) await run(() => ({ state: { session: resume }, effects: [] }));
    else await repo!.clearDraft();
    setResume(null);
  }
  async function fromCustomerPage(id: string, reuse: boolean) {
    setView({ k: "home" });
    await run(() => startForCustomer(ctx(), id, reuse));
  }
  async function markDelivery(d: Delivery, status: "ready" | "delivered") {
    const o = { ...d.order, status, synced: false };
    await repo!.saveOrder(o);
    setSheet(status === "ready" ? { ...d, order: o } : null);
    setRefresh((x) => x + 1);
  }

  /* ---------- render ---------- */
  const s = st.session;
  const orderScreen = s ? (customerStep(s) ? "customer" : !s.garmentChosen ? "garment" : s.stage ?? "measure") : null;
  const micChip = <MicChip on={listening} enabled={!!cfg?.stt && online} onClick={() => (listening ? stopMic() : micTap())} />;

  const debugPanel = (
    <div className="debug">
      <button className="btn link" style={{ justifySelf: "start" }} onClick={() => setDebug((x) => !x)} aria-expanded={debug}>
        {debug ? "▾" : "▸"} Debug: type transcript
      </button>
      {debug && s && (
        <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); const t = typed; setTyped(""); if (t.trim()) processText(t); }}>
            <input id="typed" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="chest 34 arai, waist 28…" autoComplete="off" aria-label="Type transcript" />
            <button className="btn primary" type="submit" disabled={!typed.trim()}>Send</button>
          </form>
          <div className="log">
            {s.log.slice(-15).map((l, i) =>
              l.kind === "draft" ? (
                <table key={i} className="logdraft"><tbody>
                  {(l.rows ?? []).length === 0 ? <tr><td colSpan={2}>(draft empty)</td></tr> : l.rows!.map(([f, v]) => (
                    <tr key={f} className={v.endsWith("?") ? "check" : undefined}><td>{f}</td><td>{v}</td></tr>
                  ))}
                </tbody></table>
              ) : (
                <div key={i} className={l.kind}>{l.kind === "said" ? "🔊 " : l.kind === "note" ? "ℹ︎ " : l.kind === "ignored" ? "· " : "🎤 "}{l.text}</div>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );

  let body: React.ReactNode;
  if (s && orderScreen === "customer") {
    body = (
      <CustomerScreen
        key={customerStep(s)}
        session={s}
        step={customerStep(s)!}
        repo={repo!}
        qr={qr}
        checkins={checkins}
        prompt={prompt?.text}
        onCheckin={takeCheckin}
        onName={(n) => processText(n)}
        onPhone={(d) => run(() => setPhone(stRef.current, d, ctx()))}
        onPick={(id) => run(() => chooseCustomer(stRef.current, id, ctx()))}
        onNew={() => run(() => newCustomer(stRef.current))}
        onChangeName={() => run(() => resetCustomer(stRef.current))}
        onBack={discardOrder}
      />
    );
  } else if (s && orderScreen === "garment") {
    body = <GarmentScreen name={s.customerName} onPick={(g) => run(() => chooseGarment(stRef.current, g))} onBack={() => run(() => resetCustomer(stRef.current))} />;
  } else if (s && orderScreen === "measure") {
    body = (
      <MeasureScreen
        session={s}
        prompt={prompt}
        onBack={() => run(() => backToGarment(stRef.current))}
        onCancel={() => setSheet("cancel")}
        debug={debugPanel}
        dock={
          <MicDock
            listening={listening}
            talking={talking}
            holding={holding}
            mode={micMode}
            enabled={!!cfg?.stt && online}
            noise={noise}
            onMic={micTap}
            onHoldStart={holdStart}
            onHoldEnd={holdEnd}
            onMode={setMode}
            onMicOff={stopMic}
            action={
              <button className="btn block" onClick={() => run(() => proceed(stRef.current, ctx()))}>
                <L ta="அடுத்து" en="Next: order details" />
              </button>
            }
          />
        }
      />
    );
  } else if (s && orderScreen === "details") {
    body = (
      <DetailsScreen
        session={s}
        prompt={prompt}
        micChip={micChip}
        onBack={() => run(() => setStage(stRef.current, "measure"))}
        onChange={(d) => run(() => setOrderDetails(stRef.current, d))}
        onNext={() => run(() => proceed(stRef.current, ctx()))}
      />
    );
  } else if (s && orderScreen === "review") {
    body = (
      <ReviewScreen
        session={s}
        prompt={prompt}
        micChip={micChip}
        onSave={() => run(() => confirmSave(stRef.current, ctx()))}
        onEditMeasure={() => run(() => setStage(stRef.current, "measure"))}
        onEditDetails={() => run(() => setStage(stRef.current, "details"))}
      />
    );
  } else if (view.k === "saved") {
    body = (
      <SavedScreen
        name={view.name}
        practice={view.practice}
        whatsapp={view.whatsapp?.text}
        waHref={view.whatsapp ? waLink(view.whatsapp.phone, view.whatsapp.text) : undefined}
        onHome={() => setView({ k: "home" })}
      />
    );
  } else if (view.k === "customer") {
    body = (
      <CustomerView
        repo={repo!}
        id={view.id}
        onBack={() => setView({ k: "home" })}
        onChange={() => setRefresh((x) => x + 1)}
        onSameOrder={() => fromCustomerPage(view.id, true)}
        onRemeasure={() => fromCustomerPage(view.id, false)}
      />
    );
  } else if (repo) {
    body = (
      <Home
        repo={repo}
        today={today}
        resume={resume}
        onResume={continueDraft}
        onNewOrder={() => newOrder()}
        onDelivery={(d) => setSheet(d)}
        onCustomer={(id) => setView({ k: "customer", id })}
        onPractice={() => newOrder("practice")}
        install={installEvt ? () => { installEvt.prompt(); setInstallEvt(null); } : undefined}
        online={online}
      />
    );
  }

  return (
    <main className="wrap">
      {body}
      {sheet && (
        <div className="modal" onClick={() => setSheet(null)}>
          <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            {sheet === "cancel" ? (
              <>
                <h2><L ta="இந்த ஆர்டரை நீக்கவா?" en="Discard this order?" /></h2>
                <p className="muted">Measurements taken so far will be lost.</p>
                <button className="btn primary block" style={{ background: "var(--danger)", borderColor: "var(--danger)" }} onClick={discardOrder}><L ta="ஆம், நீக்கு" en="Yes, discard" /></button>
                <button className="btn block" onClick={() => setSheet(null)}><L ta="வேண்டாம்" en="No, keep measuring" /></button>
              </>
            ) : (
              <DeliverySheet d={sheet} onMark={markDelivery} onClose={() => setSheet(null)} />
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function DeliverySheet({ d, onMark, onClose }: { d: Delivery; onMark: (d: Delivery, s: "ready" | "delivered") => void; onClose: () => void }) {
  const c = d.customer;
  const canWa = d.order.status === "ready" && c?.whatsappConsent && c.phone;
  return (
    <>
      <div className="row between">
        <h2>{c?.name ?? "?"} · {d.order.garment}</h2>
        <StatusPill s={d.order.status} />
      </div>
      <p className="muted">Balance ₹{d.order.balance}</p>
      {d.order.status === "pending" && (
        <button className="btn primary block" style={{ minHeight: 72 }} onClick={() => onMark(d, "ready")}><L ta="தயார்" en="Mark ready" /></button>
      )}
      {canWa && (
        <a className="btn go block" style={{ minHeight: 72 }} href={waLink(c!.phone!, readyMessage(d.order))} target="_blank" rel="noreferrer">
          <L ta="WhatsApp-ல் சொல்லு" en="Tell her on WhatsApp" />
        </a>
      )}
      {d.order.status !== "delivered" && (
        <button className="btn block" style={{ minHeight: 64 }} onClick={() => onMark(d, "delivered")}><L ta="கொடுத்தாச்சு" en="Mark delivered" /></button>
      )}
      <button className="btn ghost block" onClick={onClose}>Close</button>
    </>
  );
}
