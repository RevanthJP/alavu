"use client";
import { useEffect, useRef, useState } from "react";
import type { Repo } from "@/lib/repo";
import { LineResult, SCRIPT, report, scoreLine, summary } from "@/lib/accuracy";
import { L, TopBar, useT } from "./ui";

/**
 * Hidden accuracy test (gear menu): shows one line at a time, records what the current speech engine heard,
 * and reports how many fields came out right. Nothing here touches orders.
 */
/** One saved run: who read the lines, with which engine, in which condition. */
export interface AccuracyRun { speaker: string; engine: string; condition: string; date: string; right: number; fields: number; pct: number; report: string }

export default function AccuracyTest({ repo, engine, engineChoice, sarvamAvailable, chromeAvailable, onEngine, mic, listening, register, onBack }: {
  repo: Repo;
  engine: string;
  engineChoice: "sarvam" | "browser";
  sarvamAvailable: boolean;
  chromeAvailable: boolean;
  onEngine: (e: "sarvam" | "browser") => void;
  mic: React.ReactNode;
  listening: boolean;
  /** Route recognised text here while this screen is open (null to stop). */
  register: (fn: ((text: string) => void) | null) => void;
  onBack: () => void;
}) {
  const t = useT();
  const [condition, setCondition] = useState<"Quiet" | "Background noise">("Quiet");
  const [results, setResults] = useState<LineResult[]>([]);
  const [typed, setTyped] = useState("");
  const [copied, setCopied] = useState(false);
  const [speaker, setSpeaker] = useState("");
  const [runs, setRuns] = useState<AccuracyRun[]>([]);
  useEffect(() => {
    void repo.getMeta<AccuracyRun[]>("accuracyRunsV2").then((r) => setRuns(r ?? []));
  }, [repo]);
  const iRef = useRef(0);
  const i = results.length;
  iRef.current = i;
  const done = i >= SCRIPT.length;

  const record = (heard: string) => {
    const n = iRef.current;
    if (n >= SCRIPT.length) return;
    setResults((r) => (r.length === n ? [...r, scoreLine(n, heard)] : r));
  };

  useEffect(() => {
    register(record);
    return () => register(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (done) {
      // Saved per speaker and engine, so several people can each read the lines with each engine.
      const who = speaker.trim() || "Unnamed";
      const text = report(results, `${engine} · ${who}`, condition);
      const s = summary(results);
      const run: AccuracyRun = { speaker: who, engine, condition, date: new Date().toISOString(), right: s.right, fields: s.fields, pct: s.pct, report: text };
      void repo.getMeta<AccuracyRun[]>("accuracyRunsV2").then((r) => {
        const all = [...(r ?? []), run].slice(-200);
        setRuns(all);
        return repo.setMeta("accuracyRunsV2", all);
      });
    }
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = summary(results);
  const last = results.at(-1);
  return (
    <>
      <TopBar title={<L ta="துல்லிய சோதனை" en="Accuracy test" />} onBack={onBack} />
      <label className="field">
        <span className="fl"><L ta="படிப்பவர் பெயர்" en="Speaker name" /></span>
        <input className="input" value={speaker} onChange={(e) => setSpeaker(e.target.value)} autoComplete="off" disabled={i > 0 && !done} />
      </label>
      <h2 className="label"><L ta="பேச்சு இயந்திரம்" en="Speech engine" /></h2>
      <div className="chips" role="radiogroup" aria-label={t("பேச்சு இயந்திரம்", "Speech engine")} style={{ marginBottom: 14 }}>
        {([["sarvam", "Sarvam", "Sarvam", sarvamAvailable], ["browser", "Chrome (இலவசம்)", "Chrome (free)", chromeAvailable]] as const).map(([k, ta, en, ok]) => (
          <button key={k} role="radio" aria-checked={engineChoice === k} className={`chip ${engineChoice === k ? "on" : ""}`} style={{ minHeight: 56 }} onClick={() => onEngine(k)} disabled={!ok || (i > 0 && !done)}>
            {engineChoice === k && <span className="chiptick">✓</span>}
            <L ta={ta} en={en} />
            {!ok && <span className="quiet small"><L ta="இல்லை" en="not available" /></span>}
          </button>
        ))}
      </div>
      <p className="quiet small" style={{ margin: "0 4px 12px" }}>
        <L ta="இப்போது:" en="Now using:" /> <b>{engine}</b>
      </p>
      <div className="chips" role="radiogroup" aria-label={t("சூழல்", "Condition")} style={{ marginBottom: 14 }}>
        {(["Quiet", "Background noise"] as const).map((c) => (
          <button key={c} role="radio" aria-checked={condition === c} className={`chip ${condition === c ? "on" : ""}`} style={{ minHeight: 56 }} onClick={() => setCondition(c)} disabled={i > 0 && !done}>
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
            <button className="textbtn" onClick={() => record("")}><L ta="இதை விடு" en="Skip line" /></button>
          </div>
          {listening && <p className="quiet small"><L ta="வரியை படியுங்கள்; கேட்டதும் அடுத்தது வரும்." en="Read the line; the next one appears when it is heard." /></p>}
          <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { record(typed.trim()); setTyped(""); } }}>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t("அல்லது டைப் செய்யுங்கள்", "Or type what was heard")} aria-label={t("கேட்டது", "Heard")} />
            <button className="btn primary" disabled={!typed.trim()}><L ta="பதிவு" en="Record" /></button>
          </form>
        </div>
      ) : (
        <div className="summary" style={{ padding: 18 }}>
          <p style={{ fontSize: "var(--t-2xl)", fontWeight: 700 }}>{s.right}/{s.fields} <span className="quiet small">({s.pct}%)</span></p>
          <p><L ta={`சரியான புலங்கள் · முழுதும் சரியான வரிகள் ${s.lines}/${s.total}`} en={`fields right · lines fully right ${s.lines}/${s.total}`} /></p>
          <div className="row" style={{ marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn primary" onClick={() => { void navigator.clipboard?.writeText(report(results, engine, condition)).then(() => setCopied(true)); }}>
              <L ta={copied ? "நகலெடுத்தது" : "அறிக்கையை நகலெடு"} en={copied ? "Copied" : "Copy report"} />
            </button>
            <button className="textbtn" onClick={() => { setResults([]); setCopied(false); }}><L ta="மீண்டும்" en="Run again" /></button>
          </div>
        </div>
      )}

      {runs.length > 0 && (
        <>
          <h2 className="sechead"><L ta="சேமித்த ஓட்டங்கள் (படிப்பவர் · இயந்திரம்)" en="Saved runs (speaker · engine)" /></h2>
          <ul className="group">
            {[...runs].reverse().slice(0, 30).map((r) => (
              <li key={r.date} className="plainitem">
                <b>{r.speaker} · {r.engine}</b> <span className="quiet">· {r.condition}</span>
                <span className="block">{r.right}/{r.fields} ({r.pct}%) <span className="quiet small">{new Date(r.date).toLocaleString()}</span></span>
              </li>
            ))}
          </ul>
        </>
      )}

      {last && (
        <>
          <h2 className="sechead"><L ta="முடிவுகள்" en="Results" /></h2>
          <ul className="group">
            {[...results].reverse().map((r) => (
              <li key={r.line} className="plainitem">
                <b>{r.correct === r.expected.length ? "✓" : "?"} {r.line}. {r.correct}/{r.expected.length}</b>
                <span className="quiet small block"><L ta="கேட்டது:" en="Heard:" /> “{r.heard || "—"}”</span>
                {r.correct < r.expected.length && <span className="small block" style={{ color: "var(--check)" }}><L ta="தவறியது:" en="Missed:" /> {r.expected.filter((f) => !r.got.includes(f)).join(", ")}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
