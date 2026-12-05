"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { idbStore } from "@/lib/idb";
import { makeRepo, Repo } from "@/lib/repo";
import {
  addFitNote, backToGarment, chooseCustomer, chooseGarment, confirmSave, Ctx, customerStep, Effect, EngineState, focusField, handle,
  proceed, proposalToText, resetCustomer, Result, setFieldValue, setNewCustomer, setOrderDetails, setStage, startForCustomer, startSession, undo,
} from "@/lib/engine";
import { ChunkRecorder } from "@/lib/recorder";
import { BrowserRecognizer, webSpeechSupported } from "@/lib/webspeech";
import { onServerVoiceDown, speak, stopSpeaking } from "@/lib/speak";
import { SpeechMode, speechModeFor } from "@/lib/fallback";
import { beep, earcon } from "@/lib/beep";
import { earconFor, focusTarget, heardLine } from "@/lib/feedback";
import { toISO } from "@/lib/dates";
import { readyMessage, waLink } from "@/lib/whatsapp";
import { Customer, FieldKey, NUMERIC_FIELDS, NumericField, Order, Session } from "@/lib/types";
import { ProposalSchema } from "@/lib/validate";
import { checkProposal, mergeWithRules, ruleUnderstanding } from "@/lib/understand";
import CustomerView from "./CustomerView";
import AccuracyTest, { AccuracyHeard } from "./AccuracyTest";
import {
  CustomerScreen, Delivery, DetailsScreen, FieldSheet, FitNoteSheet, GarmentScreen, GearSheet, Home, homeHint, HomeMic, HomeStats, MeasureScreen, MicDock, PickCustomer,
  CustomersScreen, MicToggle, OrderSheet, Prompt, ReviewScreen, SavedScreen, Tour,
} from "./screens";
import { ChromeContext, Icon, L, LabelLang, LangContext, Sheet, startLang, Status, useOnline } from "./ui";

/** Extra quiet time after a reply ends before the mic listens again (speaker tail, room echo). */
const ECHO_TAIL_MS = 500;
/** Spoken once, ever, the first time the mic is used. */
const MIC_TIP = "Phone-ah pakkathula vechukonga.";
/** Noise floor stayed above the threshold (lib/vad.ts NOISY_DB). */
const NOISY_SAY = "Romba sathama irukku, phone pakkathula pesunga.";
/** Shown under the Home mic. */

type Config = { stt: boolean; tts: boolean; llm: boolean; llmProvider?: string | null; llmProviders?: { sarvam: boolean; claude: boolean } };
/** Sarvam (key set), Chrome's built-in speech (no key), or none (type instead). */
/** What the app needs from either listener. */
type Listener = { paused: boolean; mode: "auto" | "hold"; held: boolean; stop(): void };
type View =
  | { k: "home" }
  | { k: "customers" }
  | { k: "accuracy" }
  | { k: "customer"; id: string }
  | { k: "saved"; name?: string; whatsapp?: { phone: string; text: string }; practice?: boolean };
type SheetState =
  | { k: "order"; d: Delivery }
  | { k: "fit"; customerId: string; orderId?: string; about: string }
  | { k: "field"; f: FieldKey }
  | { k: "discard" }
  | { k: "gear" }
  | { k: "pick"; ids: string[] }
  | null;

/** A short buzz when a value is captured (phones that support it). */
function buzz() {
  try {
    navigator.vibrate?.(25);
  } catch {
    /* not supported */
  }
}

export default function App() {
  // Created after mount: the server render and the first client render must match (no IndexedDB on the server).
  const [repo, setRepo] = useState<Repo | null>(null);
  useEffect(() => setRepo(makeRepo(idbStore())), []);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [lang, setLang] = useState<LabelLang>("ta");
  const langRef = useRef<LabelLang>("ta");
  langRef.current = lang;
  const [ready, setReady] = useState(false);
  const [tour, setTour] = useState(false);
  const [st, setSt] = useState<EngineState>({ session: null });
  const stRef = useRef(st);
  stRef.current = st;
  const [view, setView] = useState<View>({ k: "home" });
  const [prompt, setPrompt] = useState<Prompt>();
  const [sheet, setSheetState] = useState<SheetState>(null);
  const sheetRef = useRef<SheetState>(null);
  const setSheet = (x: SheetState) => {
    sheetRef.current = x;
    setSheetState(x);
  };
  const [resume, setResume] = useState<Session | null>(null);
  const [today, setToday] = useState<Delivery[]>([]);
  const [stats, setStats] = useState<HomeStats>({ today: 0, pending: 0, ready: 0 });
  const [saved, setSaved] = useState(false);
  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(false);
  const [noise, setNoise] = useState<{ levelDb: number; floorDb: number } | null>(null);
  const [micMode, setMicMode] = useState<"auto" | "hold">("auto");
  const [holding, setHolding] = useState(false);
  const lastMeter = useRef(0);
  const [debug, setDebug] = useState(false);
  const [typed, setTyped] = useState("");
  const online = useOnline();
  const [installEvt, setInstallEvt] = useState<(Event & { prompt: () => void }) | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [dictating, setDictating] = useState(false);
  const [heard, setHeard] = useState<string>();
  /** Measure: the big "last heard" line and the field to bring into view (n changes on every update). */
  const [lastHeard, setLastHeard] = useState<string>();
  const [spotField, setSpotField] = useState<{ f: FieldKey; n: number }>();
  const [theme, setThemeState] = useState<"light" | "dark">("light");
  const dictRef = useRef<Listener | null>(null);
  const recRef = useRef<Listener | null>(null);
  /** When the accuracy test is open, recognised text goes to it instead of the order. */
  const sinkRef = useRef<((heard: AccuracyHeard) => void) | null>(null);
  const [browserSpeech, setBrowserSpeech] = useState(false);
  /** Sarvam said 402 (credits) or 429 (rate limit): Chrome speech and the browser voice for the rest of the visit. */
  const [sarvamDown, setSarvamDown] = useState(false);
  useEffect(() => {
    onServerVoiceDown(() => setSarvamDown(true));
    return () => onServerVoiceDown(null);
  }, []);
  useEffect(() => setBrowserSpeech(webSpeechSupported()), []);
  // No speech at all: the typed box is open by default so the whole flow can be tried by typing.
  useEffect(() => {
    if (cfg && !cfg.stt && !webSpeechSupported()) setDebug(true);
  }, [cfg]);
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
      // Screen language: the one picked with the toggle, else the browser's language (Tamil or English).
      setLang(startLang(await repo.getMeta<string>("labelLang"), navigator.language));
      if (!(await repo.getMeta("tourDone"))) setTour(true); // first open goes straight to the tour
      const draft = await repo.getDraft();
      if (draft && draft.mode === "live") setResume(draft);
      setReady(true);
    })();
    fetch("/api/config").then((r) => r.json()).then(setCfg).catch(() => setCfg({ stt: false, tts: false, llm: false }));
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js");
    const onBip = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as Event & { prompt: () => void });
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, [repo]);

  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "ta";
  }, [lang]);

  useEffect(() => {
    if (!repo) return;
    (async () => {
      const orders = await repo.ordersDueOn(toISO(new Date()));
      setToday(await Promise.all(orders.map(async (o) => ({ order: o, customer: await repo.getCustomer(o.customerId) }))));
      const all = await repo.orders();
      setStats({ today: orders.length, pending: all.filter((o) => o.status === "pending").length, ready: all.filter((o) => o.status === "ready").length, total: all.length });
    })();
  }, [repo, refresh, st.session]);

  /* ---------- speech ---------- */
  const say = useCallback(
    async (text?: string) => {
      if (!text) return;
      const id = ++sayGen.current;
      // Don't transcribe our own voice: the mic ignores everything until the last reply has finished, plus a short tail.
      speakingNow.current = true;
      if (recRef.current) recRef.current.paused = true;
      await speak(text, !!cfg?.tts && !sarvamDown);
      if (id !== sayGen.current) return; // a newer reply is playing; it will un-pause
      await new Promise((r) => setTimeout(r, ECHO_TAIL_MS));
      if (id !== sayGen.current) return;
      speakingNow.current = false;
      if (recRef.current) recRef.current.paused = false;
    },
    [cfg, sarvamDown],
  );

  const stopMicRef = useRef<(() => void) | null>(null);
  const restartAfterFallback = useRef(false);
  const stopMic = useCallback(() => {
    micGen.current++; // drops chunks still in flight
    recRef.current?.stop();
    recRef.current = null;
    setListening(false);
    setTalking(false);
    setHolding(false);
    setNoise(null);
  }, []);
  stopMicRef.current = stopMic;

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
        } else if (e.type === "ready" || e.type === "delivered") {
          // Home mic: "Priya order ready" shows the order sheet (with the WhatsApp button when she agreed).
          const o = await repo!.getOrder(e.orderId);
          if (o && e.type === "ready") setSheet({ k: "order", d: { order: o, customer: await repo!.getCustomer(o.customerId) } });
        } else if (e.type === "today") {
          setView({ k: "home" });
          setTimeout(() => document.querySelector('[data-tour="deliveries"]')?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
        } else if (e.type === "chooseCustomer") {
          setSheet({ k: "pick", ids: e.candidateIds });
        } else if (e.type === "needOrder") {
          setPrompt({ text: homeHint(langRef.current), spoken: false });
        }
      }
      setRefresh((x) => x + 1);
    },
    [repo],
  );

  const commit = useCallback(
    async (r: Result) => {
      const before = stRef.current.session;
      const after = r.state.session;
      setSt(r.state);
      stRef.current = r.state;
      if (after?.mode === "live") {
        await repo!.saveDraft(after); // autosave after every step
        setSaved(true);
      } else if (!after) {
        await repo!.clearDraft();
        setSaved(false);
      }
      // A value was captured: short buzz, and close the field sheet if it was this field.
      if (before && after) {
        const changed = (Object.keys(after.fields) as FieldKey[]).filter((f) => JSON.stringify(after.fields[f]) !== JSON.stringify(before.fields[f]));
        if (changed.length) buzz();
        const sh = sheetRef.current;
        if (sh?.k === "field" && changed.includes(sh.f) && after.fields[sh.f]?.status === "ok") setSheet(null);
        const line = heardLine(before, after, langRef.current);
        if (line) setLastHeard(line);
        const f = focusTarget(before, after);
        if (f) setSpotField((x) => ({ f, n: (x?.n ?? 0) + 1 }));
      }
      if (!after) setLastHeard(undefined);
      setPrompt(r.say ? { text: r.say, spoken: true } : r.show ? { text: r.show, spoken: false } : undefined);
      // Eyes-free: tick when a value is captured, two notes when one needs checking, a chime on save.
      const ear = earconFor(before, after, r.effects);
      const sound = ear ? earcon(ear) : Promise.resolve();
      await applyEffects(r.effects, before);
      if (before && !after) stopMic(); // an order closed; Home commands keep the mic on
      if (r.say) await sound; // the sound first, then the spoken reply, never on top of each other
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
        // Rules first. If they did not fully understand (an unknown word, a value out of range, a field with no
        // value, a number with no field, or nothing at all), ask the LLM. It only proposes: the validator drops
        // anything out of range, and what is left goes through the same engine as speech.
        const stage = before.session?.stage;
        const measuring = !!before.session?.garmentChosen && (stage === "measure" || stage === "details") && !customerStep(before.session);
        const gaps = ruleUnderstanding(text);
        if (cfg?.llm && navigator.onLine && measuring && (!gaps.full || last?.kind === "ignored") && /[a-z஀-௿]{2}/i.test(text)) {
          try {
            const resp = await fetch("/api/extract", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ text, today: toISO(new Date()) }),
            });
            const { proposal } = await resp.json();
            const ok = ProposalSchema.safeParse(proposal);
            if (ok.success && !ok.data.unclear) {
              const checked = checkProposal(mergeWithRules(text, ok.data)).proposal; // re-validated on the device too
              const canon = proposalToText(checked);
              if (canon) {
                const lowConf = checked.fields.some((f) => !f.confident);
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
  const transcribe = async (blob: Blob, mode?: string): Promise<{ transcript?: string; error?: string; fallback?: boolean; ms?: number }> => {
    const fd = new FormData();
    fd.append("audio", blob, "chunk.wav");
    if (mode) fd.append("mode", mode);
    const r = await fetch("/api/stt", { method: "POST", body: fd });
    return r.json();
  };

  /** Accuracy test only: the engine the tester picked ("Sarvam" or "Chrome (free)"). */
  const [accEngine, setAccEngine] = useState<"sarvam" | "browser">("sarvam");
  const baseSpeech: SpeechMode = speechModeFor({ sarvamKey: !!cfg?.stt, sarvamDown, browserSpeech });
  const speech: SpeechMode =
    view.k === "accuracy" ? (accEngine === "sarvam" ? (cfg?.stt && !sarvamDown ? "sarvam" : "none") : browserSpeech ? "browser" : "none") : baseSpeech;

  /** Recognised text goes to the accuracy test when it is open, otherwise to the order. */
  const deliver = useCallback(
    (text: string, extra?: Omit<AccuracyHeard, "text">) => (sinkRef.current ? sinkRef.current({ text, ...extra }) : processText(text)),
    [processText],
  );

  const startMic = useCallback(async () => {
    if (speech === "none") return;
    const gen = ++micGen.current;
    let rec: Listener & { start(): Promise<void> };
    if (speech === "browser") {
      // No Sarvam key: Chrome's built-in recogniser, lang ta-IN.
      rec = new BrowserRecognizer(
        (text) => {
          if (gen === micGen.current) deliver(text);
        },
        (t) => setTalking(t),
        (err) => {
          if (gen !== micGen.current) return;
          setPrompt({ text: err === "network" ? "Chrome speech needs internet – type instead." : "Mic permission illa.", spoken: false });
          stopMicRef.current?.();
        },
      );
    } else {
      rec = new ChunkRecorder(
        async (blob) => {
          if (gen !== micGen.current) return; // mic was turned off: discard
          try {
            // Accuracy test: the same audio also goes through Sarvam's codemix mode, so one reading compares both.
            const accuracy = !!sinkRef.current;
            const timed = async <T,>(p: () => Promise<T>) => { const t0 = performance.now(); const v = await p(); return { v, ms: Math.round(performance.now() - t0) }; };
            const [main, codemix] = await Promise.all([
              timed(() => transcribe(blob)),
              accuracy ? timed(() => transcribe(blob, "codemix")).catch(() => undefined) : Promise.resolve(undefined),
            ]);
            const { transcript, error, fallback } = main.v;
            const sttMs = main.ms; // round trip from this phone, as the tailor waits for it
            if (gen !== micGen.current) return; // turned off while this was being transcribed: discard
            if (fallback) {
              // Out of Sarvam credit or rate limited: switch to Chrome speech (the effect below restarts the mic).
              restartAfterFallback.current = true;
              stopMicRef.current?.();
              setSarvamDown(true);
              setPrompt({ text: "Basic speech mode – thirumba sollunga.", spoken: false });
            } else if (error) setPrompt({ text: `Speech error: ${error}`, spoken: false });
            else deliver(transcript ?? "", accuracy ? { sttMs, codemix: codemix?.v.transcript, codemixMs: codemix?.ms, audioSec: Math.max(0, (blob.size - 44) / 32000) } : undefined /* 16 kHz 16-bit mono WAV */);
          } catch {
            if (gen === micGen.current) setPrompt({ text: "Network illa – tap a field to type.", spoken: false });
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
    }
    rec.paused = true; // until the start beep has played
    recRef.current = rec;
    try {
      await rec.start();
      if (gen !== micGen.current) return rec.stop();
      setListening(true);
      await beep(); // no speech: a short beep and the mic changes to "Listening"
      if (gen === micGen.current) rec.paused = speakingNow.current;
    } catch {
      if (recRef.current === rec) recRef.current = null;
      setPrompt({ text: "Mic permission illa.", spoken: false });
    }
  }, [speech, deliver, say]);

  // After a 402/429 the mic was turned off; turn it back on with Chrome speech (or leave the typed box).
  useEffect(() => {
    if (!restartAfterFallback.current || speech === "sarvam") return;
    restartAfterFallback.current = false;
    if (speech === "browser") void startMic();
  }, [speech, startMic]);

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

  /** Fit note by voice: one utterance, then stop. */
  async function dictate() {
    if (dictRef.current) {
      dictRef.current.stop();
      dictRef.current = null;
      return setDictating(false);
    }
    const done = (text?: string) => {
      rec.stop();
      dictRef.current = null;
      setDictating(false);
      if (text) setHeard(text);
    };
    const rec: Listener & { start(): Promise<void> } =
      speech === "browser"
        ? new BrowserRecognizer((text) => done(text), undefined, () => done())
        : new ChunkRecorder(async (blob) => {
            try {
              const { transcript, fallback } = await transcribe(blob);
              if (fallback) setSarvamDown(true);
              done(fallback ? undefined : transcript);
            } catch {
              done(); // offline: type instead
            }
          });
    dictRef.current = rec;
    setDictating(true);
    try {
      await rec.start();
      await beep();
    } catch {
      dictRef.current = null;
      setDictating(false);
    }
  }

  /* ---------- actions ---------- */
  async function newOrder(mode: "live" | "practice" = "live") {
    setView({ k: "home" });
    setResume(null);
    await run(() => startSession(ctx(), undefined, mode));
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
  async function markOrder(d: Delivery, status: "ready" | "delivered") {
    const o: Order = { ...d.order, status, synced: false };
    await repo!.saveOrder(o);
    setSheet(status === "ready" ? { k: "order", d: { ...d, order: o } } : null);
    setRefresh((x) => x + 1);
  }
  function openFitNote(customerId: string, o?: Order) {
    setHeard(undefined);
    const about = o ? `${o.garment}${o.fabric ? ` · ${o.fabric}` : ""} · ${o.deliveryDate}` : "";
    setSheet({ k: "fit", customerId, orderId: o?.id, about });
  }
  async function saveFitNote(text: string) {
    const sh = sheetRef.current;
    if (sh?.k !== "fit") return;
    await addFitNote(ctx(), sh.customerId, text, sh.orderId);
    setSheet(null);
    setRefresh((x) => x + 1);
  }
  function openField(f: FieldKey) {
    setSheet({ k: "field", f });
    if ((NUMERIC_FIELDS as readonly string[]).includes(f)) run(() => focusField(stRef.current, f as NumericField));
  }
  function closeField() {
    setSheet(null);
    run(() => focusField(stRef.current, null));
  }
  /** Measure's "Type" button: open the typed box and put the cursor in it. */
  function openTyped() {
    setDebug(true);
    setTimeout(() => {
      const el = document.getElementById("typed") as HTMLInputElement | null;
      el?.scrollIntoView({ block: "center" });
      el?.focus();
    }, 60);
  }
  /** Light is the default (readable in a bright shop); dark is optional in Settings. */
  useEffect(() => {
    setThemeState(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);
  function setTheme(x: "light" | "dark") {
    setThemeState(x);
    document.documentElement.dataset.theme = x;
    try {
      localStorage.setItem("alavu-theme", x);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
  }
  /** The top-bar switch: all screen labels change at once. */
  function pickLang(l: LabelLang) {
    setLang(l);
    void repo?.setMeta("labelLang", l);
  }
  async function endTour(practice: boolean) {
    setTour(false);
    await repo!.setMeta("tourDone", true);
    if (practice) await newOrder("practice");
  }

  /* ---------- render ---------- */
  const s = st.session;
  const orderScreen = s ? (customerStep(s) ? "customer" : !s.garmentChosen ? "garment" : s.stage ?? "measure") : null;
  const status = <Status saved={!!s && saved} online={online} />;
  const micEnabled = speech !== "none" && online;
  // Nothing until /api/config says which voice is set up: before it answers, the app cannot tell "no Sarvam key"
  // from "not loaded yet", and a note that shows then vanishes moves the mic.
  const speechNote =
    !cfg ? null : sarvamDown ? (
      <p className="speechnote">{Icon.info(16)} {speech === "none" ? <L ta="சாதாரண பேச்சு முறை — கீழே டைப் செய்யுங்கள்" en="Basic speech mode — type what you'd say below" /> : <L ta="சாதாரண பேச்சு முறை" en="Basic speech mode" />}</p>
    ) : speech === "browser" ? (
      <p className="speechnote">{Icon.info(16)} <L ta="டெமோ: சாதாரண பேச்சு (Sarvam key இல்லை)" en="Demo mode: basic speech (no Sarvam key)" /></p>
    ) : speech === "none" && cfg ? (
      <p className="speechnote warn">{Icon.info(16)} <L ta="பேச்சு key இல்லை — கீழே டைப் செய்யுங்கள்" en="Speech key not set — type what you'd say below" /></p>
    ) : null;
  // Tab bar on the top-level screens; an order in progress is a full-screen flow with its own back button.
  const tabs = !s && (view.k === "home" || view.k === "customers" || view.k === "customer");
  const mic = <MicToggle on={listening} enabled={micEnabled} onClick={() => (listening ? stopMic() : micTap())} />;
  const waFor = (d: Delivery) => (d.order.status === "ready" && d.customer?.whatsappConsent && d.customer.phone ? waLink(d.customer.phone, readyMessage(d.order)) : undefined);

  const debugPanel = (
    <div className="debug">
      <button className="textbtn small" onClick={() => setDebug((x) => !x)} aria-expanded={debug}>
        {Icon.keyboard(20)} <L ta="டைப் செய்யுங்கள்" en="Type what you'd say" /> <span aria-hidden="true">{debug ? "▾" : "▸"}</span>
      </button>
      {debug && s && (
        <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); const t = typed; setTyped(""); if (t.trim()) processText(t); }}>
            <input id="typed" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="chest 34 arai, waist 28…" autoComplete="off" aria-label={lang === "en" ? "Type what you'd say" : "சொல்வதை டைப் செய்யுங்கள்"} />
            <button className="btn primary" type="submit" disabled={!typed.trim()}><L ta="அனுப்பு" en="Send" /></button>
          </form>
          <div className="log" tabIndex={0} role="log" aria-label={lang === "en" ? "What was heard" : "கேட்டவை"}>
            {s.log.slice(-15).map((l, i) =>
              l.kind === "draft" ? (
                <table key={i} className="logdraft"><tbody>
                  {(l.rows ?? []).length === 0 ? <tr><td colSpan={2}>(draft empty)</td></tr> : l.rows!.map(([f, v]) => (
                    <tr key={f} className={v.endsWith("?") ? "check" : undefined}><td>{f}</td><td>{v}</td></tr>
                  ))}
                </tbody></table>
              ) : (
                <div key={i} className={l.kind}>{l.kind === "said" ? "said: " : l.kind === "note" ? "shown: " : l.kind === "ignored" ? "ignored: " : "heard: "}{l.text}</div>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );

  // Home: the same typed fallback as Measure (open by default when the browser has no speech at all).
  const homeTyped = (
    <div className="debug">
      <button className="textbtn small" onClick={() => setDebug((x) => !x)} aria-expanded={debug} data-tour-keep="2">
        {Icon.keyboard(20)} <L ta="டைப் செய்யுங்கள்" en="Type what you'd say" /> <span aria-hidden="true">{debug ? "▾" : "▸"}</span>
      </button>
      {debug && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); const t = typed; setTyped(""); if (t.trim()) processText(t); }}>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Priya, new blouse" autoComplete="off" aria-label={lang === "en" ? "Type what you'd say" : "சொல்வதை டைப் செய்யுங்கள்"} />
          <button className="btn primary" type="submit" disabled={!typed.trim()}><L ta="அனுப்பு" en="Send" /></button>
        </form>
      )}
    </div>
  );

  let body: React.ReactNode = null;
  if (!ready || !repo) body = null;
  else if (s && orderScreen === "customer") {
    body = (
      <CustomerScreen
        key={s.id}
        session={s}
        repo={repo}
        prompt={prompt}
        status={status}
        onPick={(id) => run(() => chooseCustomer(stRef.current, id, ctx()))}
        onNext={(c) => run(() => setNewCustomer(stRef.current, c, ctx()))}
        onBack={discardOrder}
      />
    );
  } else if (s && orderScreen === "garment") {
    body = <GarmentScreen name={s.customerName} status={status} onPick={(g) => run(() => chooseGarment(stRef.current, g))} onBack={() => run(() => resetCustomer(stRef.current))} />;
  } else if (s && orderScreen === "measure") {
    body = (
      <MeasureScreen
        session={s}
        prompt={prompt}
        status={status}
        onBack={() => run(() => backToGarment(stRef.current))}
        onEdit={openField}
        note={speechNote}
        heard={lastHeard}
        spot={spotField}
        onDiscard={() => setSheet({ k: "discard" })}
        debug={debugPanel}
        dock={
          <MicDock
            listening={listening}
            talking={talking}
            holding={holding}
            mode={micMode}
            enabled={micEnabled}
            canHold={speech === "sarvam"}
            canUndo={!!s.undo?.length}
            noise={noise}
            onMic={micTap}
            onHoldStart={holdStart}
            onHoldEnd={holdEnd}
            onMode={setMode}
            onMicOff={stopMic}
            onUndo={() => run(() => undo(stRef.current))}
            onType={openTyped}
            onNext={() => run(() => proceed(stRef.current, ctx()))}
          />
        }
      />
    );
  } else if (s && orderScreen === "details") {
    body = (
      <DetailsScreen
        session={s}
        prompt={prompt}
        status={status}
        mic={mic}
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
        status={status}
        mic={mic}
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
  } else if (view.k === "accuracy") {
    body = (
      <AccuracyTest
        repo={repo}
        engine={speech === "sarvam" ? "Sarvam (saaras)" : speech === "browser" ? "Chrome Web Speech (ta-IN)" : "None (typed)"}
        engineChoice={accEngine}
        sarvamAvailable={!!cfg?.stt && !sarvamDown}
        chromeAvailable={browserSpeech}
        llmAvailable={{ sarvam: !!cfg?.llmProviders?.sarvam, claude: !!cfg?.llmProviders?.claude }}
        onEngine={(e) => { stopMic(); setAccEngine(e); }}
        mic={mic}
        listening={listening}
        register={(fn) => (sinkRef.current = fn)}
        onBack={() => { stopMic(); setView({ k: "home" }); }}
      />
    );
  } else if (view.k === "customers") {
    body = <CustomersScreen repo={repo} status={status} onPick={(id) => setView({ k: "customer", id })} />;
  } else if (view.k === "customer") {
    body = (
      <CustomerView
        repo={repo}
        id={view.id}
        refresh={refresh}
        status={status}
        onBack={() => setView({ k: "customers" })}
        onOrder={(o: Order, c: Customer) => setSheet({ k: "order", d: { order: o, customer: c } })}
        onFitNote={(c: Customer) => openFitNote(c.id)}
        onSameOrder={() => fromCustomerPage(view.id, true)}
        onRemeasure={() => fromCustomerPage(view.id, false)}
      />
    );
  } else {
    body = (
      <Home
        repo={repo}
        today={today}
        stats={stats}
        note={speechNote}
        resume={resume}
        status={status}
        onResume={continueDraft}
        onDelivery={(d) => setSheet({ k: "order", d })}
        onCustomer={(id) => setView({ k: "customer", id })}
        mic={
          <HomeMic
            listening={listening}
            talking={talking}
            holding={holding}
            mode={micMode}
            enabled={micEnabled}
            canHold={speech === "sarvam"}
            noise={noise}
            prompt={prompt}
            hint={homeHint(lang)}
            onMic={micTap}
            onHoldStart={holdStart}
            onHoldEnd={holdEnd}
            onMode={setMode}
            onMicOff={stopMic}
            typed={homeTyped}
          />
        }
        install={installEvt ? () => { installEvt.prompt(); setInstallEvt(null); } : undefined}
      />
    );
  }

  return (
    <LangContext.Provider value={lang}>
    <ChromeContext.Provider value={{ setLang: pickLang, onSettings: () => setSheet({ k: "gear" }) }}>
    <div className="app" data-lang={lang} lang={lang}>
      <div className="scroll" id="scroll">
        <main key={orderScreen ?? view.k} className={`wrap ${tabs ? "withtabs" : ""} ${orderScreen === "measure" ? "measure" : ""}`}>{body}</main>
      </div>
      {tabs && (
        <nav className="tabs" aria-label={lang === "en" ? "Sections" : "பகுதிகள்"}>
          <button className={view.k === "home" ? "on" : ""} aria-current={view.k === "home" ? "page" : undefined} onClick={() => setView({ k: "home" })}>
            {Icon.home(25)}<L ta="முகப்பு" en="Home" />
          </button>
          <button className="fab" onClick={() => newOrder()} data-tour="new-order">
            <span className="fabcore">{Icon.plus(30)}</span><L ta="புதிய ஆர்டர்" en="New order" />
          </button>
          <button className={view.k === "customers" || view.k === "customer" ? "on" : ""} aria-current={view.k === "customers" ? "page" : undefined} onClick={() => setView({ k: "customers" })}>
            {Icon.people(25)}<L ta="வாடிக்கையாளர்" en="Customers" />
          </button>
        </nav>
      )}
        {sheet?.k === "order" && (
          <OrderSheet
            d={sheet.d}
            waHref={waFor(sheet.d)}
            onMark={(x) => markOrder(sheet.d, x)}
            onFitNote={() => openFitNote(sheet.d.order.customerId, sheet.d.order)}
            onClose={() => setSheet(null)}
          />
        )}
        {sheet?.k === "fit" && (
          <FitNoteSheet
            about={sheet.about}
            canSpeak={micEnabled}
            dictating={dictating}
            onDictate={dictate}
            heard={heard}
            onSave={saveFitNote}
            onClose={() => { dictRef.current?.stop(); dictRef.current = null; setDictating(false); setSheet(null); }}
          />
        )}
        {sheet?.k === "field" && s && (
          <FieldSheet f={sheet.f} s={s} listening={listening} onSave={(v) => { setSheet(null); run(() => setFieldValue(stRef.current, sheet.f, v, ctx())); }} onClose={closeField} />
        )}
        {sheet?.k === "discard" && (
          <Sheet title={<L ta="இந்த ஆர்டரை நீக்கவா?" en="Discard this order?" />} onClose={() => setSheet(null)}>
            <p className="quiet"><L ta="எடுத்த அளவுகள் போய்விடும்." en="Measurements taken so far will be lost." /></p>
            <button className="btn primary block" onClick={discardOrder}><L ta="ஆம், நீக்கு" en="Yes, discard" /></button>
            <button className="textbtn center-self" onClick={() => setSheet(null)}><L ta="வேண்டாம்" en="No, keep measuring" /></button>
          </Sheet>
        )}
        {sheet?.k === "pick" && (
          <Sheet title={<L ta="எந்த வாடிக்கையாளர்?" en="Which customer?" />} onClose={() => setSheet(null)}>
            <PickCustomer repo={repo!} ids={sheet.ids} onPick={(id) => { setSheet(null); run(() => chooseCustomer(stRef.current, id, ctx())); }} />
          </Sheet>
        )}
        {sheet?.k === "gear" && (
          <GearSheet
            busy={!!s}
            theme={theme}
            onTheme={setTheme}
            onClose={() => setSheet(null)}
            onPractice={() => { setSheet(null); stopMic(); newOrder("practice"); }}
            onTour={() => { setSheet(null); if (!s) { setView({ k: "home" }); setTour(true); } }}
            onAccuracy={() => { setSheet(null); stopMic(); setAccEngine(cfg?.stt && !sarvamDown ? "sarvam" : "browser"); setView({ k: "accuracy" }); }}
            note={speechNote}
          />
        )}
        {tour && view.k === "home" && !s && ready && <Tour onDone={() => endTour(true)} onSkip={() => endTour(false)} />}
    </div>
    </ChromeContext.Provider>
    </LangContext.Provider>
  );
}
