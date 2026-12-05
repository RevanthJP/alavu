// Tanglish diagnosis: 5 phrases x 6 Sarvam Tamil voices, each run through Sarvam speech-to-text in three modes
// (translit = romanised, what the app uses; transcribe = Tamil script; codemix = English in Latin, Tamil in Tamil script),
// then through the app's parser. Usage: npx tsx scripts/tanglish-diag.ts
// Cached under voice-test/tanglish-diag/, so a re-run never pays twice. Key read from .env, never printed. Hard cap Rs 5.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseUtterance } from "../lib/parse";
import { sttForm } from "../lib/sttConfig";

const ROOT = path.resolve(__dirname, "..");
const DIR = path.join(ROOT, "voice-test", "tanglish-diag");
const RAW = path.join(ROOT, "voice-test", "cache", "tanglish-diag");
for (const d of [DIR, RAW]) fs.mkdirSync(d, { recursive: true });

const PRICE = { v3PerK: 3.0, v4PerK: 2.0, sttPerMin: 0.49, gst: 1.18, cap: 5 };
const LEDGER = path.join(DIR, "cost.json");
const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : { ttsCharsV3: 0, ttsCharsV4: 0, sttSeconds: 0, calls: 0 };
const rupees = (l: typeof ledger) => ((l.ttsCharsV3 * PRICE.v3PerK + l.ttsCharsV4 * PRICE.v4PerK) / 1000 + (l.sttSeconds / 60) * PRICE.sttPerMin) * PRICE.gst;
function charge(add: Partial<typeof ledger>) {
  const next = { ...ledger };
  for (const [k, v] of Object.entries(add)) next[k] += v as number;
  if (rupees(next) > PRICE.cap) throw new Error(`Cost cap: would reach Rs ${rupees(next).toFixed(2)} (cap Rs ${PRICE.cap}). Stopped.`);
  Object.assign(ledger, next, { calls: ledger.calls + 1 });
  fs.writeFileSync(LEDGER, JSON.stringify({ ...ledger, rupeesInclGst: Number(rupees(ledger).toFixed(2)) }, null, 1));
}

// What the tailor says, and how the voice is asked to say it (Tamil words in Tamil script so they sound Tamil).
const PHRASES = [
  { text: "shoulder 14 inch", spoken: "shoulder fourteen inch", expect: "shoulder=14" },
  { text: "chest 34 arai inch", spoken: "chest thirty four அரை inch", expect: "chest=34.5" },
  { text: "waist irupathi ezhu", spoken: "waist இருபத்தி ஏழு", expect: "waist=27" },
  { text: "sleeve length 10 mukkal", spoken: "sleeve length ten முக்கால்", expect: "sleeveLength=10.75" },
  { text: "shoulder pathinaalu inch", spoken: "shoulder பதினாலு inch", expect: "shoulder=14" },
];
const VOICES = [
  { voice: "kavitha", model: "bulbul:v3" }, { voice: "mani", model: "bulbul:v3" },
  { voice: "aravind_ta_ads", model: "bulbul:v4-flash" }, { voice: "aravind_ta_suspense", model: "bulbul:v4-flash" },
  { voice: "gokul_ta_narration", model: "bulbul:v4-flash" }, { voice: "vijay_ta_narration", model: "bulbul:v4-flash" },
];
const MODES = ["translit", "transcribe", "codemix"] as const;

function sarvamKey(): string {
  const line = fs.readFileSync(path.join(ROOT, ".env"), "utf8").split("\n").find((l) => l.startsWith("SARVAM_API_KEY="));
  const k = line?.slice("SARVAM_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
  if (!k) throw new Error("SARVAM_API_KEY not set in .env");
  return k;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ff = (args: string[]) => execFileSync("ffmpeg", ["-nostdin", "-y", "-loglevel", "error", ...args], { timeout: 60_000 });
const dur = (f: string) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim());

/** The value the parser reads, as "field=value" strings, from a transcript. */
function facts(t: string): string[] {
  return parseUtterance(t, new Date(2026, 11, 5)).events.flatMap((e) => (e.t === "num" ? [`${e.target}=${e.value}`] : []));
}

async function main() {
  const key = sarvamKey();
  const OUT = path.join(DIR, "results.json");
  const results: Record<string, { phrase: string; voice: string; mode: string; transcript: string; facts: string[]; ok: boolean }> = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
  for (const [pi, p] of PHRASES.entries()) {
    for (const v of VOICES) {
      const id = `p${pi + 1}-${v.voice}`;
      const wav = path.join(RAW, `${id}.wav`);
      const mp3 = path.join(DIR, `${id}.mp3`);
      if (!fs.existsSync(wav)) {
        charge(v.model === "bulbul:v3" ? { ttsCharsV3: p.spoken.length } : { ttsCharsV4: p.spoken.length });
        const r = await fetch("https://api.sarvam.ai/text-to-speech", {
          method: "POST",
          headers: { "api-subscription-key": key, "content-type": "application/json" },
          body: JSON.stringify({ text: p.spoken, model: v.model, speaker: v.voice, output_audio_codec: "mp3", target_language_code: "ta-IN" }),
        });
        if (!r.ok) throw new Error(`TTS ${id}: ${r.status} ${(await r.text()).slice(0, 200)}`);
        const j = (await r.json()) as { audios?: string[] };
        fs.writeFileSync(mp3, Buffer.concat((j.audios ?? []).map((a) => Buffer.from(a, "base64"))));
        ff(["-i", mp3, "-ar", "16000", "-ac", "1", wav]);
        await sleep(1100);
      }
      for (const mode of MODES) {
        const rid = `${id}-${mode}`;
        if (results[rid]) continue;
        charge({ sttSeconds: Math.ceil(dur(wav)) });
        const fd = new FormData();
        fd.append("file", new Blob([fs.readFileSync(wav)], { type: "audio/wav" }), "clip.wav");
        for (const [k, val] of Object.entries({ ...sttForm(process.env), mode })) fd.append(k, val);
        // 429 (rate limit) is waited out and retried; the clip was charged once above.
        let r = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": key }, body: fd });
        for (let i = 1; r.status === 429 && i <= 5; i++) {
          await sleep(5000 * i);
          r = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": key }, body: fd });
        }
        if (!r.ok) throw new Error(`STT ${rid}: ${r.status} ${(await r.text()).slice(0, 200)}`);
        const transcript = String(((await r.json()) as { transcript?: string }).transcript ?? "");
        const f = facts(transcript);
        results[rid] = { phrase: p.text, voice: v.voice, mode, transcript, facts: f, ok: f.includes(p.expect) };
        fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
        console.log(rid.padEnd(40), results[rid].ok ? "OK  " : "MISS", JSON.stringify(transcript), f.join(" "), `Rs ${rupees(ledger).toFixed(2)}`);
        await sleep(1050);
      }
    }
  }
}
main().catch((e) => {
  console.error(String(e.message ?? e));
  process.exit(1);
});
