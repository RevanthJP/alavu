// Rules-only vs rules + LLM on transcripts Sarvam actually returned (300-clip voice test + Tanglish diagnosis).
// The LLM is asked only where the app would ask it: outside Home, when the rules did not fully understand.
// Usage: npx tsx scripts/llm-compare.ts [sarvam|claude] [--probe]
// Replies are cached in voice-test/llm-<provider>.json, so a re-run never pays twice. Hard cap Rs 4 per provider.
import fs from "node:fs";
import path from "node:path";
import { extract, Provider } from "../lib/llm";
import { checkProposal, mergeWithRules, ruleUnderstanding } from "../lib/understand";
import { proposalToText } from "../lib/engine";
import { UTTERANCES, voiceFacts } from "../lib/voicetest";

const ROOT = path.resolve(__dirname, "..");
const VT = path.join(ROOT, "voice-test");
for (const l of fs.readFileSync(path.join(ROOT, ".env"), "utf8").split("\n")) {
  const m = /^([A-Z_]+)=(.*)$/.exec(l.trim());
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const provider = (process.argv[2] || "sarvam") as Provider;
const probe = process.argv.includes("--probe");
const TODAY = "2026-12-05";
const today = new Date(2026, 11, 5);

// Prices (excl. GST). Sarvam: docs.sarvam.ai/api/getting-started/pricing, read 2026-12-05, sarvam-105b introductory
// price to end-2026: Rs 10 / 1M input, Rs 0.25 / 1M cached input, Rs 25 / 1M output (reasoning billed as output).
// Claude Haiku 5.5: $0.10 / $0.50 per 1M; Rs per $ assumed 85.
const PRICE = { sarvam: { in: 10, cached: 0.25, out: 25 }, claude: { in: 0.1 * 85, cached: 0.01 * 85, out: 0.5 * 85 } }[provider];
const GST = 1.18;
const CAP = 4;

interface Item { id: string; transcript: string; expect: string[]; group: string; home: boolean }
const items: Item[] = [];
const man: { clip: string; utterance: number; cat: string; variant: string; source: string }[] = JSON.parse(fs.readFileSync(path.join(VT, "manifest.json"), "utf8"));
const tx: Record<string, { transcript: string }> = JSON.parse(fs.readFileSync(path.join(VT, "transcripts-sarvam.json"), "utf8"));
for (const c of man) {
  const u = UTTERANCES.find((x) => x.id === c.utterance)!;
  items.push({ id: c.clip, transcript: tx[c.clip]?.transcript ?? "", expect: u.expect, group: c.cat, home: c.cat === "home" });
}
const DIAG_EXPECT: Record<string, string> = {
  "shoulder 14 inch": "shoulder=14", "chest 34 arai inch": "chest=34.5", "waist irupathi ezhu": "waist=27",
  "sleeve length 10 mukkal": "sleeveLength=10.75", "shoulder pathinaalu inch": "shoulder=14",
};
const diag: Record<string, { phrase: string; transcript: string; mode: string }> = JSON.parse(fs.readFileSync(path.join(VT, "tanglish-diag", "results.json"), "utf8"));
for (const [id, d] of Object.entries(diag)) items.push({ id: `diag-${id}`, transcript: d.transcript, expect: [DIAG_EXPECT[d.phrase]], group: `diag-${d.mode}`, home: false });

const CACHE = path.join(VT, `llm-${provider}.json`);
type Cached = { ms: number; usage: { input: number; output: number; cachedInput?: number }; proposal: unknown; error?: string; model: string };
const cache: Record<string, Cached> = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, "utf8")) : {};
const cost = (c: Cached) => (((c.usage.input - (c.usage.cachedInput ?? 0)) * PRICE.in + (c.usage.cachedInput ?? 0) * PRICE.cached + c.usage.output * PRICE.out) / 1e6) * GST;
const spent = () => Object.values(cache).reduce((a, c) => a + cost(c), 0);

async function main() {
  const todo = items.filter((it) => !it.home && it.transcript && !ruleUnderstanding(it.transcript, today).full);
  const keys = [...new Set(todo.map((it) => it.transcript))]; // the same transcript is asked once
  console.log(`${items.length} transcripts, ${todo.length} not fully understood by the rules (${keys.length} distinct), spent so far Rs ${spent().toFixed(2)}`);
  for (const t of probe ? keys.slice(0, 1) : keys) {
    if (cache[t] && !cache[t].error) continue;
    if (spent() > CAP) throw new Error(`Cost cap Rs ${CAP} reached. Stopped.`);
    let r = await extract(provider, t, TODAY);
    for (let i = 1; r.error?.includes("429") && i <= 5; i++) {
      await new Promise((res) => setTimeout(res, 4000 * i));
      r = await extract(provider, t, TODAY);
    }
    cache[t] = { ms: r.ms, usage: r.usage, proposal: r.proposal, error: r.error, model: r.model };
    fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
    console.log(JSON.stringify(t).padEnd(50), r.error ?? proposalOf(t), `${r.ms}ms in ${r.usage.input} out ${r.usage.output}`, `Rs ${spent().toFixed(3)}`);
    if (r.error && !r.error.includes("429") && !r.error.includes("unparseable")) throw new Error(r.error);
    await new Promise((res) => setTimeout(res, 1100));
  }
  if (!probe) report();
}

function proposalOf(t: string): string {
  const c = cache[t];
  if (!c?.proposal) return "";
  const p = c.proposal as Parameters<typeof mergeWithRules>[1];
  if (p.unclear) return "(unclear)";
  return proposalToText(checkProposal(mergeWithRules(t, p, today)).proposal);
}

function report() {
  const groups: Record<string, { n: number; rules: number; llm: number; asked: number }> = {};
  const all = { n: 0, rules: 0, llm: 0, asked: 0 };
  const changed: string[] = [];
  for (const it of items) {
    const rulesFacts = voiceFacts(it.transcript, today);
    let llmFacts = rulesFacts;
    const asked = !it.home && !!it.transcript && !ruleUnderstanding(it.transcript, today).full;
    if (asked) {
      const canon = proposalOf(it.transcript);
      if (canon && canon !== "(unclear)") llmFacts = voiceFacts(canon, today);
    }
    const r = it.expect.filter((f) => rulesFacts.includes(f)).length;
    const l = it.expect.filter((f) => llmFacts.includes(f)).length;
    if (r !== l) changed.push(`${l > r ? "+" : "-"} ${it.id}: "${it.transcript}" -> ${proposalOf(it.transcript)} (want ${it.expect.join(", ")})`);
    for (const g of [(groups[it.group] ??= { n: 0, rules: 0, llm: 0, asked: 0 }), all]) {
      g.n += it.expect.length;
      g.rules += r;
      g.llm += l;
      g.asked += asked ? 1 : 0;
    }
  }
  const asked = Object.values(cache).filter((c) => !c.error);
  const ms = asked.map((c) => c.ms).sort((a, b) => a - b);
  const pct = (a: number, n: number) => `${((100 * a) / n).toFixed(1)}%`;
  const out = {
    provider,
    model: asked[0]?.model,
    fields: all.n,
    rulesOnly: pct(all.rules, all.n),
    rulesPlusLlm: pct(all.llm, all.n),
    clipsAsked: all.asked,
    distinctCalls: asked.length,
    llmMs: { median: ms[Math.floor(ms.length / 2)], p90: ms[Math.floor(ms.length * 0.9)], min: ms[0], max: ms.at(-1) },
    avgTokens: { input: Math.round(asked.reduce((a, c) => a + c.usage.input, 0) / asked.length), output: Math.round(asked.reduce((a, c) => a + c.usage.output, 0) / asked.length) },
    rupeesPerCall: Number((spent() / asked.length).toFixed(4)),
    spentRupees: Number(spent().toFixed(2)),
    groups: Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, { fields: g.n, rulesOnly: pct(g.rules, g.n), rulesPlusLlm: pct(g.llm, g.n), asked: g.asked }])),
    changed,
  };
  fs.writeFileSync(path.join(VT, `llm-compare-${provider}.json`), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
}
main().catch((e) => {
  console.error(String(e.message ?? e));
  process.exit(1);
});
