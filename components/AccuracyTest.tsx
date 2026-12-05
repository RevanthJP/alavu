"use client";
import { useEffect, useRef, useState } from "react";
import type { Repo } from "@/lib/repo";
import { EngineKey, LineRecord, llmScore, Reading, ReaderKey, rulesScore, RunV3, SCRIPT, variantSummaries } from "@/lib/accuracy";
import { L, TopBar, useT } from "./ui";

/**
 * Hidden accuracy test (gear menu): shows one of 30 Tanglish lines at a time and records what the speech engine
 * heard. Each reading is scored rules-only and rules + each chosen LLM, from the same transcript. With Sarvam the
 * same audio is also sent through Sarvam's codemix mode, so one reading compares both modes. Runs are saved per
 * speaker and can be downloaded as JSON for the report. Nothing here touches orders.
 */
export interface AccuracyHeard { text: string; sttMs?: number; codemix?: string; codemixMs?: number; audioSec?: number }

const RUNS_KEY = "accuracyRunsV3";
const ENGINE_LABEL: Record<EngineKey, string> = { "sarvam-translit": "Sarvam romanised", "sarvam-codemix": "Sarvam codemix", chrome: "Chrome" };
const READER_LABEL: Record<ReaderKey, string> = { rules: "rules only", "sarvam-llm": "rules + Sarvam LLM", claude: "rules + Claude Haiku" };

async function extract(body: { text: string; today: string; provider: string }) {
  const r = await fetch("/api/extract", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}

export default function AccuracyTest({ repo, engine, engineChoice, sarvamAvailable, chromeAvailable, llmAvailable, onEngine, mic, listening, register, onBack }: {
  repo: Repo;
  engine: string;
  engineChoice: "sarvam" | "browser";
  sarvamAvailable: boolean;
  chromeAvailable: boolean;
  llmAvailable: { sarvam: boolean; claude: boolean };
  onEngine: (e: "sarvam" | "browser") => void;
  mic: React.ReactNode;
  listening: boolean;
  /** Route recognised text here while this screen is open (null to stop). */
  register: (fn: ((heard: AccuracyHeard) => void) | null) => void;
  onBack: () => void;
}) {
  const t = useT();
  const [condition, setCondition] = useState<"Quiet" | "Background noise">("Quiet");
  const [lines, setLines] = useState<LineRecord[]>([]);
  const [pending, setPending] = useState(0);
  const [typed, setTyped] = useState("");
  const [copied, setCopied] = useState(false);
  const [speaker, setSpeaker] = useState("");
  const [readers, setReaders] = useState<{ sarvam: boolean; claude: boolean }>({ sarvam: llmAvailable.sarvam, claude: false });
  const [runs, setRuns] = useState<RunV3[]>([]);
  const savedFor = useRef<LineRecord[] | null>(null);
  useEffect(() => {
    void repo.getMeta<RunV3[]>(RUNS_KEY).then((r) => setRuns(r ?? []));
  }, [repo]);
  const iRef = useRef(0);
  const i = lines.length;
  iRef.current = i;
  const done = i >= SCRIPT.length;
  const started = i > 0 && !done;
  const settingsRef = useRef({ engineChoice, readers });
  settingsRef.current = { engineChoice, readers };

  const record = (h: AccuracyHeard) => {
    const n = iRef.current;
    if (n >= SCRIPT.length) return;
    const { engineChoice: ec, readers: rd } = settingsRef.current;
    const expected = SCRIPT[n].expect;
    const engines: Partial<Record<EngineKey, Reading>> = {};
    const add = (k: EngineKey, heard: string, sttMs?: number) => (engines[k] = { heard, sttMs, audioSec: h.audioSec, readers: { rules: rulesScore(expected, heard) } });
    if (ec === "sarvam") {
      add("sarvam-translit", h.text, h.sttMs);
      if (h.codemix !== undefined) add("sarvam-codemix", h.codemix, h.codemixMs);
    } else add("chrome", h.text);
    const line: LineRecord = { line: n + 1, say: SCRIPT[n].say, expected, engines };
    setLines((ls) => (ls.length === n ? [...ls, line] : ls));
    // Rules + each chosen LLM, from the same transcript (the LLM is called only where the rules fell short).
    const jobs: [EngineKey, ReaderKey, "sarvam" | "claude"][] = [];
    for (const k of Object.keys(engines) as EngineKey[]) {
      if (rd.sarvam) jobs.push([k, "sarvam-llm", "sarvam"]);
      if (rd.claude) jobs.push([k, "claude", "claude"]);
    }
    for (const [k, reader, provider] of jobs) {
      setPending((p) => p + 1);
      void llmScore(expected, engines[k]!.heard, provider, extract)
        .then((s) =>
          setLines((ls) => ls.map((l) => (l.line === n + 1 ? { ...l, engines: { ...l.engines, [k]: { ...l.engines[k]!, readers: { ...l.engines[k]!.readers, [reader]: s } } } } : l))),
        )
        .finally(() => setPending((p) => p - 1));
    }
  };

  useEffect(() => {
    register(record);
    return () => register(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Saved once every line is in and every LLM reply has come back.
  useEffect(() => {
    if (!done || pending > 0 || savedFor.current === lines) return;
    savedFor.current = lines;
    const run: RunV3 = { version: 3, speaker: speaker.trim() || "Unnamed", condition, engineChoice, date: new Date().toISOString(), lines };
    void repo.getMeta<RunV3[]>(RUNS_KEY).then((r) => {
      const all = [...(r ?? []), run].slice(-100);
      setRuns(all);
      return repo.setMeta(RUNS_KEY, all);
    });
  }, [done, pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const variants = variantSummaries([{ lines }]);
  const reportText = () =>
    [
      `Alavu accuracy test — ${speaker.trim() || "Unnamed"}, ${engine}, ${condition}, ${new Date().toLocaleString()}`,
      ...variants.map((v) => `${ENGINE_LABEL[v.engine]}, ${READER_LABEL[v.reader]}: ${v.right}/${v.fields} fields (${v.pct}%)`),
      "",
      ...lines.map((l) => `${l.line}. said "${l.say}" | ${Object.entries(l.engines).map(([k, r]) => `${ENGINE_LABEL[k as EngineKey]} heard "${r!.heard}"`).join(" | ")}`),
    ].join("\n");
  const download = () => {
    const blob = new Blob([JSON.stringify({ app: "alavu", kind: "accuracy-runs", version: 3, runs }, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `alavu-accuracy-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const last = lines.at(-1);
  return (
    <>
      <TopBar title={<L ta="துல்லிய சோதனை" en="Accuracy test" />} onBack={onBack} />
      <label className="field">
        <span className="fl"><L ta="படிப்பவர் பெயர்" en="Speaker name" /></span>
        <input className="input" value={speaker} onChange={(e) => setSpeaker(e.target.value)} autoComplete="off" disabled={started} />
      </label>
      <h2 className="label"><L ta="பேச்சு இயந்திரம்" en="Speech engine" /></h2>
      <div className="chips" role="radiogroup" aria-label={t("பேச்சு இயந்திரம்", "Speech engine")} style={{ marginBottom: 8 }}>
        {([["sarvam", "Sarvam", "Sarvam", sarvamAvailable], ["browser", "Chrome (இலவசம்)", "Chrome (free)", chromeAvailable]] as const).map(([k, ta, en, ok]) => (
          <button key={k} role="radio" aria-checked={engineChoice === k} className={`chip ${engineChoice === k ? "on" : ""}`} style={{ minHeight: 56 }} onClick={() => onEngine(k)} disabled={!ok || started}>
            {engineChoice === k && <span className="chiptick">✓</span>}
            <L ta={ta} en={en} />
            {!ok && <span className="quiet small"><L ta="இல்லை" en="not available" /></span>}
          </button>
        ))}
      </div>
      <p className="quiet small" style={{ margin: "0 4px 12px" }}>
        <L ta="இப்போது:" en="Now using:" /> <b>{engine}</b>
        {engineChoice === "sarvam" && (
          <span className="block">
            <L
              ta="ஒவ்வொரு வரியும் இரண்டு முறையில் (romanised, codemix) அனுப்பப்படும்: 30 வரிக்கு சுமார் ₹2."
              en="Each line is sent in two Sarvam modes (romanised and codemix): about ₹2 per 30 lines."
            />
          </span>
        )}
      </p>
      <h2 className="label"><L ta="ஒப்பிட LLM" en="LLMs to compare (rules only is always scored)" /></h2>
      <div className="chips" style={{ marginBottom: 14 }}>
        {([["sarvam", "Sarvam LLM", llmAvailable.sarvam], ["claude", "Claude Haiku", llmAvailable.claude]] as const).map(([k, label, ok]) => (
          <button key={k} role="checkbox" aria-checked={readers[k]} className={`chip ${readers[k] ? "on" : ""}`} style={{ minHeight: 56 }} onClick={() => setReaders((r) => ({ ...r, [k]: !r[k] }))} disabled={!ok || started}>
            {readers[k] && <span className="chiptick">✓</span>}
            {label}
            {!ok && <span className="quiet small"><L ta="key இல்லை" en="no key" /></span>}
          </button>
        ))}
      </div>
      <div className="chips" role="radiogroup" aria-label={t("சூழல்", "Condition")} style={{ marginBottom: 14 }}>
        {(["Quiet", "Background noise"] as const).map((c) => (
          <button key={c} role="radio" aria-checked={condition === c} className={`chip ${condition === c ? "on" : ""}`} style={{ minHeight: 56 }} onClick={() => setCondition(c)} disabled={started}>
            {condition === c && <span className="chiptick">✓</span>}
            <L ta={c === "Quiet" ? "அமைதி" : "சத்தம் உள்ள இடம்"} en={c} />
          </button>
        ))}
      </div>

      {!done ? (
        <div className="summary" style={{ padding: 18 }}>
          <p className="quiet small">{i + 1} / {SCRIPT.length}</p>
          <p style={{ fontSize: "var(--t-xl)", fontWeight: 700, margin: "6px 0" }}>“{SCRIPT[i].say}”</p>
          <p className="quiet">{SCRIPT[i].hint}</p>
          <div className="row" style={{ marginTop: 14, flexWrap: "wrap" }}>
            {mic}
            <button className="textbtn" onClick={() => record({ text: "" })}><L ta="இதை விடு" en="Skip line" /></button>
          </div>
          {listening && <p className="quiet small"><L ta="வரியை படியுங்கள்; கேட்டதும் அடுத்தது வரும்." en="Read the line; the next one appears when it is heard." /></p>}
          <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { record({ text: typed.trim() }); setTyped(""); } }}>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t("அல்லது டைப் செய்யுங்கள்", "Or type what was heard")} aria-label={t("கேட்டது", "Heard")} />
            <button className="btn primary" disabled={!typed.trim()}><L ta="பதிவு" en="Record" /></button>
          </form>
        </div>
      ) : (
        <div className="summary" style={{ padding: 18 }}>
          {pending > 0 && <p className="quiet"><L ta="LLM பதில்கள் வருகின்றன…" en="Waiting for LLM replies…" /></p>}
          <ul className="group" style={{ margin: "0 0 12px" }}>
            {variants.map((v) => (
              <li key={v.key} className="plainitem">
                <b>{v.right}/{v.fields} ({v.pct}%)</b> <span>{ENGINE_LABEL[v.engine]} · {READER_LABEL[v.reader]}</span>
                {v.reader !== "rules" && <span className="quiet small block">{v.llmCalls} LLM <L ta="அழைப்புகள்" en="calls" />{v.llmMsMedian !== undefined ? ` · ${v.llmMsMedian} ms` : ""}</span>}
              </li>
            ))}
          </ul>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <button className="btn primary" onClick={() => { void navigator.clipboard?.writeText(reportText()).then(() => setCopied(true)); }}>
              <L ta={copied ? "நகலெடுத்தது" : "அறிக்கையை நகலெடு"} en={copied ? "Copied" : "Copy report"} />
            </button>
            <button className="textbtn" onClick={() => { setLines([]); setCopied(false); }}><L ta="அடுத்த படிப்பவர் / மீண்டும்" en="Next speaker / run again" /></button>
          </div>
        </div>
      )}

      {runs.length > 0 && (
        <>
          <h2 className="sechead"><L ta="சேமித்த ஓட்டங்கள்" en="Saved runs" /></h2>
          <button className="btn" style={{ margin: "0 0 10px" }} onClick={download}>
            <L ta={`எல்லா ஓட்டங்களையும் பதிவிறக்கு (${runs.length})`} en={`Download all runs (${runs.length}) as JSON`} />
          </button>
          <ul className="group">
            {[...runs].reverse().slice(0, 30).map((r) => (
              <li key={r.date} className="plainitem">
                <b>{r.speaker}</b> <span className="quiet">· {r.engineChoice === "sarvam" ? "Sarvam" : "Chrome"} · {r.condition}</span>
                {variantSummaries([r]).map((v) => (
                  <span key={v.key} className="block small">{ENGINE_LABEL[v.engine]} · {READER_LABEL[v.reader]}: {v.right}/{v.fields} ({v.pct}%)</span>
                ))}
                <span className="quiet small block">{new Date(r.date).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {last && (
        <>
          <h2 className="sechead"><L ta="முடிவுகள்" en="Results" /></h2>
          <ul className="group">
            {[...lines].reverse().map((l) => (
              <li key={l.line} className="plainitem">
                <b>{l.line}. “{l.say}”</b>
                {Object.entries(l.engines).map(([k, r]) => {
                  const best = Math.max(...Object.values(r!.readers).map((s) => s!.correct));
                  const missedByRules = r!.readers.rules!.correct < l.expected.length;
                  return (
                    <span key={k} className="small block">
                      {best === l.expected.length ? "✓" : "?"} {ENGINE_LABEL[k as EngineKey]}: “{r!.heard || "—"}”
                      {missedByRules && Object.entries(r!.readers).filter(([rk]) => rk !== "rules").map(([rk, s]) => (
                        <span key={rk} className="quiet block">{READER_LABEL[rk as ReaderKey]}: {s!.correct}/{l.expected.length}{s!.canon ? ` (${s!.canon})` : ""}</span>
                      ))}
                    </span>
                  );
                })}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
