const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, gnayiru: 0, nyayiru: 0, nyaayiru: 0, gnayiru_kizhamai: 0,
  monday: 1, mon: 1, thingal: 1, thingakizhamai: 1,
  tuesday: 2, tue: 2, tues: 2, sevvai: 2, chevvai: 2,
  wednesday: 3, wed: 3, budhan: 3, bhudhan: 3, puthan: 3, budhankizhamai: 3,
  thursday: 4, thu: 4, thurs: 4, viyazhan: 4, vyazhan: 4, viyalan: 4,
  friday: 5, fri: 5, velli: 5, vellikizhamai: 5,
  saturday: 6, sat: 6, sani: 6, sanikizhamai: 6,
};

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() + n);
  return r;
}

export function isWeekdayWord(tok: string): boolean {
  return tok in WEEKDAYS;
}

const TODAY = new Set(["today", "innaiku", "inniki", "innaikku", "indru", "inaiku"]);
const TOMORROW = new Set(["tomorrow", "naalaikku", "nalaiku", "naalaiku", "naalai", "nalaikku"]);
const DAY_AFTER = new Set(["naalanniki", "naalannaikku", "nalanniki", "maruNaal"]);

export function isDateStartWord(tok: string): boolean {
  return TODAY.has(tok) || TOMORROW.has(tok) || DAY_AFTER.has(tok) || tok in WEEKDAYS || tok === "next";
}

/**
 * Resolve a spoken date starting at tokens[i]. Weekday = the next such day after today
 * (if today is Friday, "Friday" means next week). Returns ISO date.
 * `allowBareNumber` lets "delivery 25" mean the 25th.
 */
export function parseDateAt(
  tokens: string[],
  i: number,
  today: Date,
  allowBareNumber = false,
): { iso: string; len: number } | null {
  const t = tokens[i];
  if (!t) return null;
  const iso = /^(\d{4})_(\d{2})_(\d{2})$/.exec(t);
  if (iso) return { iso: `${iso[1]}-${iso[2]}-${iso[3]}`, len: 1 };
  if (TODAY.has(t)) return { iso: toISO(today), len: 1 };
  if (TOMORROW.has(t)) return { iso: toISO(addDays(today, 1)), len: 1 };
  if (DAY_AFTER.has(t)) return { iso: toISO(addDays(today, 2)), len: 1 };
  if (t === "day" && tokens[i + 1] === "after" && tokens[i + 2] === "tomorrow")
    return { iso: toISO(addDays(today, 2)), len: 3 };
  let len = 0;
  let w = t;
  if (t === "next" || t === "this" || t === "varra" || t === "adutha") {
    w = tokens[i + 1];
    len = 1;
  }
  if (w && w in WEEKDAYS) {
    const target = WEEKDAYS[w];
    let diff = (target - today.getDay() + 7) % 7;
    if (diff === 0) diff = 7;
    // consume trailing "kizhamai"
    const extra = tokens[i + len + 1] === "kizhamai" ? 1 : 0;
    return { iso: toISO(addDays(today, diff)), len: len + 1 + extra };
  }
  // "3 days", "3 naal", "one week", "oru vaaram"
  const m = /^(\d{1,2})(st|nd|rd|th)?$/.exec(t);
  if (m) {
    const n = parseInt(m[1], 10);
    const next = tokens[i + 1];
    if (next === "days" || next === "day" || next === "naal" || next === "naala" || next === "naalil")
      return { iso: toISO(addDays(today, n)), len: 2 };
    if (m[2] || next === "date" || next === "thethi" || allowBareNumber) {
      if (n >= 1 && n <= 31) {
        let d = new Date(today.getFullYear(), today.getMonth(), n);
        if (d <= today || d.getDate() !== n) d = new Date(today.getFullYear(), today.getMonth() + 1, n);
        const consumed = next === "date" || next === "thethi" ? 2 : 1;
        return { iso: toISO(d), len: consumed };
      }
    }
  }
  if ((t === "one" || t === "oru") && (tokens[i + 1] === "week" || tokens[i + 1] === "vaaram"))
    return { iso: toISO(addDays(today, 7)), len: 2 };
  return null;
}

export function speakDate(iso: string, today: Date): string {
  const d = fromISO(iso);
  const diff = Math.round((d.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  if (diff === 0) return "innaiku";
  if (diff === 1) return "naalaikku";
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  if (diff > 0 && diff < 7) return names[d.getDay()];
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function displayDate(iso: string): string {
  return fromISO(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}
