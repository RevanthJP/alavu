// Step 5 report: rules-only vs rules + each LLM on real recordings from the in-app Accuracy test.
// Usage: npx tsx scripts/accuracy-report.ts <alavu-accuracy-*.json> [more files...]
// Reads the JSON files downloaded from Settings -> Accuracy test -> "Download all runs", merges them (the same run
// downloaded twice counts once), re-scores every transcript with the current rules, and writes
// voice-test/real/report.json plus a Markdown summary to stdout. No paid calls: LLM results are the ones saved
// during recording (re-run an LLM on saved transcripts with scripts/llm-compare.ts-style code if needed).
import fs from "node:fs";
import path from "node:path";
import { EngineKey, LineRecord, ReaderKey, rulesScore, RunV3, SCRIPT, variantSummaries } from "../lib/accuracy";

const files = process.argv.slice(2);
if (!files.length) {
  console.error("Usage: npx tsx scripts/accuracy-report.ts <alavu-accuracy-*.json> ...");
  process.exit(1);
}

// Prices (excl. GST), read 2026-12-05: Sarvam STT Rs 0.49 / min billed per second; sarvam-105b Rs 10 / 1M input,
// Rs 0.25 / 1M cached input, Rs 25 / 1M output (introductory to end-2026). Claude Haiku 5.5 $0.10 / $0.50 per 1M at
// an assumed Rs 85 per $.
const GST = 1.18;
const STT_PER_SEC = 0.49 / 60;
const LLM_PRICE: Record<string, { in: number; cached: number; out: number }> = {
  "sarvam-llm": { in: 10, cached: 0.25, out: 25 },
  claude: { in: 8.5, cached: 0.85, out: 42.5 },
};
/** An order is about this many utterances (measurements, style, details, save). */
const UTTERANCES_PER_ORDER = 12;

const CATEGORY = (line: number) =>
  line <= 10 ? "English field names, numbers, fractions, inch" : line <= 15 ? "Tamil field names" : line <= 21 ? "Corrections and undo" : line <= 25 ? "Style and order details" : line <= 29 ? "Commands" : "Natural phrasing";

const runs = new Map<string, RunV3>();
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const r of (j.runs ?? []) as RunV3[]) if (r.version === 3) runs.set(`${r.speaker}|${r.date}`, r);
}
const all = [...runs.values()];
// Re-score rules with today's rules (so later rule fixes show up); keep the saved LLM results as recorded.
for (const r of all)
  for (const l of r.lines) for (const reading of Object.values(l.engines)) if (reading) reading.readers.rules = rulesScore(l.expected, reading.heard);

const pct = (a: number, n: number) => (n ? Math.round((1000 * a) / n) / 10 : 0);
const q = (xs: number[], p: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] : undefined);

const variants = variantSummaries(all).sort((a, b) => b.pct - a.pct);
const rows = variants.map((v) => {
  const readings: { r: NonNullable<LineRecord["engines"][EngineKey]>; s: NonNullable<ReturnType<typeof Object.values>[number]> }[] = [];
  const stt: number[] = [];
  const total: number[] = [];
  let audio = 0;
  let n = 0;
  let llmRupees = 0;
  for (const run of all)
    for (const l of run.lines) {
      const r = l.engines[v.engine];
      const s = r?.readers[v.reader];
      if (!r || !s) continue;
      n++;
      audio += r.audioSec ?? 0;
      if (r.sttMs !== undefined) stt.push(r.sttMs);
      total.push((r.sttMs ?? 0) + (s.asked ? (s.ms ?? 0) : 0));
      const price = LLM_PRICE[v.reader];
      if (price && s.usage) llmRupees += (((s.usage.input - (s.usage.cachedInput ?? 0)) * price.in + (s.usage.cachedInput ?? 0) * price.cached + s.usage.output * price.out) / 1e6) * GST;
      readings.push({ r, s });
    }
  const sttRupeesPerUtt = v.engine === "chrome" ? 0 : (audio / Math.max(n, 1)) * STT_PER_SEC * GST;
  const llmRupeesPerUtt = llmRupees / Math.max(n, 1);
  return {
    variant: v.key,
    fields: v.fields,
    right: v.right,
    accuracy: v.pct,
    llmShareOfLines: pct(v.llmCalls, n),
    timeToResultMs: { median: q(total, 0.5), p90: q(total, 0.9) },
    sttMs: { median: q(stt, 0.5), p90: q(stt, 0.9) },
    llmMs: { median: v.llmMsMedian },
    rupeesPerOrder: Number(((sttRupeesPerUtt + llmRupeesPerUtt) * UTTERANCES_PER_ORDER).toFixed(3)),
    llmRupeesPerOrder: Number((llmRupeesPerUtt * UTTERANCES_PER_ORDER).toFixed(4)),
  };
});

// Per speaker and per category, for each variant.
const bySpeaker: Record<string, Record<string, number>> = {};
const byCategory: Record<string, Record<string, number>> = {};
for (const v of variants) {
  const sp: Record<string, [number, number]> = {};
  const ct: Record<string, [number, number]> = {};
  for (const run of all)
    for (const l of run.lines) {
      const s = l.engines[v.engine]?.readers[v.reader as ReaderKey];
      if (!s) continue;
      const a = (sp[`${run.speaker} (${run.condition})`] ??= [0, 0]);
      a[0] += s.correct;
      a[1] += l.expected.length;
      const c = (ct[CATEGORY(l.line)] ??= [0, 0]);
      c[0] += s.correct;
      c[1] += l.expected.length;
    }
  for (const [k, [a, n]] of Object.entries(sp)) (bySpeaker[k] ??= {})[v.key] = pct(a, n);
  for (const [k, [a, n]] of Object.entries(ct)) (byCategory[k] ??= {})[v.key] = pct(a, n);
}

const misses: string[] = [];
for (const run of all)
  for (const l of run.lines)
    for (const [k, r] of Object.entries(l.engines))
      for (const [rk, s] of Object.entries(r!.readers))
        if (s && s.correct < l.expected.length) misses.push(`${run.speaker} · ${k} + ${rk} · line ${l.line} "${l.say}" heard "${r!.heard}"${s.canon ? ` -> ${s.canon}` : ""} (missed ${l.expected.filter((f) => !s.got.includes(f)).join(", ")})`);

const out = { generated: new Date().toISOString(), runs: all.length, speakers: [...new Set(all.map((r) => r.speaker))], linesInScript: SCRIPT.length, target: "90% of fields", variants: rows, bySpeaker, byCategory, misses };
const dir = path.join(__dirname, "..", "voice-test", "real");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "report.json"), JSON.stringify(out, null, 1));

console.log(`# Real-voice report: ${all.length} runs, speakers: ${out.speakers.join(", ")}\n`);
console.log("| Engine + reader | Fields right | Accuracy | LLM asked on | Time to result (median / p90) | Cost per order |");
console.log("|---|---|---|---|---|---|");
for (const r of rows)
  console.log(`| ${r.variant} | ${r.right}/${r.fields} | **${r.accuracy}%**${r.accuracy >= 90 ? " ✓" : ""} | ${r.llmShareOfLines}% of lines | ${r.timeToResultMs.median ?? "–"} / ${r.timeToResultMs.p90 ?? "–"} ms | ₹${r.rupeesPerOrder} |`);
console.log("\n## By speaker\n");
console.log(JSON.stringify(bySpeaker, null, 1));
console.log("\n## By category\n");
console.log(JSON.stringify(byCategory, null, 1));
console.log(`\n${misses.length} misses listed in voice-test/real/report.json`);
