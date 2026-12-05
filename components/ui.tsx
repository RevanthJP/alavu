"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";

/* ---------------- screen-label language ---------------- */

/** Screen labels only; speech recognition is unaffected. Two states, switched from the top bar. Default: Tamil. */
export type LabelLang = "ta" | "en";
export const LangContext = createContext<LabelLang>("ta");

/** Starting language: a language picked with the toggle always wins; otherwise Tamil when the browser's language is
 *  Tamil (navigator.language "ta", "ta-IN", ...), English for everything else. */
export function startLang(saved: unknown, browserLang: string | undefined): LabelLang {
  if (saved === "ta" || saved === "en") return saved;
  return (browserLang ?? "").toLowerCase().startsWith("ta") ? "ta" : "en";
}

/** A label in the current screen language. */
export function L({ ta, en }: { ta: string; en: string }) {
  const lang = useContext(LangContext);
  return <span className="lbl">{lang === "en" ? en : ta}</span>;
}

/** Same choice for plain strings (placeholders, aria labels, inline text). */
export function useT() {
  const lang = useContext(LangContext);
  return (ta: string, en: string, _short?: boolean) => (lang === "en" ? en : ta);
}

/** What every top bar needs from the app: the language switch and the settings gear. */
export const ChromeContext = createContext<{ setLang: (l: LabelLang) => void; onSettings: () => void }>({
  setLang: () => {},
  onSettings: () => {},
});

/** "தமிழ் | English" pill switch. The current language is shown by fill AND bold text, never colour alone. */
export function LangToggle() {
  const lang = useContext(LangContext);
  const { setLang } = useContext(ChromeContext);
  return (
    <div className="langswitch" role="group" aria-label="Screen language / திரை மொழி" data-tour-keep>
      <button type="button" lang="ta" aria-pressed={lang === "ta"} className={lang === "ta" ? "on" : ""} onClick={() => setLang("ta")}>தமிழ்</button>
      <button type="button" lang="en" aria-pressed={lang === "en"} className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>English</button>
    </div>
  );
}

/* ---------------- icons (one stroke family, 2px, always beside a text label) ---------------- */

const svg = (p: React.ReactNode, size = 24, sw = 2) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{p}</svg>
);
export const Icon = {
  back: (s = 26) => svg(<path d="M15 5l-7 7 7 7" />, s, 2.4),
  plus: (s = 28) => svg(<path d="M12 5v14M5 12h14" />, s, 2.4),
  mic: (s = 34) => svg(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>, s),
  listening: (s = 34) => svg(<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />, s, 2.4),
  hand: (s = 34) => svg(<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v7.5a6.5 6.5 0 0 1-6.5 6.5h-.6a6 6 0 0 1-4.6-2.2L4 15.5a1.6 1.6 0 0 1 2.4-2.1L8 15" />, s),
  speaker: (s = 22) => svg(<><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></>, s),
  info: (s = 22) => svg(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>, s),
  tick: (s = 22) => svg(<path d="m5 12.5 4.5 4.5L19 7.5" />, s, 2.6),
  question: (s = 22) => svg(<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.4M12 17h.01" /></>, s, 2.2),
  search: (s = 22) => svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>, s),
  gear: (s = 24) => svg(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>, s, 1.8),
  cloudOff: (s = 20) => svg(<><path d="M3 3l18 18M9.5 5.4A6 6 0 0 1 17.7 9H18a4 4 0 0 1 2.7 7M16 18H7a5 5 0 0 1-2.4-9.4" /></>, s),
  undo: (s = 22) => svg(<><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>, s),
  note: (s = 22) => svg(<><path d="M5 4h10l4 4v12H5z" /><path d="M9 12h6M9 16h4" /></>, s),
  whatsapp: (s = 22) => svg(<><path d="M4 20l1.3-4A8 8 0 1 1 8 18.8z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 1a4 4 0 0 1-2-2l1-1-1-2z" /></>, s, 1.8),
  blouse: (s = 72) => (
    <svg width={s} height={s} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d="M17 7c2 3 4.5 4.5 7 4.5S29 10 31 7l9 4 4 10-7 3-2-4v15c-3.5 2-7 3-11 3s-7.5-1-11-3V20l-2 4-7-3 4-10z" />
      <path d="M20 9.5c1 3.5 2.4 6 4 6s3-2.5 4-6" />
    </svg>
  ),
  home: (s = 24) => svg(<><path d="M4 11 12 4l8 7" /><path d="M6 10v10h12V10" /></>, s),
  people: (s = 24) => svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.6c2.8.2 5 2.2 5 5.4" /></>, s),
  resume: (s = 24) => svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, s),
  sun: (s = 22) => svg(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>, s),
  moon: (s = 22) => svg(<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />, s),
  keyboard: (s = 22) => svg(<><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></>, s),
  forward: (s = 22) => svg(<path d="M9 5l7 7-7 7" />, s, 2.4),
  backspace: (s = 30) => svg(<><path d="M21 5H9l-6 7 6 7h12z" /><path d="m12 9 6 6M18 9l-6 6" /></>, s),
};

/* ---------------- top bar (tools row, then a large title) ---------------- */

/** The five steps of an order, shown under the title on every order screen. */
export const STEPS: [string, string][] = [["யார்", "Customer"], ["உடை", "Garment"], ["அளவு", "Measure"], ["விவரம்", "Details"], ["சரிபார்", "Review"]];

export function TopBar({ title, onBack, status, step, brand, below }: { title: React.ReactNode; onBack?: () => void; status?: React.ReactNode; step?: number; brand?: boolean; below?: React.ReactNode }) {
  const t = useT();
  const { onSettings } = useContext(ChromeContext);
  return (
    <header className={`top ${brand ? "brand" : ""} ${step !== undefined ? "flow" : ""}`}>
      <div className="toolrow">
        {onBack ? (
          <button className="iconbtn back" onClick={onBack} aria-label={t("பின்", "Back")}>
            {Icon.back()}
          </button>
        ) : (
          <span className="toolspace" />
        )}
        <div className="toolright">
          {status}
          <LangToggle />
          <button className="iconbtn gear" onClick={onSettings} aria-label={t("அமைப்பு", "Settings")} title={t("அமைப்பு", "Settings")} data-tour="settings" data-tour-keep>
            {Icon.gear(24)}
          </button>
        </div>
      </div>
      <h1 className="bigtitle">{title}</h1>
      {step !== undefined && (
        <nav aria-label={t(`படி ${step} / 5`, `Step ${step} of 5`)}>
          <ol className="stepper">
            {STEPS.map(([ta, en], i) => (
              <li key={en} className={i + 1 < step ? "done" : i + 1 === step ? "now" : ""} aria-current={i + 1 === step ? "step" : undefined}>
                <span className="sw">{t(ta, en)}</span>
                {i + 1 < step && <span className="sr-only">{t(" (முடிந்தது)", " (done)")}</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}
      {below}
    </header>
  );
}

/** "Saved" (tick + word) after each autosave; "Offline" (icon + word) without network. Never colour alone. */
export function Status({ saved, online }: { saved: boolean; online: boolean }) {
  if (!online)
    return (
      <span className="status offline" role="status">
        {Icon.cloudOff(18)} <L ta="ஆஃப்லைன்" en="Offline" />
      </span>
    );
  if (!saved) return null;
  return (
    <span className="status saved" role="status" key={String(saved)}>
      {Icon.tick(18)} <L ta="சேமித்தது" en="Saved" />
    </span>
  );
}

/* ---------------- bottom sheet ---------------- */

export function Sheet({ title, onClose, children }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, textarea, button")?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !ref.current) return;
      // Keep keyboard focus inside the sheet while it is open.
      const f = [...ref.current.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input, textarea")];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("keydown", esc);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="grabber" aria-hidden="true" />
        <h2 className="sheettitle">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/* ---------------- phone number: big display + pad ---------------- */

export function fmtPhone(d: string) {
  return d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d;
}

export function PhonePad({ value, onChange }: { value: string; onChange: (d: string) => void }) {
  const t = useT();
  const press = (k: string) => onChange(k === "del" ? value.slice(0, -1) : value.length < 10 ? value + k : value);
  return (
    <div className="pad" role="group" aria-label={t("எண் பலகை", "Number pad")}>
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => (
        <button key={k} type="button" onClick={() => press(k)}>{k}</button>
      ))}
      <span />
      <button type="button" onClick={() => press("0")}>0</button>
      <button type="button" onClick={() => press("del")} aria-label={t("அழி", "Delete")}>{Icon.backspace()}</button>
    </div>
  );
}

/* ---------------- dictation button (fit notes) ---------------- */

export function SpeakButton({ listening, onClick, disabled }: { listening: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={`textbtn ${listening ? "is-listening" : ""}`} onClick={onClick} disabled={disabled} aria-pressed={listening}>
      {listening ? Icon.listening(22) : Icon.mic(22)}
      {listening ? <L ta="கேட்கிறது…" en="Listening…" /> : <L ta="பேசு" en="Speak" />}
    </button>
  );
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const net = () => setOnline(navigator.onLine);
    net();
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    return () => {
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, []);
  return online;
}
