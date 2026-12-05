// The active language packs, merged into the word tables the parser, number reader, date reader and engine use.
// Tailors mix English and Tamil in one sentence, so both packs are active together. Hindi later: add a `hi` pack.
import { NumericField } from "../types";
import { en } from "./en";
import { ta } from "./ta";
import { LanguagePack } from "./types";

export type { LanguagePack } from "./types";
export const PACKS: LanguagePack[] = [en, ta];

const all = <T>(pick: (p: LanguagePack) => T[] | undefined): T[] => PACKS.flatMap((p) => pick(p) ?? []);
const merged = <V>(pick: (p: LanguagePack) => Record<string, V[]>): Record<string, V[]> => {
  const out: Record<string, V[]> = {};
  for (const p of PACKS) for (const [k, v] of Object.entries(pick(p))) (out[k] ??= []).push(...v);
  return out;
};

/* ---------- numbers ---------- */
export const NUMBER_WORDS: Record<string, number> = Object.assign({}, ...PACKS.map((p) => p.numbers.exact));
export const TENS_PREFIXES: { re: RegExp; value: number; join?: RegExp }[] = PACKS.flatMap((p) =>
  (p.numbers.tens ?? []).map(([re, value]) => ({ re, value, join: p.numbers.tensJoin })),
);
export const HUNDRED_WORDS = new Set(all((p) => p.numbers.hundred));
export const THOUSAND_WORDS = new Set(all((p) => p.numbers.thousand));
export const POINT_WORDS = new Set(all((p) => p.numbers.point));
export const MISHEARD_NUMBERS: Record<string, string> = Object.assign({}, ...PACKS.map((p) => p.numbers.misheard ?? {}));
/** Language-neutral fractions written with digits. */
const DIGIT_FRACTIONS: [string[], number][] = [[["1/2"], 0.5], [["1/4"], 0.25], [["3/4"], 0.75]];
export const FRACTION_PHRASES: [string[], number][] = [...all((p) => p.numbers.fractions), ...DIGIT_FRACTIONS];
/** One-word fraction words ("arai", "half"): a fraction said alone. */
export const FRACTION_WORDS = new Set(all((p) => p.numbers.fractions.filter(([w]) => w.length === 1).map(([w]) => w[0])));
export const FUSED_HALF = new RegExp(`^(.+?)(${all((p) => p.numbers.fusedHalf).join("|")})$`);

/* ---------- phrases the parser matches ---------- */
export type PhraseKind =
  | { k: "field"; v: NumericField }
  | { k: "money"; v: "advance" | "total" }
  | { k: "neck"; v: string }
  | { k: "sleeveStyle"; v: string }
  | { k: "fabric"; v: string }
  | { k: "fitMod"; v: string }
  | { k: "fit"; v: string }
  | { k: "garment"; v: string }
  | { k: "correction" }
  | { k: "save" }
  | { k: "yes" }
  | { k: "cancel" }
  | { k: "skip" }
  | { k: "undo" }
  | { k: "same" }
  | { k: "delivery" }
  | { k: "note" }
  | { k: "alt" }
  | { k: "filler" };

/** Every phrase with what it means, from every active pack. */
export function phraseTable(): [string, PhraseKind][] {
  const P: [string, PhraseKind][] = [];
  const add = (phrases: string[], kind: PhraseKind) => phrases.forEach((p) => P.push([p, kind]));
  for (const [f, words] of Object.entries(merged((p) => p.fields as Record<string, string[]>))) add(words, { k: "field", v: f as NumericField });
  for (const s of all((p) => p.neckStyles)) add([`${s} neck`, `neck ${s}`], { k: "neck", v: s });
  add(all((p) => p.neckAlone), { k: "neck", v: "" });
  for (const [v, words] of Object.entries(merged((p) => p.sleeveStyles))) add(words, { k: "sleeveStyle", v });
  for (const [v, words] of Object.entries(merged((p) => p.fabrics))) add(words, { k: "fabric", v });
  for (const [v, words] of Object.entries(merged((p) => p.fitModifiers))) add(words, { k: "fitMod", v });
  for (const [v, words] of Object.entries(merged((p) => p.fits))) add(words, { k: "fit", v });
  for (const [v, words] of Object.entries(merged((p) => p.garments))) add(words, { k: "garment", v });
  add(all((p) => p.commands.correction), { k: "correction" });
  add(all((p) => p.commands.save), { k: "save" });
  add(all((p) => p.commands.yes), { k: "yes" });
  add(all((p) => p.commands.skip), { k: "skip" });
  add(all((p) => p.commands.same), { k: "same" });
  add(all((p) => p.commands.undo), { k: "undo" });
  add(all((p) => p.commands.cancel), { k: "cancel" });
  add(all((p) => p.delivery), { k: "delivery" });
  add(all((p) => p.money.advance), { k: "money", v: "advance" });
  add(all((p) => p.money.total), { k: "money", v: "total" });
  add(all((p) => p.note), { k: "note" });
  add(all((p) => p.alternative), { k: "alt" });
  add(all((p) => p.fillers), { k: "filler" });
  return P;
}

/* ---------- dates ---------- */
export const WEEKDAYS: Record<string, number> = Object.assign({}, ...PACKS.map((p) => p.dates.weekdays));
export const TODAY_WORDS = new Set(all((p) => p.dates.today));
export const TOMORROW_WORDS = new Set(all((p) => p.dates.tomorrow));
export const DAY_AFTER_WORDS = new Set(all((p) => p.dates.dayAfter));
export const DAY_AFTER_PHRASES = PACKS.map((p) => p.dates.dayAfterPhrase).filter((x): x is string[] => !!x);
export const NEXT_WORDS = new Set(all((p) => p.dates.next));
export const NEXT_STARTS_DATE = new Set(all((p) => p.dates.nextStartsDate));
export const DAYS_WORDS = new Set(all((p) => p.dates.days));
export const DATE_WORDS = new Set(all((p) => p.dates.dateWord));
export const ONE_WORDS = new Set(all((p) => p.dates.one));
export const WEEK_WORDS = new Set(all((p) => p.dates.week));
export const WEEKDAY_SUFFIX = new Set(all((p) => p.dates.weekdaySuffix));

/* ---------- Home ---------- */
export const HOME = {
  newOrder: new Set(all((p) => p.home.newOrder)),
  newCustomer: new Set(all((p) => p.home.newCustomer)),
  ready: new Set(all((p) => p.home.ready)),
  delivered: new Set(all((p) => p.home.delivered)),
  recall: new Set(all((p) => p.home.recall)),
  deliveriesPrefix: all((p) => p.home.deliveriesPrefix),
  notNames: new Set(all((p) => p.home.notNames)),
};

/* ---------- speech engine hints and other scripts ---------- */
export const KEYTERMS = all((p) => p.keyterms);

/** Words in another script (Tamil letters) -> the Latin words the packs use. Latin text passes through unchanged. */
export function toLatin(text: string): string {
  let out = text;
  for (const p of PACKS) {
    const s = p.script;
    if (!s || !s.test.test(out)) continue;
    const run = new RegExp(`${s.test.source}+`, "g");
    out = out.replace(run, (w) => s.words[w] ?? s.toLatin(w));
  }
  return out;
}
