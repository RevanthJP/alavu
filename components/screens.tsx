"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Repo } from "@/lib/repo";
import { displayDate, toISO } from "@/lib/dates";
import { fmtInches } from "@/lib/whatsapp";
import { NOISY_DB } from "@/lib/vad";
import { BLOUSE_FIELDS, Customer, FIELD_LABELS, FieldKey, isCore, NUMERIC_FIELDS, Order, Session } from "@/lib/types";
import { fmtPhone, Icon, L, PhonePad, Sheet, SpeakButton, TopBar, useT } from "./ui";
import { fmtFraction } from "@/lib/feedback";
import { Box, placeTour, TourInput, TourPlacement } from "@/lib/tourLayout";

export const PRACTICE_SCRIPT = [
  "chest 34 arai",
  "waist 28… illa 29",
  "length 15, shoulder 14",
  "sleeve 10 mukkal, boat neck, cotton",
  "mudinjichu",
  "delivery Friday, advance 500, total 1500",
  "sari",
];

export type Prompt = { text: string; spoken: boolean } | undefined;
export type Delivery = { order: Order; customer?: Customer };

/** What Alavu said (speaker icon) or only shows (info icon). */
export function PromptLine({ prompt }: { prompt: Prompt }) {
  if (!prompt?.text) return null;
  return (
    <div className={`prompt ${prompt.spoken ? "spoken" : ""}`} aria-live="polite">
      <span className="pi">{prompt.spoken ? Icon.speaker() : Icon.info()}</span>
      <span>{prompt.text}</span>
    </div>
  );
}

/* ---------------- gear menu ---------------- */

/** The gear in the top bar: small things that don't belong on a screen. */
export function GearSheet({ busy, note, theme, onTheme, onTour, onPractice, onAccuracy, onClose }: { busy: boolean; note?: React.ReactNode; theme: "light" | "dark"; onTheme: (t: "light" | "dark") => void; onTour: () => void; onPractice: () => void; onAccuracy: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <Sheet title={<L ta="அமைப்பு" en="Settings" />} onClose={onClose}>
      <div className="langswitch wide" role="group" aria-label={t("திரை நிறம்", "Screen colours")}>
        <button type="button" aria-pressed={theme === "light"} className={theme === "light" ? "on" : ""} onClick={() => onTheme("light")}>{Icon.sun()} <L ta="வெளிச்சம்" en="Light" /></button>
        <button type="button" aria-pressed={theme === "dark"} className={theme === "dark" ? "on" : ""} onClick={() => onTheme("dark")}>{Icon.moon()} <L ta="இருட்டு" en="Dark" /></button>
      </div>
      {busy ? (
        <p className="hint-warn">{Icon.info(18)} <L ta="முதலில் இந்த ஆர்டரை முடிக்கவும் அல்லது நீக்கவும்." en="Finish or discard the current order first." /></p>
      ) : (
      <ul className="group">
        <li><button className="grow" onClick={onPractice}><span className="gicon">{Icon.mic(22)}</span><L ta="பயிற்சி" en="Practice" /><span className="chev" aria-hidden="true">›</span></button></li>
        <li><button className="grow" onClick={onTour}><span className="gicon">{Icon.info(22)}</span><L ta="சுற்றுலாவை மீண்டும் காட்டு" en="Replay tour" /><span className="chev" aria-hidden="true">›</span></button></li>
      </ul>
      )}
      {note}
      <p className="quiet small"><L ta="எல்லாம் இந்த போனில் சேமிக்கப்படும். பேச்சுக்கு மட்டும் இணையம் தேவை." en="Everything is saved on this phone. Only speech needs internet." /></p>
      {!busy && <button className="textbtn small center-self quiet" onClick={onAccuracy}><L ta="துல்லிய சோதனை" en="Accuracy test" /></button>}
    </Sheet>
  );
}

/* ---------------- guided tour (coach marks) ---------------- */

const TOUR: [string, string, string][] = [
  ["new-order", "புதிய ஆர்டர் இங்கே தொடங்கும்.", "Start every order here."],
  ["deliveries", "இன்று கொடுக்க வேண்டியவை. தொட்டு தயார் என குறிக்கலாம்.", "Today's deliveries. Tap one to mark it ready."],
  ["search", "பழைய வாடிக்கையாளரை பெயர் அல்லது நம்பரால் தேடுங்கள்.", "Find a customer by name or phone."],
  ["settings", "தமிழ் | English மாற்றம் அருகில். பயிற்சியும் சுற்றுலாவும் இங்கே.", "Switch தமிழ் | English beside it. Practice and this tour are here."],
];

/** The Home hint, in the screen language. */
export function homeHint(lang: "ta" | "en"): string {
  return lang === "en" ? "Try saying: 'Priya, new blouse'" : "சொல்லுங்க: 'Priya, new blouse'";
}

/** Coach marks. Practice is never forced: the last step offers "Try a practice order" or "Skip" (back to Home). */
/** Does this element paint as its own stacking layer (so a z-index inside it cannot rise above the tour's dim)? */
function makesLayer(e: HTMLElement): boolean {
  const s = getComputedStyle(e);
  const parent = e.parentElement ? getComputedStyle(e.parentElement).display : "";
  const backdrop = s.backdropFilter || (s as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter || "none";
  return (
    (s.zIndex !== "auto" && (s.position !== "static" || /flex|grid/.test(parent))) ||
    s.position === "fixed" || s.position === "sticky" ||
    Number(s.opacity) < 1 || s.transform !== "none" || s.filter !== "none" || backdrop !== "none" ||
    s.isolation === "isolate" || (s.clipPath && s.clipPath !== "none") || s.mixBlendMode !== "normal" ||
    /paint|strict|content/.test(s.contain || "") || /transform|opacity|filter/.test(s.willChange || "")
  );
}

/** The first background behind (or on) an element that is not transparent, made fully opaque. */
function solidBackground(e: HTMLElement | null): string {
  for (; e; e = e.parentElement) {
    const m = getComputedStyle(e).backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) continue;
    const [r, g, b, al = "1"] = m[1].split(/[ ,/]+/).filter(Boolean);
    if (Number(al) > 0) return `rgb(${r}, ${g}, ${b})`;
  }
  return "var(--bg)";
}

export function Tour({ onDone, onSkip, startAt = 0 }: { onDone: () => void; onSkip: () => void; startAt?: number }) {
  const [i, setI] = useState(startAt);
  const [at, setAt] = useState<TourPlacement | null>(null);
  const [missing, setMissing] = useState(false);
  const coach = useRef<HTMLDivElement>(null);
  const t = useT();
  // While the tour is open the page gets a screen of extra scroll room (hidden by the scrim), so any section can
  // come up under the top bar and the mic and typing can scroll out of the card's way.
  useLayoutEffect(() => {
    const scroller = document.querySelector(".app .scroll") as HTMLElement | null;
    if (!scroller) return;
    const was = scroller.style.paddingBottom;
    scroller.style.paddingBottom = `${scroller.clientHeight}px`;
    return () => {
      scroller.style.paddingBottom = was;
      scroller.scrollTop = 0;
    };
  }, []);
  useLayoutEffect(() => {
    const el = document.querySelector(`[data-tour="${TOUR[i][0]}"]`) as HTMLElement | null;
    const app = document.querySelector(".app") as HTMLElement | null;
    setMissing(!el);
    if (!el || !app) return setAt(null);
    const inBar = !!el.closest(".tabs, .dock");
    const scroller = app.querySelector(".scroll") as HTMLElement | null;
    const inPage = !!scroller?.contains(el) && !el.closest(".top");
    // Safe-area insets in px, from the same variables the layout uses.
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;inset:0 auto auto 0;padding:var(--safe-t) var(--safe-r) var(--safe-b) var(--safe-l)";
    app.appendChild(probe);

    // Lift the target itself above the dim layer. A see-through cutout also showed whatever was scrolled behind it
    // (the + rises above its bar, so page text showed round it). Every stacking layer between the target and the
    // app is lifted too, with a veil inside it that dims the rest of that layer (the other tabs, the top bar).
    const restore: [HTMLElement, string][] = [];
    const layers: HTMLElement[] = [];
    for (let p = el.parentElement; p && p !== app; p = p.parentElement) if (makesLayer(p)) layers.unshift(p);
    const veils = layers.map((layer, k) => {
      restore.push([layer, layer.style.cssText]);
      if (getComputedStyle(layer).position === "static") layer.style.position = "relative";
      layer.style.zIndex = k === 0 ? "31" : "1001";
      const v = document.createElement("div");
      v.className = "tourveil";
      v.setAttribute("aria-hidden", "true");
      // Over the layer's border too (the bar's top hairline), not only inside it.
      const ls = getComputedStyle(layer);
      v.style.inset = [ls.borderTopWidth, ls.borderRightWidth, ls.borderBottomWidth, ls.borderLeftWidth].map((w) => `-${w}`).join(" ");
      layer.appendChild(v);
      return v;
    });
    restore.push([el, el.style.cssText]);
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    el.style.zIndex = layers.length ? "1001" : "31";
    // Solid, so nothing behind the target shows through it.
    el.style.backgroundColor = solidBackground(el);
    if (parseFloat(getComputedStyle(el).borderTopLeftRadius) === 0) el.style.borderRadius = "14px";
    el.setAttribute("data-tour-lit", "");
    /** Clip the lifted target to the highlight: a long list or one partly under the top bar shows only inside it. */
    const clipTo = (spot: Box) => {
      const a = app.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const x1 = spot.left + a.left - r.left, x2 = spot.right + a.left - r.left;
      const y1 = spot.top + a.top - r.top, y2 = spot.bottom + a.top - r.top;
      el.style.clipPath = `polygon(${x1}px ${y1}px, ${x2}px ${y1}px, ${x2}px ${y2}px, ${x1}px ${y2}px)`;
    };

    /** Everything placeTour needs, as if the page were scrolled by `shift` more px (keeps in the page move up). */
    const measure = (shift = 0): TourInput => {
      // The overlay lives inside .app (a containing block on desktop too), so measure relative to it.
      const a = app.getBoundingClientRect();
      const ps = getComputedStyle(probe);
      const safe = { t: parseFloat(ps.paddingTop) || 0, r: parseFloat(ps.paddingRight) || 0, b: parseFloat(ps.paddingBottom) || 0, l: parseFloat(ps.paddingLeft) || 0 };
      // What is really visible: the app box, cut by the visual viewport (Safari's toolbar, the keyboard).
      const vv = window.visualViewport;
      const vTop = vv ? vv.offsetTop : 0;
      const vBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const vLeft = vv ? vv.offsetLeft : 0;
      const vRight = vv ? vv.offsetLeft + vv.width : window.innerWidth;
      const rel = (r: DOMRect | Box): Box => ({ top: r.top - a.top, left: r.left - a.left, right: r.right - a.left, bottom: r.bottom - a.top });
      const area: Box = rel({ top: Math.max(a.top + safe.t, vTop), left: Math.max(a.left + safe.l, vLeft), right: Math.min(a.right - safe.r, vRight), bottom: Math.min(a.bottom - safe.b, vBottom) });
      const parts = [el, ...el.querySelectorAll("*")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map(rel);
      // Page content shows between the sticky top bar and the bottom of the scroller.
      let clip: Box | undefined;
      if (scroller) {
        const c = rel(scroller.getBoundingClientRect());
        const top = scroller.querySelector(".top");
        clip = top ? { ...c, top: Math.max(c.top, rel(top.getBoundingClientRect()).bottom) } : c;
      }
      const keep = [...document.querySelectorAll<HTMLElement>("[data-tour-keep]")]
        .filter((k) => !el.contains(k))
        .map((k) => {
          const moves = !!scroller?.contains(k) && !k.closest(".top");
          const r = rel(k.getBoundingClientRect());
          const b = moves ? { ...r, top: r.top - shift, bottom: r.bottom - shift } : r;
          // Scrolled out of sight (under the top bar or below the fold): nothing to cover.
          const hidden = b.right - b.left <= 0 || b.bottom - b.top <= 0 || (moves && clip && (b.bottom <= clip.top || b.top >= clip.bottom));
          return hidden ? null : { ...b, weight: Number(k.dataset.tourKeep) || 1 };
        })
        .filter((k): k is Box & { weight: number } => !!k);
      return { parts, area, clip: inPage ? clip : undefined, keep, cardH: coach.current?.offsetHeight ?? 160, bar: inBar };
    };

    if (scroller) {
      const max = scroller.scrollHeight - scroller.clientHeight;
      if (inPage) {
        // Bring the target up under the top bar: the card then sits below it and the mic and typing stay clear.
        const topBar = scroller.querySelector(".top")?.getBoundingClientRect().bottom ?? scroller.getBoundingClientRect().top;
        scroller.scrollTop = Math.min(max, Math.max(0, scroller.scrollTop + el.getBoundingClientRect().top - topBar - 12));
      }
    }
    // Target in a fixed bar: scroll the page to the nearest position where the card covers no key control.
    // Run again whenever the card grows (fonts arriving, larger text) or Safari's bars move.
    const clearKeys = (covered: number): boolean => {
      if (!scroller || inPage || covered === 0) return false;
      const max = scroller.scrollHeight - scroller.clientHeight;
      const now = scroller.scrollTop;
      let best = { to: now, covered };
      for (let d = 8; best.covered > 0 && d <= max + 8; d += 8)
        for (const to of [now + d, now - d]) {
          if (to < 0 || to > max) continue;
          const c = placeTour(measure(to - now)).covered;
          if (c < best.covered) best = { to, covered: c };
        }
      if (best.to === now) return false;
      scroller.scrollTop = best.to;
      return true;
    };

    let raf = 0;
    const place = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        let p = placeTour(measure());
        if (clearKeys(p.covered)) p = placeTour(measure());
        clipTo(p.spot);
        setAt(p);
      });
    };
    place();
    // Safari's bars slide in and out as the page moves: follow every viewport change.
    const vv = window.visualViewport;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(el);
    ro?.observe(app);
    if (coach.current) ro?.observe(coach.current);
    // Page content that moves without any resize or scroll (a notice appearing or going above the mic).
    const main = scroller?.firstElementChild;
    if (main) ro?.observe(main);
    const mo = scroller && typeof MutationObserver !== "undefined" ? new MutationObserver(place) : null;
    mo?.observe(scroller!, { childList: true, subtree: true, characterData: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("orientationchange", place);
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    document.fonts?.ready.then(place);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("orientationchange", place);
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
      probe.remove();
      veils.forEach((v) => v.remove());
      for (const [e, css] of restore) e.style.cssText = css;
      el.removeAttribute("data-tour-lit");
    };
  }, [i]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onSkip();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onSkip]);
  const last = i === TOUR.length - 1;
  const s = at?.spot;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={t("வழிகாட்டி", "Guided tour")}>
      <div className="tourscrim" />
      {s && <div className="spot" style={{ top: s.top, left: s.left, width: s.right - s.left, height: s.bottom - s.top }} />}
      <div ref={coach} key={`c${i}`} className="coach" style={at ? { top: at.cardTop } : { top: "40%", opacity: missing ? undefined : 0 }}>
        <p className="coachline"><L ta={TOUR[i][1]} en={TOUR[i][2]} /></p>
        <div className="coachrow">
          <button className="textbtn" onClick={onSkip}><L ta="தவிர்" en="Skip" /></button>
          <span className="quiet small" aria-live="polite">{i + 1} / {TOUR.length}</span>
          <button className="btn primary" autoFocus onClick={() => (last ? onDone() : setI(i + 1))}>
            {last ? <L ta="பயிற்சி ஆர்டர் செய்து பார்" en="Try a practice order" /> : <L ta="அடுத்து" en="Next" />}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Home ---------------- */

export type HomeStats = { today: number; pending: number; ready: number; total?: number };

export function Home(props: {
  repo: Repo;
  today: Delivery[];
  stats: HomeStats;
  note?: React.ReactNode;
  mic: React.ReactNode;
  resume: Session | null;
  status: React.ReactNode;
  onResume: (yes: boolean) => void;
  onDelivery: (d: Delivery) => void;
  onCustomer: (id: string) => void;
  install?: () => void;
}) {
  const t = useT();
  const d = new Date();
  return (
    <>
      <TopBar brand title={<span className="wordmark">{t("அளவு", "Alavu")}</span>} status={props.status} />
      <p className="greet">{d.toLocaleDateString(t("ta-IN", "en-IN"), { weekday: "long", day: "numeric", month: "long" })}</p>
      {props.note}

      {props.resume && (
        <div className="resume" role="region" aria-label={t("முடியாத ஆர்டர்", "Unfinished order")}>
          <span className="resumeicon">{Icon.resume()}</span>
          <div className="resumetext">
            <b><L ta={`${props.resume.customerName ?? "வாடிக்கையாளர்"} — ஆர்டர் முடியவில்லை`} en={`${props.resume.customerName ?? "An"} order isn't finished`} /></b>
            <div className="row">
              <button className="btn primary small" onClick={() => props.onResume(true)}><L ta="தொடர்" en="Continue" /></button>
              <button className="textbtn" onClick={() => props.onResume(false)}><L ta="நீக்கு" en="Discard" /></button>
            </div>
          </div>
        </div>
      )}

      {props.mic}

      <ul className="statrow" aria-label={t("இன்றைய நிலை", "Today at a glance")}>
        <li><b>{props.stats.today}</b><span><L ta="இன்று டெலிவரி" en="Due today" /></span></li>
        <li><b>{props.stats.pending}</b><span><L ta="தைக்கணும்" en="To stitch" /></span></li>
        <li><b>{props.stats.ready}</b><span><L ta="தயார்" en="Ready" /></span></li>
      </ul>

      <section data-tour="deliveries">
        <h2 className="sechead"><L ta="இன்றைய டெலிவரி" en="Today's deliveries" /></h2>
        {props.today.length === 0 ? (
          <div className="emptycard">
            <span className="emptyicon">{props.stats.total ? Icon.tick(24) : Icon.mic(24)}</span>
            <p>
              <b>{props.stats.total ? <L ta="இன்று டெலிவரி இல்லை" en="Nothing due today" /> : <L ta="இன்னும் ஆர்டர் இல்லை" en="No orders yet" />}</b>
              <span className="say"><L ta="சொல்லுங்க: 'Priya, new blouse'" en="Say 'Priya, new blouse'" /></span>
            </p>
          </div>
        ) : (
          <ul className="group">
            {props.today.map((x) => (
              <li key={x.order.id}>
                <button className="grow" onClick={() => props.onDelivery(x)}>
                  <span className="avatar" aria-hidden="true">{(x.customer?.name ?? "?").slice(0, 1).toUpperCase()}</span>
                  <span className="lines">
                    <span className="name">{x.customer?.name ?? "?"}</span>
                    <span className="sub">{x.order.garment} · ₹{x.order.balance}</span>
                  </span>
                  <StatusPill s={x.order.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section data-tour="search">
        <h2 className="sechead"><L ta="வாடிக்கையாளர் தேடு" en="Find a customer" /></h2>
        <CustomerSearch repo={props.repo} onPick={props.onCustomer} />
      </section>

      {props.install && <div className="center" style={{ marginTop: 18 }}><button className="textbtn" onClick={props.install}><L ta="ஆப்பாக நிறுவு" en="Install app" /></button></div>}
    </>
  );
}

/** Customers tab: everyone, newest search first. */
export function CustomersScreen({ repo, status, onPick }: { repo: Repo; status: React.ReactNode; onPick: (id: string) => void }) {
  return (
    <>
      <TopBar title={<L ta="வாடிக்கையாளர்கள்" en="Customers" />} status={status} />
      <CustomerSearch repo={repo} onPick={onPick} showAll />
    </>
  );
}

/** Home's main element: a large mic for voice shortcuts ("Priya, new blouse", "Priya order ready", ...). */
export function HomeMic(props: {
  listening: boolean;
  talking: boolean;
  holding: boolean;
  mode: "auto" | "hold";
  enabled: boolean;
  canHold?: boolean;
  noise: { levelDb: number; floorDb: number } | null;
  prompt: Prompt;
  hint: string;
  onMic: () => void;
  onHoldStart: (e: React.PointerEvent) => void;
  onHoldEnd: () => void;
  onMode: (m: "auto" | "hold") => void;
  onMicOff: () => void;
  typed: React.ReactNode;
}) {
  const t = useT();
  const live = props.listening && (props.mode === "auto" || props.holding);
  const word: [string, string] = !props.enabled
    ? ["பேச்சு இல்லை", "Speech off — type below"]
    : !props.listening
      ? ["பேச தொடுங்க", "Tap to talk"]
      : props.mode === "hold"
        ? props.holding ? ["கேட்கிறது", "Listening"] : ["அழுத்திப் பேசுங்க", "Hold to talk"]
        : ["கேட்கிறது", "Listening"];
  return (
    <section className="homemic" aria-label={t("பேசி ஆர்டர் செய்ய", "Voice shortcuts")}>
      <button
        className={`bigmic ${live ? "live" : ""} ${props.listening && props.mode === "hold" && !props.holding ? "hold" : ""} ${props.talking || props.holding ? "talking" : ""}`}
        onClick={props.onMic}
        onPointerDown={props.onHoldStart}
        onPointerUp={props.onHoldEnd}
        onPointerCancel={props.onHoldEnd}
        onContextMenu={(e) => props.mode === "hold" && e.preventDefault()}
        disabled={!props.enabled}
        aria-pressed={props.listening}
        aria-label={t(word[0], word[1])}
        aria-describedby="homehint"
        data-tour-keep
      >
        {live ? Icon.listening(56) : props.listening && props.mode === "hold" ? Icon.hand(56) : Icon.mic(56)}
      </button>
      <span className="micword" aria-hidden="true"><L ta={word[0]} en={word[1]} /></span>
      <p className="homehint" id="homehint">{props.hint}</p>
      {props.listening && props.noise && <NoiseMeter {...props.noise} />}
      {props.listening && props.canHold !== false && (
        <div className="row center">
          {props.mode === "hold" ? (
            <>
              <button className="textbtn small" onClick={() => props.onMode("auto")}><L ta="தானாகக் கேள்" en="Back to auto-listen" /></button>
              <button className="textbtn small" onClick={props.onMicOff}><L ta="மைக் நிறுத்து" en="Mic off" /></button>
            </>
          ) : (
            <button className="textbtn small" onClick={() => props.onMode("hold")}><L ta="அழுத்திப் பேசு முறை" en="Use hold-to-talk" /></button>
          )}
        </div>
      )}
      <PromptLine prompt={props.prompt} />
      {props.typed}
    </section>
  );
}

/** Two customers with the same name: pick one (Home mic shortcuts). */
export function PickCustomer({ repo, ids, onPick }: { repo: Repo; ids: string[]; onPick: (id: string) => void }) {
  const [list, setList] = useState<Customer[]>([]);
  useEffect(() => {
    Promise.all(ids.map((id) => repo.getCustomer(id))).then((l) => setList(l.filter(Boolean) as Customer[]));
  }, [repo, ids]);
  return (
    <ul className="group">
      {list.map((c) => (
        <li key={c.id}>
          <button className="grow" onClick={() => onPick(c.id)}>
            <span className="avatar" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span>
            <span className="lines"><span className="name">{c.name}</span><span className="sub">{c.phone ? `…${c.phone.slice(-4)}` : ""}</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function StatusPill({ s }: { s: Order["status"] }) {
  const t: Record<Order["status"], [string, string]> = { pending: ["தைக்கணும்", "To stitch"], ready: ["தயார்", "Ready"], delivered: ["கொடுத்தாச்சு", "Delivered"] };
  return (
    <span className={`pill ${s}`}>
      {s === "ready" && Icon.tick(16)}
      <L ta={t[s][0]} en={t[s][1]} />
    </span>
  );
}

export function CustomerSearch({ repo, onPick, showAll }: { repo: Repo; onPick: (id: string) => void; showAll?: boolean }) {
  const [q, setQ] = useState("");
  const [all, setAll] = useState<Customer[]>([]);
  const t = useT();
  useEffect(() => {
    repo.customers().then(setAll);
  }, [repo]);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return showAll ? all : [];
    const digits = s.replace(/\D/g, "");
    return all.filter((c) => c.name.toLowerCase().includes(s) || (digits.length >= 3 && c.phone?.includes(digits))).slice(0, 8);
  }, [q, all]);
  return (
    <div>
      <label className="search">
        <span className="si">{Icon.search()}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("பெயர் / நம்பர்", "Name or phone", true)} aria-label={t("வாடிக்கையாளர் தேடு", "Search customers")} autoComplete="off" />
      </label>
      {(q.trim() || showAll) && (
        hits.length === 0 ? (
          <div className="emptycard" style={{ marginTop: 12 }}>
            <span className="emptyicon">{q.trim() ? Icon.search(24) : Icon.people(24)}</span>
            <p>
              <b>{q.trim() ? <L ta="யாரும் இல்லை" en="No match" /> : <L ta="இன்னும் வாடிக்கையாளர் இல்லை" en="No customers yet" />}</b>
              <span className="say">{q.trim() ? <L ta="பெயர் அல்லது கடைசி 4 எண்களை முயற்சிக்கவும்" en="Try the name or the last 4 digits" /> : <L ta="முகப்பில் சொல்லுங்க: 'Priya, new blouse'" en="On Home, say 'Priya, new blouse'" />}</span>
            </p>
          </div>
        ) : (
          <ul className="group" style={{ marginTop: 12 }}>
            {hits.map((c) => (
              <li key={c.id}>
                <button className="grow" onClick={() => onPick(c.id)}>
                  <span className="avatar" aria-hidden="true">{c.name.slice(0, 1).toUpperCase()}</span>
                  <span className="lines"><span className="name">{c.name}</span><span className="sub">{c.phone ? `…${c.phone.slice(-4)}` : ""}</span></span>
                  <span className="chev" aria-hidden="true">›</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

/* ---------------- 1. Customer ---------------- */

export function CustomerScreen(props: {
  session: Session;
  repo: Repo;
  prompt: Prompt;
  status: React.ReactNode;
  onPick: (id: string) => void;
  onNext: (c: { name: string; phone: string; consent: boolean }) => void;
  onBack: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(props.session.customerName ?? "");
  const [phone, setPhone] = useState(props.session.customerPhone ?? "");
  const [consent, setConsent] = useState(false);
  const badStart = phone.length > 0 && !/^[6-9]/.test(phone);
  const ok = name.trim().length > 0 && /^[6-9]\d{9}$/.test(phone);
  return (
    <>
      <TopBar title={<L ta="யாருக்கு?" en="Who is it for?" />} onBack={props.onBack} step={1} status={props.status} />
      <PromptLine prompt={props.prompt} />

      <section>
        <h2 className="label"><L ta="பழைய வாடிக்கையாளர்" en="Returning customer" /></h2>
        <CustomerSearch repo={props.repo} onPick={props.onPick} />
      </section>

      <section className="section">
        <h2 className="label"><L ta="புதிய வாடிக்கையாளர்" en="New customer" /></h2>
        <label className="field">
          <span className="fl"><L ta="பெயர்" en="Name" /></span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="words" />
        </label>
        <div className="field">
          <span className="fl" id="phonelbl"><L ta="கைபேசி எண்" en="Phone number" /></span>
          <output className={`phonebig ${phone ? "" : "empty"}`} aria-labelledby="phonelbl" aria-live="polite">
            {phone ? fmtPhone(phone) : t("10 எண்கள்", "10 digits")}
          </output>
          {badStart && <p className="hint-warn" role="alert">{Icon.question(18)} <L ta="6, 7, 8 அல்லது 9-ல் தொடங்கணும்" en="Mobile numbers start with 6, 7, 8 or 9" /></p>}
          <PhonePad value={phone} onChange={setPhone} />
        </div>
        <label className="checkbox">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span className="box" aria-hidden="true">{consent && Icon.tick(20)}</span>
          <span className="lbl"><span className="ta"><L ta="WhatsApp-la anuppalama?" en="Send on WhatsApp?" /></span><span className="en"><L ta="வாடிக்கையாளரிடம் கேட்டு டிக் செய்யுங்கள்" en="Ask the customer, then tick." /></span></span>
        </label>
      </section>

      <div className="dock"><div className="in">
        <button className="btn primary block" disabled={!ok} onClick={() => props.onNext({ name, phone, consent })}>
          <L ta="அடுத்து: உடை" en="Next: garment" /> {Icon.forward()}
        </button>
      </div></div>
    </>
  );
}

/* ---------------- 2. Garment ---------------- */

export function GarmentScreen({ name, status, onPick, onBack }: { name?: string; status: React.ReactNode; onPick: (g: string) => void; onBack: () => void }) {
  return (
    <>
      <TopBar title={<L ta="என்ன தைக்கணும்?" en="Which garment?" />} onBack={onBack} step={2} status={status} />
      <p className="quiet">{name}</p>
      <button className="garment" onClick={() => onPick("blouse")} aria-pressed="true">
        <span className="gi">{Icon.blouse()}</span>
        <L ta="ரவிக்கை" en="Blouse" />
      </button>
      <p className="quiet small center" style={{ marginTop: 16 }}><L ta="மற்ற உடைகள் விரைவில்" en="More garments later" /></p>
      <div className="dock"><div className="in">
        <button className="btn primary block" onClick={() => onPick("blouse")}><L ta="அடுத்து: அளவு" en="Next: measure" /> {Icon.forward()}</button>
      </div></div>
    </>
  );
}

/* ---------------- 3. Measure (voice) ---------------- */

export function MeasureScreen(props: {
  session: Session;
  prompt: Prompt;
  status: React.ReactNode;
  onBack: () => void;
  onEdit: (f: FieldKey) => void;
  onDiscard: () => void;
  note?: React.ReactNode;
  dock: React.ReactNode;
  debug: React.ReactNode;
  heard?: string;
  spot?: { f: FieldKey; n: number };
}) {
  const s = props.session;
  const t = useT();
  const asking = s.awaiting?.k === "field" ? s.awaiting.field : undefined;
  const heardCheck = !!props.heard?.endsWith("?") || !!props.heard?.includes("? ·");
  return (
    <>
      <TopBar title={<span className="lbl"><span className="ta">{s.customerName ?? "?"}</span><span className="en">{s.mode === "practice" ? <L ta="பயிற்சி" en="Practice" /> : <L ta="ரவிக்கை" en="Blouse" />}</span></span>} onBack={props.onBack} step={3} status={props.status}
        below={
          <div className={`heard ${props.heard ? "" : "empty"} ${heardCheck ? "check" : ""}`} role="status" aria-live="polite" aria-atomic="true">
            <span className="hk" aria-hidden="true">{heardCheck ? Icon.question(22) : Icon.listening(22)}<L ta="கேட்டது" en="Heard" /></span>
            <span className="sr-only">{t("கேட்டது:", "Heard:")}</span>
            <span key={props.heard} className={`hv ${(props.heard?.length ?? 0) > 18 ? "long" : ""}`}>{props.heard ?? <L ta="சொன்னது இங்கே பெரிதாகத் தெரியும்" en="What you say shows here, large" />}</span>
          </div>
        } />
      {props.note}
      <PromptLine prompt={props.prompt} />
      {!!s.fitNotes?.length && (
        <div className="fitnotes">
          <h2 className="label">{Icon.note(18)} <L ta="முன் பொருத்தக் குறிப்பு" en="Earlier fit notes" /></h2>
          <ul>{s.fitNotes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}
      {s.mode === "practice" && (
        <div className="practice">
          <h2 className="label"><L ta="இதைச் சொல்லுங்கள்" en="Say this" /></h2>
          <ol>{PRACTICE_SCRIPT.map((l) => <li key={l}>{l}</li>)}</ol>
        </div>
      )}
      <p className="legend"><span className="req" aria-hidden="true">*</span> <L ta="அவசியம்" en="Required" /> <span className="quiet">·</span> <L ta="தொட்டு மாற்றலாம்" en="Tap a field to edit" /></p>
      <ul className="fields" aria-label={t("அளவுகள்", "Measurements")}>
        {BLOUSE_FIELDS.map((f) => <FieldRow key={f} f={f} s={s} asking={asking === f} spot={props.spot?.f === f ? props.spot.n : undefined} onEdit={props.onEdit} />)}
      </ul>
      <div className="center" style={{ marginTop: 18 }}>
        <button className="textbtn" onClick={props.onDiscard}><L ta="ஆர்டரை நீக்கு" en="Discard order" /></button>
      </div>
      {props.debug}
      {props.dock}
    </>
  );
}

function FieldRow({ f, s, asking, spot, onEdit }: { f: FieldKey; s: Session; asking: boolean; spot?: number; onEdit: (f: FieldKey) => void }) {
  const t = useT();
  const ref = useRef<HTMLButtonElement>(null);
  const [lit, setLit] = useState(false);
  // The field just filled (or being asked about) scrolls into view and is highlighted for a moment.
  useEffect(() => {
    if (spot === undefined || !ref.current) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    ref.current.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    setLit(true);
    const id = setTimeout(() => setLit(false), 1700);
    return () => clearTimeout(id);
  }, [spot]);
  const e = s.fields[f];
  const skipped = !e && s.skipped?.includes(f as never);
  const last = s.previous?.[f];
  const lbl = FIELD_LABELS[f];
  const core = isCore(f);
  const check = e?.status === "check";
  const value = e ? (e.options ? e.options.map(fmtFraction).join(" / ") : fmtFraction(e.value)) : undefined;
  let sub: React.ReactNode = null;
  if (check && e?.suggest !== undefined) sub = <L ta={`${fmtFraction(e.suggest)}-ஆ? "ஆமா" சொல்லுங்க`} en={`${fmtFraction(e.suggest)}? Say "aamaa"`} />;
  if (last !== undefined && (skipped || check)) sub = <L ta={`போன முறை ${fmtFraction(last)} · "same"`} en={`Last time ${fmtFraction(last)} · say "same"`} />;
  const state = check ? "check" : e ? "done" : skipped ? "blank" : "empty";
  return (
    <li>
      <button ref={ref} className={`frow ${state} ${asking ? "asking" : ""} ${lit ? "spot" : ""}`} onClick={() => onEdit(f)}>
        {/* The visible text is the accessible name; hidden words add "required" and "tap to edit". */}
        <span className="fname">
          <span className="lblrow"><L ta={lbl.ta} en={lbl.en} />{core && <span className="req" aria-hidden="true">*</span>}</span>
          {core && !e && <span className="reqtag"><L ta="அவசியம்" en="Required" /></span>}
        </span>
        <span className="fval">
          {state === "done" && <span className="ico done">{Icon.tick()}</span>}
          {state === "check" && <span className="ico check">{Icon.question()}</span>}
          <span key={value ?? state} className={`v ${typeof e?.value === "string" ? "txt" : ""} ${value ? "fill" : ""}`}>
            {value ?? (skipped ? <L ta="காலி" en="Blank" /> : <><span aria-hidden="true">—</span><span className="sr-only">{t(" இல்லை", " empty")}</span></>)}
          </span>
          {core && e && <span className="sr-only">{t(", அவசியம்", ", required")}</span>}
        </span>
        {(check || sub) && (
          <span className="fsub">
            {check && <span className="checklbl"><L ta="சரிபாருங்க" en="Check" /></span>}
            {sub}
          </span>
        )}
        <span className="sr-only">{t(". மாற்ற தொடுங்க", ". Tap to edit")}</span>
      </button>
    </li>
  );
}

/** Tap a field: type a value, or say just this field's number while the sheet is open. */
export function FieldSheet({ f, s, listening, onSave, onClose }: { f: FieldKey; s: Session; listening: boolean; onSave: (v: string) => void; onClose: () => void }) {
  const e = s.fields[f];
  const numeric = (NUMERIC_FIELDS as readonly string[]).includes(f);
  const [v, setV] = useState(e ? String(e.value) : "");
  const lbl = FIELD_LABELS[f];
  const t = useT();
  return (
    <Sheet title={<L ta={lbl.ta} en={lbl.en} />} onClose={onClose}>
      <form onSubmit={(ev) => { ev.preventDefault(); onSave(v); }} className="stack">
        <input
          className="input xl"
          inputMode={numeric ? "decimal" : "text"}
          value={v}
          onChange={(ev) => setV(ev.target.value)}
          aria-label={t(lbl.ta, lbl.en)}
          autoComplete="off"
        />
        {numeric && listening && (
          <p className="quiet small">{Icon.listening(18)} <L ta="அல்லது இந்த அளவை மட்டும் சொல்லுங்க" en="Or just say this number now" /></p>
        )}
        <button className="btn primary block"><L ta="சேமி" en="Save" /></button>
        <div className="row between">
          {!isCore(f) && e ? (
            <button type="button" className="textbtn" onClick={() => onSave("")}><L ta="காலியாக்கு" en="Clear" /></button>
          ) : <span />}
          <button type="button" className="textbtn" onClick={onClose}><L ta="ரத்து" en="Cancel" /></button>
        </div>
      </form>
    </Sheet>
  );
}

/** Measure's dock: Undo | mic | Type in one row, and the step's main action (Next) full width below it. */
export function MicDock(props: {
  listening: boolean;
  talking: boolean;
  holding: boolean;
  mode: "auto" | "hold";
  enabled: boolean;
  canHold?: boolean;
  canUndo: boolean;
  noise: { levelDb: number; floorDb: number } | null;
  onMic: () => void;
  onHoldStart: (e: React.PointerEvent) => void;
  onHoldEnd: () => void;
  onMode: (m: "auto" | "hold") => void;
  onMicOff: () => void;
  onUndo: () => void;
  onType: () => void;
  onNext: () => void;
}) {
  const t = useT();
  const word: [string, string] = !props.enabled
    ? ["பேச்சு இல்லை", "Speech off"]
    : !props.listening
      ? ["பேச தொடுங்க", "Tap to talk"]
      : props.mode === "hold"
        ? props.holding ? ["கேட்கிறது", "Listening"] : ["அழுத்திப் பேசுங்க", "Hold to talk"]
        : ["கேட்கிறது", "Listening"];
  const live = props.listening && (props.mode === "auto" || props.holding);
  return (
    <div className="dock">
      <div className="in">
        {props.listening && props.noise && <NoiseMeter {...props.noise} />}
        <div className="dockrow">
          <button className="textbtn" onClick={props.onUndo} disabled={!props.canUndo}>{Icon.undo()} <L ta="பின்வாங்கு" en="Undo" /></button>
          <div className="micwrap">
            <button
              className={`mic ${live ? "live" : ""} ${props.listening && props.mode === "hold" && !props.holding ? "hold" : ""} ${props.talking || props.holding ? "talking" : ""}`}
              onClick={props.onMic}
              onPointerDown={props.onHoldStart}
              onPointerUp={props.onHoldEnd}
              onPointerCancel={props.onHoldEnd}
              onContextMenu={(e) => props.mode === "hold" && e.preventDefault()}
              disabled={!props.enabled}
              aria-pressed={props.listening}
              aria-label={t(word[0], word[1])}
            >
              {live ? Icon.listening() : props.listening && props.mode === "hold" ? Icon.hand() : Icon.mic()}
            </button>
            <span className="micword" aria-hidden="true"><L ta={word[0]} en={word[1]} /></span>
          </div>
          <button className="textbtn" onClick={props.onType}>{Icon.keyboard()} <L ta="டைப்" en="Type" /></button>
        </div>
        {props.listening && props.canHold !== false && (
          <div className="row center">
            {props.mode === "hold" ? (
              <>
                <button className="textbtn small" onClick={() => props.onMode("auto")}><L ta="தானாகக் கேள்" en="Back to auto-listen" /></button>
                <button className="textbtn small" onClick={props.onMicOff}><L ta="மைக் நிறுத்து" en="Mic off" /></button>
              </>
            ) : (
              <button className="textbtn small" onClick={() => props.onMode("hold")}><L ta="அழுத்திப் பேசு முறை" en="Use hold-to-talk" /></button>
            )}
          </div>
        )}
        <button className="btn primary block" onClick={props.onNext}><L ta="அடுத்து: விவரம்" en="Next: details" /> {Icon.forward()}</button>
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
    <div className="meter" aria-label={`Background noise ${Math.round(floorDb)} dB${loud ? ", too loud" : ""}`}>
      <span className="meterlabel"><L ta="சத்தம்" en="Noise" /></span>
      <div className="meterbar">
        <div className="meterfill" style={{ width: pct(levelDb) }} />
        <div className="meterfloor" style={{ left: pct(floorDb) }} />
        <div className="meterlimit" style={{ left: pct(NOISY_DB) }} />
      </div>
      <span className={loud ? "meterlabel loud" : "meterlabel"}>{loud && Icon.question(16)}{Math.round(floorDb)} dB{loud ? " · too loud" : ""}</span>
    </div>
  );
}

/** Small mic toggle (icon + word) on Order details / Review, where voice still works. */
export function MicToggle({ on, onClick, enabled }: { on: boolean; onClick: () => void; enabled: boolean }) {
  if (!enabled) return null;
  return (
    <button className={`textbtn ${on ? "is-listening" : ""}`} onClick={onClick} aria-pressed={on}>
      {on ? Icon.listening(22) : Icon.mic(22)} {on ? <L ta="கேட்கிறது" en="Listening" /> : <L ta="பேசவும் செய்யலாம்" en="Speak instead" />}
    </button>
  );
}

/* ---------------- 4. Order details ---------------- */

function nextWeekday(today: Date, wd: number): Date {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  d.setDate(d.getDate() + ((wd - d.getDay() + 7) % 7 || 7));
  return d;
}

export function DetailsScreen(props: {
  session: Session;
  prompt: Prompt;
  status: React.ReactNode;
  mic: React.ReactNode;
  onBack: () => void;
  onChange: (d: { deliveryDate?: string; total?: number; advance?: number }) => void;
  onNext: () => void;
}) {
  const o = props.session.order;
  const t = useT();
  const today = new Date();
  const chips: [string, string, string][] = [
    ["இன்று", "Today", toISO(today)],
    ["நாளை", "Tomorrow", toISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1))],
    ["வெள்ளி", "Friday", toISO(nextWeekday(today, 5))],
  ];
  const isChip = chips.some((c) => c[2] === o.deliveryDate);
  const [total, setTotal] = useState(o.total?.toString() ?? "");
  const [adv, setAdv] = useState(o.advance?.toString() ?? "");
  useEffect(() => setTotal(o.total?.toString() ?? ""), [o.total]);
  useEffect(() => setAdv(o.advance?.toString() ?? ""), [o.advance]);
  const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));
  const bal = o.total !== undefined ? o.total - (o.advance ?? 0) : undefined;
  return (
    <>
      <TopBar title={<L ta="ஆர்டர் விவரம்" en="Order details" />} onBack={props.onBack} step={4} status={props.status} />
      <PromptLine prompt={props.prompt} />
      <h2 className="label"><L ta="டெலிவரி தேதி" en="Delivery date" /></h2>
      <div className="chips" role="radiogroup" aria-label={t("டெலிவரி தேதி", "Delivery date")}>
        {chips.map(([ta, en, iso]) => (
          <button key={en} className={`chip ${o.deliveryDate === iso ? "on" : ""}`} role="radio" aria-checked={o.deliveryDate === iso} aria-label={`${t(ta, en)}, ${displayDate(iso)}`} onClick={() => props.onChange({ deliveryDate: iso })}>
            {o.deliveryDate === iso && <span className="chiptick">{Icon.tick(18)}</span>}
            <L ta={ta} en={en} />
            <span className="quiet small">{displayDate(iso)}</span>
          </button>
        ))}
        <label className={`chip ${o.deliveryDate && !isChip ? "on" : ""}`}>
          {o.deliveryDate && !isChip && <span className="chiptick">{Icon.tick(18)}</span>}
          <L ta="வேறு தேதி" en="Pick date" />
          <input type="date" aria-label={t("வேறு டெலிவரி தேதி", "Pick a delivery date")} min={toISO(today)} value={o.deliveryDate && !isChip ? o.deliveryDate : ""} onChange={(e) => e.target.value && props.onChange({ deliveryDate: e.target.value })} />
        </label>
      </div>

      <section className="section">
        <label className="field">
          <span className="fl"><L ta="மொத்தம்" en="Total" /></span>
          <span className="money"><span aria-hidden="true">₹</span>
            <input className="input" inputMode="numeric" aria-label={t("மொத்தம், ரூபாய்", "Total, rupees")} data-k="total" value={total} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setTotal(v); props.onChange({ total: num(v) }); }} />
          </span>
        </label>
        <label className="field">
          <span className="fl"><L ta="முன்பணம்" en="Advance" /></span>
          <span className="money"><span aria-hidden="true">₹</span>
            <input className="input" inputMode="numeric" aria-label={t("முன்பணம், ரூபாய்", "Advance, rupees")} data-k="advance" value={adv} onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setAdv(v); props.onChange({ advance: num(v) }); }} />
          </span>
        </label>
        <div className="balance">
          <L ta="மீதி" en="Balance" />
          <b>{bal !== undefined ? `₹${bal}` : "—"}</b>
        </div>
        {bal !== undefined && bal < 0 && <p className="hint-warn" role="alert">{Icon.question(18)} <L ta="முன்பணம் மொத்தத்தை விட அதிகம்" en="Advance is more than the total" /></p>}
      </section>
      <div className="center" style={{ marginTop: 8 }}>{props.mic}</div>
      <div className="dock"><div className="in">
        <button className="btn primary block" disabled={!o.deliveryDate || o.total === undefined || (bal ?? 0) < 0} onClick={props.onNext}>
          <L ta="அடுத்து: சரிபார்" en="Next: review" /> {Icon.forward()}
        </button>
      </div></div>
    </>
  );
}

/* ---------------- 5. Review ---------------- */

export function ReviewScreen(props: {
  session: Session;
  prompt: Prompt;
  status: React.ReactNode;
  mic: React.ReactNode;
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
      <TopBar title={<L ta="சரிபார்" en="Review" />} onBack={props.onEditDetails} step={5} status={props.status} />
      <PromptLine prompt={props.prompt} />
      <div className="summary">
        <h2 className="who">{s.customerName}<span className="quiet small">{s.customerPhone ? ` · ${fmtPhone(s.customerPhone)}` : ""}</span></h2>
        <dl>
          {rows.map((f) => (
            <div key={f} className="drow"><dt><L ta={FIELD_LABELS[f].ta} en={FIELD_LABELS[f].en} /></dt><dd>{fmtFraction(s.fields[f]!.value)}</dd></div>
          ))}
          {s.skipped?.map((f) => <div key={f} className="drow"><dt><L ta={FIELD_LABELS[f].ta} en={FIELD_LABELS[f].en} /></dt><dd className="quiet"><L ta="காலி" en="Blank" /></dd></div>)}
        </dl>
        <button className="textbtn" onClick={props.onEditMeasure}><L ta="அளவு மாற்று" en="Edit measurements" /></button>
        <dl style={{ marginTop: 18 }}>
          <div className="drow"><dt><L ta="டெலிவரி" en="Delivery" /></dt><dd>{o.deliveryDate ? displayDate(o.deliveryDate) : "—"}</dd></div>
          <div className="drow"><dt><L ta="மொத்தம்" en="Total" /></dt><dd>₹{o.total ?? "—"}</dd></div>
          <div className="drow"><dt><L ta="முன்பணம்" en="Advance" /></dt><dd>₹{adv}</dd></div>
          <div className="drow total"><dt><L ta="மீதி" en="Balance" /></dt><dd>{o.total !== undefined ? `₹${o.total - adv}` : "—"}</dd></div>
        </dl>
        <button className="textbtn" onClick={props.onEditDetails}><L ta="விவரம் மாற்று" en="Edit details" /></button>
      </div>
      <div className="center" style={{ marginTop: 8 }}>{props.mic}</div>
      <div className="dock"><div className="in">
        <button className="btn primary block" onClick={props.onSave}>{Icon.tick()} <L ta="சேமி · அல்லது “sari”" en="Save · or say “sari”" /></button>
      </div></div>
    </>
  );
}

/* ---------------- 6. After save ---------------- */

export function SavedScreen({ name, whatsapp, waHref, practice, onHome }: { name?: string; whatsapp?: string; waHref?: string; practice?: boolean; onHome: () => void }) {
  return (
    <>
      <TopBar title={<L ta="முடிந்தது" en="Done" />} onBack={onHome} />
      <div className="savedview">
        <div className="tick">{Icon.tick(56)}</div>
        <h1><L ta={practice ? "பயிற்சி முடிந்தது" : "சேமிக்கப்பட்டது"} en={practice ? "Practice done. Nothing was saved." : `Saved${name ? ` · ${name}` : ""}`} /></h1>
        {waHref && whatsapp && <pre className="wa">{whatsapp}</pre>}
        {!practice && !waHref && <p className="quiet"><L ta="WhatsApp ஒப்புதல் இல்லை, அதனால் செய்தி இல்லை." en="No WhatsApp consent, so no message." /></p>}
      </div>
      <div className="dock"><div className="in">
        {waHref ? (
          <>
            <a className="btn primary block" href={waHref} target="_blank" rel="noreferrer">{Icon.whatsapp()} <L ta="WhatsApp-ல் அனுப்பு" en="Send on WhatsApp" /></a>
            <button className="textbtn center-self" onClick={onHome}><L ta="முகப்பு" en="Home" /></button>
          </>
        ) : (
          <button className="btn primary block" onClick={onHome}>{Icon.home()} <L ta="முகப்பு" en="Home" /></button>
        )}
      </div></div>
    </>
  );
}

/* ---------------- sheets: order actions, fit note ---------------- */

export function OrderSheet({ d, waHref, onMark, onFitNote, onClose }: {
  d: Delivery;
  waHref?: string;
  onMark: (s: "ready" | "delivered") => void;
  onFitNote: () => void;
  onClose: () => void;
}) {
  const o = d.order;
  return (
    <Sheet title={<>{d.customer?.name ?? "?"} · {o.garment}</>} onClose={onClose}>
      <div className="row between">
        <StatusPill s={o.status} />
        <span className="quiet">{displayDate(o.deliveryDate)} · <L ta={`மீதி ₹${o.balance}`} en={`Balance ₹${o.balance}`} /></span>
      </div>
      {o.status === "pending" && <button className="btn primary block" onClick={() => onMark("ready")}>{Icon.tick()} <L ta="தயார் என குறி" en="Mark ready" /></button>}
      {o.status === "ready" && waHref && (
        <a className="btn primary block" href={waHref} target="_blank" rel="noreferrer">{Icon.whatsapp()} <L ta="தயார் என WhatsApp-ல் சொல்" en="Tell her on WhatsApp" /></a>
      )}
      {o.status === "ready" && !waHref && <button className="btn primary block" onClick={() => onMark("delivered")}><L ta="கொடுத்தாச்சு" en="Mark delivered" /></button>}
      <div className="sheetlinks">
        {o.status === "ready" && waHref && <button className="textbtn" onClick={() => onMark("delivered")}><L ta="கொடுத்தாச்சு" en="Mark delivered" /></button>}
        {o.status === "pending" && <button className="textbtn" onClick={() => onMark("delivered")}><L ta="கொடுத்தாச்சு" en="Mark delivered" /></button>}
        <button className="textbtn" onClick={onFitNote}>{Icon.note()} <L ta="பொருத்தக் குறிப்பு சேர்" en="Add fit note" /></button>
        <button className="textbtn" onClick={onClose}><L ta="மூடு" en="Close" /></button>
      </div>
    </Sheet>
  );
}

export function FitNoteSheet({ about, canSpeak, dictating, onDictate, heard, onSave, onClose }: {
  about: string;
  canSpeak: boolean;
  dictating: boolean;
  onDictate: () => void;
  heard?: string;
  onSave: (text: string) => void;
  onClose: () => void;
}) {
  const [v, setV] = useState("");
  const t = useT();
  useEffect(() => {
    if (heard) setV((x) => (x ? `${x} ${heard}` : heard));
  }, [heard]);
  return (
    <Sheet title={<L ta="பொருத்தக் குறிப்பு" en="Add fit note" />} onClose={onClose}>
      <p className="quiet small">{about}</p>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onSave(v); }}>
        <textarea className="input" rows={2} value={v} onChange={(e) => setV(e.target.value)} placeholder="waist arai inch loose" aria-label={t("குறிப்பு", "Note")} />
        {canSpeak && <SpeakButton listening={dictating} onClick={onDictate} />}
        <button className="btn primary block" disabled={!v.trim()}><L ta="சேமி" en="Save note" /></button>
        <button type="button" className="textbtn center-self" onClick={onClose}><L ta="ரத்து" en="Cancel" /></button>
      </form>
    </Sheet>
  );
}
