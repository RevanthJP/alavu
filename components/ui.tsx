"use client";
import { useState } from "react";

/** Tamil label first, small English below. */
export function L({ ta, en }: { ta: string; en: string }) {
  return (
    <span className="lbl">
      <span className="ta">{ta}</span>
      <span className="en">{en}</span>
    </span>
  );
}

export function TopBar({ title, onBack, right, step }: { title: React.ReactNode; onBack?: () => void; right?: React.ReactNode; step?: number }) {
  return (
    <header className="top">
      {onBack ? (
        <button className="btn ghost back" onClick={onBack} aria-label="Back · பின்">←</button>
      ) : (
        <span />
      )}
      <div style={{ textAlign: "center" }}>
        <h1>{title}</h1>
        {step !== undefined && (
          <div className="steps" aria-label={`Step ${step} of 5`}>
            {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= step ? "on" : ""} />)}
          </div>
        )}
      </div>
      <div>{right}</div>
    </header>
  );
}

/** Big 10-digit phone pad. */
export function PhonePad({ onDone, bad }: { onDone: (digits: string) => void; bad?: boolean }) {
  const [d, setD] = useState("");
  const press = (k: string) => setD((x) => (k === "⌫" ? x.slice(0, -1) : x.length < 10 ? x + k : x));
  const shown = d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
  return (
    <div>
      <div className={`phonedisp ${bad && !d ? "bad" : ""}`} aria-live="polite" aria-label="Phone number">
        {shown || <span className="muted">10 digits · 10 எண்கள்</span>}
      </div>
      {bad && !d && <p style={{ color: "var(--danger)", marginTop: 6 }}>Not a mobile number. Type 10 digits starting 6–9.</p>}
      <div className="pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0"].map((k) => (
          <button key={k} type="button" onClick={() => press(k)} aria-label={k === "⌫" ? "Delete" : k}>{k}</button>
        ))}
        <button type="button" className="ok" disabled={d.length !== 10} onClick={() => { const x = d; setD(""); onDone(x); }}>
          OK
        </button>
      </div>
    </div>
  );
}

const svg = (p: React.ReactNode, size = 30) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>
);
export const Icon = {
  mic: (s = 36) => svg(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>, s),
  qr: () => svg(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" /></>),
  keypad: () => svg(<><path d="M6 4h.01M12 4h.01M18 4h.01M6 10h.01M12 10h.01M18 10h.01M6 16h.01M12 16h.01M18 16h.01M12 21h.01" strokeWidth={3.2} /></>),
  search: (s = 30) => svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>, s),
  plus: () => svg(<path d="M12 5v14M5 12h14" />, 34),
  check: () => svg(<path d="m5 12 5 5 9-11" />, 64),
  blouse: () => (
    <svg width="72" height="72" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M17 7c2 3 4.5 4.5 7 4.5S29 10 31 7l9 4 4 10-7 3-2-4v15c-3.5 2-7 3-11 3s-7.5-1-11-3V20l-2 4-7-3 4-10z" />
      <path d="M20 9.5c1 3.5 2.4 6 4 6s3-2.5 4-6" />
    </svg>
  ),
};
