// Accuracy test: 30 Tanglish lines to read aloud, and a scorer that checks which facts came out right.
// The scorer runs the recognised text through the same rules the app uses (and, when the rules did not fully
// understand it, through the same LLM step), so it measures the whole speech -> words -> fields path.
// Each reading is scored rules-only and rules + each LLM from the same transcript, so a speaker reads once per engine.
import { proposalToText } from "./engine";
import { parseUtterance } from "./parse";
import { checkProposal, mergeWithRules, ruleUnderstanding } from "./understand";
import { ProposalSchema } from "./validate";

/** One fact the line should produce: a field/amount value, a style word, a delivery date, or a command. */
export type Fact = string; // "chest=34.5", "fit=slightly loose", "delivery", "cmd:save"

export interface ScriptLine {
  say: string;       // what to read aloud (Tanglish as a tailor would say it)
  hint: string;      // what it means, for the reader
  expect: Fact[];
}

export const SCRIPT: ScriptLine[] = [
  // English field names with "inch", Tamil and English numbers, fractions
  { say: "shoulder 14 inch", hint: "Shoulder 14", expect: ["shoulder=14"] },
  { say: "chest 34 arai inch", hint: "Chest 34½", expect: ["chest=34.5"] },
  { say: "waist irupathi ezhu", hint: "Waist 27, Tamil number", expect: ["waist=27"] },
  { say: "sleeve length 10 mukkal", hint: "Sleeve length 10¾", expect: ["sleeveLength=10.75"] },
  { say: "shoulder pathinaalu inch", hint: "Shoulder 14, Tamil number", expect: ["shoulder=14"] },
  { say: "length fifteen and a half inch", hint: "Length 15½, English", expect: ["length=15.5"] },
  { say: "armhole pathinaaru arai", hint: "Armhole 16½", expect: ["armhole=16.5"] },
  { say: "front neck seven inch, back neck ten", hint: "Front neck 7, back neck 10", expect: ["frontNeck=7", "backNeck=10"] },
  { say: "sleeve round eleven kaal", hint: "Sleeve round 11¼", expect: ["sleeveRound=11.25"] },
  { say: "chest thirty six, waist thirty, length fifteen", hint: "Three fields in one go", expect: ["chest=36", "waist=30", "length=15"] },
  // Tamil field names
  { say: "maarbu muppathi naalu", hint: "Chest 34, all Tamil", expect: ["chest=34"] },
  { say: "iduppu 28 arai", hint: "Waist 28½", expect: ["waist=28.5"] },
  { say: "kai neelam pathu", hint: "Sleeve length 10, all Tamil", expect: ["sleeveLength=10"] },
  { say: "akkul 16 inch", hint: "Armhole 16", expect: ["armhole=16"] },
  { say: "mun kazhuthu ettu, pin kazhuthu pathu arai", hint: "Front neck 8, back neck 10½", expect: ["frontNeck=8", "backNeck=10.5"] },
  // Corrections and undo
  { say: "waist 28, illa 29", hint: "Waist 28, no, 29", expect: ["waist=29"] },
  { say: "chest 36 kaal, maathu 36 arai", hint: "Correction: chest 36½", expect: ["chest=36.5"] },
  { say: "shoulder 13 inch, no no, 14 inch", hint: "Correction: shoulder 14", expect: ["shoulder=14"] },
  { say: "length 16, sorry, 15 arai", hint: "Correction: length 15½", expect: ["length=15.5"] },
  { say: "sleeve 11 mukkal illa 12", hint: "Correction: sleeve length 12", expect: ["sleeveLength=12"] },
  { say: "thappu", hint: "Undo", expect: ["cmd:undo"] },
  // Design and order details
  { say: "boat neck, cotton, konjam loose", hint: "Style words", expect: ["neckStyle=boat", "fabric=cotton", "fit=slightly loose"] },
  { say: "elbow sleeve, romba tight", hint: "Sleeve style and fit", expect: ["sleeveStyle=elbow", "fit=very tight"] },
  { say: "delivery Friday, advance 500, total 1500", hint: "Order details", expect: ["delivery", "advance=500", "total=1500"] },
  { say: "motham aayirathi irunooru, munpanam munnooru", hint: "Total 1200, advance 300, all Tamil", expect: ["total=1200", "advance=300"] },
  // Commands and confirmations
  { say: "pazhaya alavu", hint: "Use the old measurement", expect: ["cmd:same"] },
  { say: "sari", hint: "Yes", expect: ["cmd:yes"] },
  { say: "vidunga", hint: "Skip", expect: ["cmd:skip"] },
  { say: "mudinjichu", hint: "Done / save", expect: ["cmd:save"] },
  // Natural phrasing with filler words
  { say: "ok madam, shoulder pathinanju inch, chest muppathi ettu", hint: "Shoulder 15, chest 38, said naturally", expect: ["shoulder=15", "chest=38"] },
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
    else if (e.t === "save" || e.t === "yes" || e.t === "undo" || e.t === "skip" || e.t === "cancel" || e.t === "same") out.add(`cmd:${e.t}`);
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

const score = (expected: Fact[], got: Fact[]) => expected.filter((f) => got.includes(f)).length;

/** Rules only. */
export function scoreLine(i: number, heard: string, today = new Date()): LineResult {
  const expected = SCRIPT[i].expect;
  const got = factsOf(heard, today);
  return { line: i + 1, heard, expected, got, correct: score(expected, got) };
}

export function summary(results: LineResult[]) {
  const fields = results.reduce((a, r) => a + r.expected.length, 0);
  const right = results.reduce((a, r) => a + r.correct, 0);
  const lines = results.filter((r) => r.correct === r.expected.length).length;
  return { fields, right, lines, total: results.length, pct: fields ? Math.round((right / fields) * 100) : 0 };
}

/** Plain-text report to copy out after a run (one variant). */
export function report(results: LineResult[], engine: string, condition: string): string {
  const s = summary(results);
  return [
    `Alavu accuracy test — ${engine}, ${condition}, ${new Date().toLocaleString()}`,
    `Fields right: ${s.right}/${s.fields} (${s.pct}%) · Lines fully right: ${s.lines}/${s.total}`,
    "",
    ...results.map((r) => `${r.correct === r.expected.length ? "OK " : "-- "}${r.line}. said "${SCRIPT[r.line - 1].say}" | heard "${r.heard}" | ${r.correct}/${r.expected.length}${r.correct < r.expected.length ? ` (missed ${r.expected.filter((f) => !r.got.includes(f)).join(", ")})` : ""}`),
  ].join("\n");
}

/* ---------------- runs saved per speaker, per engine and per LLM ---------------- */

/** How the line was heard: Sarvam romanised (translit, the app's mode), Sarvam codemix (same audio), or Chrome. */
export type EngineKey = "sarvam-translit" | "sarvam-codemix" | "chrome";
/** How the transcript was read: rules only, or rules + an LLM where the rules did not fully understand. */
export type ReaderKey = "rules" | "sarvam-llm" | "claude";

export interface LlmScore {
  asked: boolean; // false: the rules fully understood it, so the LLM was not called (same result as rules)
  canon?: string; // what the LLM's validated proposal became, in words the rules know
  got: Fact[];
  correct: number;
  ms?: number; // LLM round trip from the phone
  usage?: { input: number; output: number; cachedInput?: number };
  error?: string;
}

export interface Reading {
  heard: string;
  sttMs?: number; // speech-to-text round trip from the phone (Sarvam only)
  audioSec?: number; // length of the audio sent (Sarvam bills per second)
  readers: Partial<Record<ReaderKey, LlmScore>>;
}

export interface LineRecord {
  line: number;
  say: string;
  expected: Fact[];
  engines: Partial<Record<EngineKey, Reading>>;
}

export interface RunV3 {
  version: 3;
  speaker: string;
  condition: string;
  engineChoice: "sarvam" | "browser";
  date: string;
  lines: LineRecord[];
}

/** Score one transcript rules-only. */
export function rulesScore(expected: Fact[], heard: string, today = new Date()): LlmScore {
  const got = factsOf(heard, today);
  return { asked: false, got, correct: score(expected, got) };
}

/**
 * Score one transcript with rules + an LLM, exactly as the app does: the LLM is asked only when the rules did not
 * fully understand; its proposal is merged with what the rules read, checked by the validator, and read back by the
 * rules. `extract` posts to /api/extract (injected so tests need no network).
 */
export async function llmScore(
  expected: Fact[],
  heard: string,
  provider: "sarvam" | "claude",
  extract: (body: { text: string; today: string; provider: string }) => Promise<{ proposal?: unknown; ms?: number; usage?: LlmScore["usage"]; error?: string }>,
  today = new Date(),
): Promise<LlmScore> {
  const rules = rulesScore(expected, heard, today);
  if (!heard.trim() || ruleUnderstanding(heard, today).full) return rules;
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const t0 = performance.now();
  try {
    const r = await extract({ text: heard, today: iso, provider });
    const ms = Math.round(performance.now() - t0);
    const ok = ProposalSchema.safeParse(r.proposal);
    if (!ok.success || ok.data.unclear) return { ...rules, asked: true, ms, usage: r.usage, error: r.error ?? (ok.success ? "unclear" : "no proposal") };
    const canon = proposalToText(checkProposal(mergeWithRules(heard, ok.data, today)).proposal);
    if (!canon) return { ...rules, asked: true, ms, usage: r.usage };
    const got = factsOf(canon, today);
    return { asked: true, canon, got, correct: score(expected, got), ms, usage: r.usage };
  } catch {
    return { ...rules, asked: true, ms: Math.round(performance.now() - t0), error: "network" };
  }
}

export interface VariantSummary {
  key: string; // "sarvam-translit + sarvam-llm"
  engine: EngineKey;
  reader: ReaderKey;
  fields: number;
  right: number;
  pct: number;
  llmCalls: number;
  sttMsMedian?: number;
  llmMsMedian?: number;
  tokens: { input: number; output: number; cachedInput: number };
}

const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : undefined);

/** Field accuracy, time and LLM tokens for every engine x reader in one or more runs. */
export function variantSummaries(runs: { lines: LineRecord[] }[]): VariantSummary[] {
  const acc = new Map<string, VariantSummary & { stt: number[]; llm: number[] }>();
  for (const run of runs)
    for (const l of run.lines)
      for (const [engine, reading] of Object.entries(l.engines) as [EngineKey, Reading][])
        for (const [reader, s] of Object.entries(reading.readers) as [ReaderKey, LlmScore][]) {
          const key = `${engine} + ${reader}`;
          const v = acc.get(key) ?? { key, engine, reader, fields: 0, right: 0, pct: 0, llmCalls: 0, tokens: { input: 0, output: 0, cachedInput: 0 }, stt: [], llm: [] };
          v.fields += l.expected.length;
          v.right += s.correct;
          if (reading.sttMs !== undefined) v.stt.push(reading.sttMs);
          if (s.asked) {
            v.llmCalls++;
            if (s.ms !== undefined) v.llm.push(s.ms);
            v.tokens.input += s.usage?.input ?? 0;
            v.tokens.output += s.usage?.output ?? 0;
            v.tokens.cachedInput += s.usage?.cachedInput ?? 0;
          }
          acc.set(key, v);
        }
  return [...acc.values()].map(({ stt, llm, ...v }) => ({ ...v, pct: v.fields ? Math.round((1000 * v.right) / v.fields) / 10 : 0, sttMsMedian: median(stt), llmMsMedian: median(llm) }));
}
