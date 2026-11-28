// Accuracy test: 20 realistic lines to read aloud, and a scorer that checks which facts came out right.
// The scorer runs the recognised text through the same parser the app uses, so it measures the whole
// speech -> words -> fields path, not just the speech engine.
import { parseUtterance } from "./parse";

/** One fact the line should produce: a field/amount value, a style word, a delivery date, or a command. */
export type Fact = string; // "chest=34.5", "fit=slightly loose", "delivery", "cmd:save"

export interface ScriptLine {
  say: string;       // what to read aloud (Tanglish as a tailor would say it)
  hint: string;      // what it means, for the reader
  expect: Fact[];
}

export const SCRIPT: ScriptLine[] = [
  { say: "chest 34 arai", hint: "Chest 34½", expect: ["chest=34.5"] },
  { say: "waist 28, illa 29", hint: "Waist 28, no, 29", expect: ["waist=29"] },
  { say: "shoulder 14", hint: "Shoulder 14", expect: ["shoulder=14"] },
  { say: "length 15 kaal", hint: "Length 15¼", expect: ["length=15.25"] },
  { say: "sleeve 10 mukkal", hint: "Sleeve length 10¾", expect: ["sleeveLength=10.75"] },
  { say: "armhole 16", hint: "Armhole 16", expect: ["armhole=16"] },
  { say: "front neck 7 arai", hint: "Front neck depth 7½", expect: ["frontNeck=7.5"] },
  { say: "back neck 9", hint: "Back neck depth 9", expect: ["backNeck=9"] },
  { say: "sleeve round 11", hint: "Sleeve round 11", expect: ["sleeveRound=11"] },
  { say: "chest muppathi naalu", hint: "Chest 34, in Tamil numbers", expect: ["chest=34"] },
  { say: "iduppu irupathi ettu arai", hint: "Waist 28½, all Tamil", expect: ["waist=28.5"] },
  { say: "thol pathinaalu", hint: "Shoulder 14, all Tamil", expect: ["shoulder=14"] },
  { say: "kai neelam pathu mukkal", hint: "Sleeve length 10¾, all Tamil", expect: ["sleeveLength=10.75"] },
  { say: "chest thirty six, waist thirty", hint: "Two fields, English numbers", expect: ["chest=36", "waist=30"] },
  { say: "length fifteen and a half", hint: "Length 15½, English", expect: ["length=15.5"] },
  { say: "shoulder 13, illa 14 arai", hint: "Correction: shoulder 14½", expect: ["shoulder=14.5"] },
  { say: "boat neck, cotton, konjam loose", hint: "Style words", expect: ["neckStyle=boat", "fabric=cotton", "fit=slightly loose"] },
  { say: "delivery Friday, advance 500, total 1500", hint: "Order details", expect: ["delivery", "advance=500", "total=1500"] },
  { say: "thappu", hint: "Undo", expect: ["cmd:undo"] },
  { say: "mudinjichu", hint: "Done / save", expect: ["cmd:save"] },
];

/** The facts a transcript produces (later values for the same field win, as in the app). */
export function factsOf(text: string, today = new Date()): Fact[] {
  const ev = parseUtterance(text, today).events;
  const vals = new Map<string, string>();
  const out = new Set<Fact>();
  for (const e of ev) {
    if (e.t === "num") vals.set(e.target, String(e.value));
    else if (e.t === "text") vals.set(e.field, e.value);
    else if (e.t === "delivery") out.add("delivery");
    else if (e.t === "save" || e.t === "yes" || e.t === "undo" || e.t === "skip" || e.t === "cancel") out.add(`cmd:${e.t}`);
  }
  for (const [k, v] of vals) out.add(`${k}=${v}`);
  return [...out];
}

export interface LineResult {
  line: number;
  heard: string;
  expected: Fact[];
  got: Fact[];
  correct: number; // expected facts that came out right
}

export function scoreLine(i: number, heard: string, today = new Date()): LineResult {
  const expected = SCRIPT[i].expect;
  const got = factsOf(heard, today);
  return { line: i + 1, heard, expected, got, correct: expected.filter((f) => got.includes(f)).length };
}

export function summary(results: LineResult[]) {
  const fields = results.reduce((a, r) => a + r.expected.length, 0);
  const right = results.reduce((a, r) => a + r.correct, 0);
  const lines = results.filter((r) => r.correct === r.expected.length).length;
  return { fields, right, lines, total: results.length, pct: fields ? Math.round((right / fields) * 100) : 0 };
}

/** Plain-text report to copy out after a run. */
export function report(results: LineResult[], engine: string, condition: string): string {
  const s = summary(results);
  return [
    `Alavu accuracy test — ${engine}, ${condition}, ${new Date().toLocaleString()}`,
    `Fields right: ${s.right}/${s.fields} (${s.pct}%) · Lines fully right: ${s.lines}/${s.total}`,
    "",
    ...results.map((r) => `${r.correct === r.expected.length ? "OK " : "-- "}${r.line}. said "${SCRIPT[r.line - 1].say}" | heard "${r.heard}" | ${r.correct}/${r.expected.length}${r.correct < r.expected.length ? ` (missed ${r.expected.filter((f) => !r.got.includes(f)).join(", ")})` : ""}`),
  ].join("\n");
}
