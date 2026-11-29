// Voice test pipeline: 100 utterances x 46 voices x 3 variants = 300 clips, run through Sarvam speech-to-text.
// Usage: npx tsx scripts/voice-test.ts <plan|tts|variants|sarvam|report>
// - Everything is cached under voice-test/cache (audio) and voice-test/*.json (manifest, transcripts, cost ledger),
//   so a re-run never pays twice. The Sarvam key is read from .env and never printed.
// - Hard cap: every Sarvam call is refused if the running total (GST included) would pass Rs 30.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { UTTERANCES, Utterance, scoreTranscript } from "../lib/voicetest";
import { TAMIL_WORDS } from "../lib/tamil";
import { sttForm } from "../lib/sttConfig";

const ROOT = path.resolve(__dirname, "..");
const VT = path.join(ROOT, "voice-test");
const CACHE = path.join(VT, "cache");
const AUDIO = path.join(VT, "audio");
for (const d of [VT, CACHE, path.join(CACHE, "tts"), path.join(CACHE, "clips"), AUDIO]) fs.mkdirSync(d, { recursive: true });

/* ---------------- prices (docs.sarvam.ai/api/getting-started/pricing, read 2026-11-29, excl. GST) ---------------- */
const PRICE = { v3PerK: 3.0, v4PerK: 2.0, sttPerMin: 0.49, gst: 1.18, cap: 30 };

/* ---------------- voices ---------------- */
const V3 = ["shubh", "aditya", "ritu", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya", "amit", "dev", "ishita", "shreya", "ratan", "varun", "manan", "sumit", "roopa", "kabir", "aayan", "ashutosh", "advait", "anand", "tanya", "tarun", "sunny", "mani", "gokul", "vijay", "shruti", "suhani", "mohit", "kavitha", "rehan", "soham", "rupali"];
const V4 = ["aravind_ta_ads", "aravind_ta_suspense", "gokul_ta_narration", "vijay_ta_narration"];
const MAC: [string, string][] = [["Vani", "ta"], ["Aman", "en"], ["Rishi", "en"], ["Tara", "en"], ["Lekha", "hi"]];
type Voice = { name: string; source: "sarvam-v3" | "sarvam-v4-flash" | "mac"; script: "tamil" | "latin" };
const VOICES: Voice[] = [
  ...V3.map((name) => ({ name, source: "sarvam-v3" as const, script: "tamil" as const })),
  ...V4.map((name) => ({ name, source: "sarvam-v4-flash" as const, script: "tamil" as const })),
  ...MAC.map(([name, l]) => ({ name, source: "mac" as const, script: (l === "ta" ? "tamil" : "latin") as "tamil" | "latin" })),
];

/* ---------------- text for the voice ---------------- */
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${words(n % 100)}` : ""}`;
  if (n % 100 === 0 && n % 1000 !== 0 && n < 10000) return `${words(n / 100)} hundred`; // 1500 -> fifteen hundred (as shops say it)
  return `${words(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${words(n % 1000)}` : ""}`;
}
// Tamil words -> Tamil script. English words the tailor says in English (chest, waist, blouse, delivery...) stay in
// English letters, so they are pronounced as English words.
const ENGLISH = new Set(["chest", "waist", "shoulder", "length", "sleeve", "armhole", "round", "front", "back", "neck", "depth", "delivery", "advance", "total", "cotton", "silk", "loose", "tight", "boat", "blouse", "save", "done"]);
const ROMAN_TO_TAMIL: Record<string, string> = {
  irupathi: "இருபத்தி", muppathi: "முப்பத்தி", enna: "என்ன", adhu: "அது", pudhu: "புது", maathu: "மாத்து",
  kazhuthu: "கழுத்து", mun: "முன்", pin: "பின்", pannu: "பண்ணு", aama: "ஆமா", pathinanju: "பதினஞ்சு", pathinaalu: "பதினாலு",
};
for (const [ta, ro] of Object.entries(TAMIL_WORDS)) if (!(ro in ROMAN_TO_TAMIL) && !ENGLISH.has(ro)) ROMAN_TO_TAMIL[ro] = ta;

/** Digits are said as English words (Tamil numbers only where the line has Tamil number words). Tamil words go into
 *  Tamil script for Tamil voices so they are pronounced the Tamil way; English words stay in English letters. */
function spokenText(text: string, script: "tamil" | "latin"): string {
  let t = text.replace(/\d+/g, (d) => words(Number(d)));
  if (script === "tamil") t = t.replace(/[a-z]+/gi, (w) => ROMAN_TO_TAMIL[w.toLowerCase()] ?? w);
  return t;
}

/* ---------------- manifest ---------------- */
type Variant = "normal" | "fast" | "noisy";
interface Clip { clip: string; utterance: number; text: string; spoken: string; cat: string; voice: string; source: Voice["source"]; pitch: number; variant: Variant; seconds?: number; file: string }
const MANIFEST = path.join(VT, "manifest.json");

function seeded(n: number) {
  // deterministic shuffle so categories spread evenly over voices
  const a = [...Array(n).keys()];
  let s = 20261129;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function plan() {
  const order = seeded(UTTERANCES.length);
  const clips: Clip[] = [];
  order.forEach((ui, k) => {
    const u = UTTERANCES[ui];
    const v = VOICES[k % VOICES.length];
    const pitch = k % 4 === 1 ? 2 : k % 4 === 3 ? -2 : 0; // half the utterances shifted up or down two semitones
    for (const variant of ["normal", "fast", "noisy"] as Variant[]) {
      const id = `u${String(u.id).padStart(3, "0")}-${variant}`;
      clips.push({ clip: id, utterance: u.id, text: u.text, spoken: spokenText(u.text, v.script), cat: u.cat, voice: v.name, source: v.source, pitch, variant, file: `audio/${id}.mp3` });
    }
  });
  fs.writeFileSync(MANIFEST, JSON.stringify(clips, null, 1));
  const base = clips.filter((c) => c.variant === "normal");
  const chars = (src: string) => base.filter((c) => c.source === src).reduce((a, c) => a + c.spoken.length, 0);
  const v3 = chars("sarvam-v3"), v4 = chars("sarvam-v4-flash");
  const tts = (v3 * PRICE.v3PerK + v4 * PRICE.v4PerK) / 1000;
  // speech rate estimate for the STT run: ~12 characters a second, + 0.6 s padding; fast clips are 1/1.25 as long
  const sec = base.reduce((a, c) => a + c.text.length / 12 + 0.6, 0) * (1 + 1 / 1.25 + 1);
  const stt = (sec / 60) * PRICE.sttPerMin;
  console.log(`clips ${clips.length} | voices ${VOICES.length} (Sarvam v3 ${V3.length}, v4-flash ${V4.length}, Mac ${MAC.length})`);
  console.log(`utterances by source: ${["sarvam-v3", "sarvam-v4-flash", "mac"].map((s) => `${s} ${base.filter((c) => c.source === s).length}`).join(", ")}`);
  console.log(`TTS characters: v3 ${v3}, v4-flash ${v4} -> Rs ${tts.toFixed(2)}`);
  console.log(`STT audio estimate: ${(sec / 60).toFixed(1)} min -> Rs ${stt.toFixed(2)}`);
  console.log(`Estimated total: Rs ${(tts + stt).toFixed(2)} + GST = Rs ${((tts + stt) * PRICE.gst).toFixed(2)} (cap Rs ${PRICE.cap})`);
}

/* ---------------- cost ledger + key ---------------- */
const LEDGER = path.join(VT, "cost.json");
type Ledger = { ttsCharsV3: number; ttsCharsV4: number; sttSeconds: number; calls: number };
const ledger: Ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, "utf8")) : { ttsCharsV3: 0, ttsCharsV4: 0, sttSeconds: 0, calls: 0 };
const rupees = (l: Ledger) => ((l.ttsCharsV3 * PRICE.v3PerK + l.ttsCharsV4 * PRICE.v4PerK) / 1000 + (l.sttSeconds / 60) * PRICE.sttPerMin) * PRICE.gst;
function charge(add: Partial<Ledger>) {
  const next = { ...ledger, ...Object.fromEntries(Object.entries(add).map(([k, v]) => [k, (ledger as Record<string, number>)[k] + (v as number)])) } as Ledger;
  if (rupees(next) > PRICE.cap) throw new Error(`Cost cap: this call would take the total to Rs ${rupees(next).toFixed(2)} (cap Rs ${PRICE.cap}). Stopped.`);
  Object.assign(ledger, next);
  ledger.calls++;
  fs.writeFileSync(LEDGER, JSON.stringify({ ...ledger, rupeesInclGst: Number(rupees(ledger).toFixed(2)) }, null, 1));
}
function sarvamKey(): string {
  const line = fs.readFileSync(path.join(ROOT, ".env"), "utf8").split("\n").find((l) => l.startsWith("SARVAM_API_KEY="));
  const k = line?.slice("SARVAM_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
  if (!k || /your-.*-here/.test(k)) throw new Error("SARVAM_API_KEY not set in .env");
  return k;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ff = (args: string[]) => execFileSync("ffmpeg", ["-nostdin", "-y", "-loglevel", "error", ...args], { timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
const dur = (f: string) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim());

/* ---------------- 1. base audio per utterance ---------------- */
async function tts() {
  const clips: Clip[] = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const key = sarvamKey();
  for (const c of clips.filter((x) => x.variant === "normal")) {
    const raw = path.join(CACHE, "tts", `u${String(c.utterance).padStart(3, "0")}-${c.voice}.wav`);
    if (fs.existsSync(raw)) continue;
    if (c.source === "mac") {
      const aiff = raw.replace(".wav", ".aiff");
      execFileSync("say", ["-v", c.voice, "-o", aiff, c.spoken]);
      ff(["-i", aiff, "-ar", "16000", "-ac", "1", raw]);
      fs.unlinkSync(aiff);
    } else {
      const v4 = c.source === "sarvam-v4-flash";
      charge(v4 ? { ttsCharsV4: c.spoken.length } : { ttsCharsV3: c.spoken.length });
      const body: Record<string, string> = { text: c.spoken, model: v4 ? "bulbul:v4-flash" : "bulbul:v3", speaker: c.voice, output_audio_codec: "mp3" };
      let r = await fetch("https://api.sarvam.ai/text-to-speech", { method: "POST", headers: { "api-subscription-key": key, "content-type": "application/json" }, body: JSON.stringify({ ...body, target_language_code: "ta-IN" }) });
      if (r.status === 400 && v4) r = await fetch("https://api.sarvam.ai/text-to-speech", { method: "POST", headers: { "api-subscription-key": key, "content-type": "application/json" }, body: JSON.stringify({ ...body, language_code: "ta-IN" }) });
      if (!r.ok) throw new Error(`TTS ${c.voice} u${c.utterance}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      const j = (await r.json()) as { audios?: string[] };
      const mp3 = raw.replace(".wav", ".mp3");
      fs.writeFileSync(mp3, Buffer.concat((j.audios ?? []).map((a) => Buffer.from(a, "base64"))));
      ff(["-i", mp3, "-ar", "16000", "-ac", "1", raw]);
      fs.unlinkSync(mp3);
      await sleep(1100); // 60 requests a minute
    }
    console.log("tts", c.source, c.voice, `u${c.utterance}`, `Rs ${rupees(ledger).toFixed(2)}`);
  }
}

/* ---------------- 2. variants: normal, 1.25x faster, noisy (hum + chatter), with pitch ---------------- */
function variants() {
  const clips: Clip[] = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const base = (c: Clip) => path.join(CACHE, "tts", `u${String(c.utterance).padStart(3, "0")}-${c.voice}.wav`);
  const pad = "apad=pad_dur=0.3,areverse,apad=pad_dur=0.3,areverse"; // 0.3 s of silence each side
  const trim = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse";
  const normals = clips.filter((c) => c.variant === "normal");
  for (const c of clips) {
    const out = path.join(CACHE, "clips", `${c.clip}.wav`);
    const redo = process.env.REDO_NOISY === "1" && c.variant === "noisy"; // rebuild noisy clips made with an older recipe
    if (!fs.existsSync(out) || redo) {
      const r = Math.pow(2, c.pitch / 12);
      const pitch = c.pitch ? `,asetrate=${16000 * r},aresample=16000,atempo=${(1 / r).toFixed(5)}` : "";
      const speech = `${trim}${pitch},loudnorm=I=-20:TP=-2${c.variant === "fast" ? ",atempo=1.25" : ""},${pad}`;
      if (c.variant !== "noisy") ff(["-i", base(c), "-af", `${speech},aresample=16000`, "-ac", "1", "-c:a", "pcm_s16le", out]);
      else {
        // Noisy = the finished normal clip + chatter + machine hum, built in simple passes (one big filter graph hung).
        // Chatter: three other utterances, reversed (so no words can be picked out) and about 12 dB under the speech.
        const speechWav = path.join(CACHE, "clips", c.clip.replace("-noisy", "-normal") + ".wav");
        const others = normals.filter((o) => o.utterance !== c.utterance).slice((c.utterance * 7) % 90, ((c.utterance * 7) % 90) + 3);
        const babble = path.join(CACHE, "clips", `${c.clip}.babble.wav`);
        ff([...others.flatMap((o) => ["-i", base(o)]), "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1,areverse,loudnorm=I=-31,aresample=16000", "-ac", "1", babble]);
        const d = dur(speechWav);
        ff([
          "-i", speechWav, "-i", babble,
          "-f", "lavfi", "-i", `sine=frequency=50:sample_rate=16000:duration=${d}`,
          "-f", "lavfi", "-i", `sine=frequency=100:sample_rate=16000:duration=${d}`,
          "-f", "lavfi", "-i", `anoisesrc=color=pink:sample_rate=16000:amplitude=0.05:duration=${d}`,
          "-filter_complex", "[2]volume=0.05[h1];[3]volume=0.03[h2];[4]volume=0.6[pn];[0][1][h1][h2][pn]amix=inputs=5:duration=first:normalize=0",
          "-ac", "1", "-c:a", "pcm_s16le", out,
        ]);
        fs.unlinkSync(babble);
      }
    }
    c.seconds = Number(dur(out).toFixed(2));
    const mp3 = path.join(VT, c.file);
    if (!fs.existsSync(mp3) || redo) ff(["-i", out, "-c:a", "libmp3lame", "-b:a", "32k", "-ac", "1", mp3]);
  }
  fs.writeFileSync(MANIFEST, JSON.stringify(clips, null, 1));
  const sec = clips.reduce((a, c) => a + (c.seconds ?? 0), 0);
  console.log(`clips ${clips.length}, audio ${(sec / 60).toFixed(1)} min -> STT Rs ${((sec / 60) * PRICE.sttPerMin * PRICE.gst).toFixed(2)} incl. GST; spent so far Rs ${rupees(ledger).toFixed(2)}`);
}

/* ---------------- 3. Sarvam speech-to-text on every clip ---------------- */
const SARVAM_OUT = path.join(VT, "transcripts-sarvam.json");
type Tx = { clip: string; transcript: string; ms: number; error?: string };
async function sarvam() {
  const clips: Clip[] = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const done: Record<string, Tx> = fs.existsSync(SARVAM_OUT) ? JSON.parse(fs.readFileSync(SARVAM_OUT, "utf8")) : {};
  const key = sarvamKey();
  const form = sttForm(process.env);
  for (const c of clips) {
    if (done[c.clip] && !done[c.clip].error) continue;
    const wav = path.join(CACHE, "clips", `${c.clip}.wav`);
    charge({ sttSeconds: Math.ceil(c.seconds ?? dur(wav)) });
    const fd = new FormData();
    fd.append("file", new Blob([fs.readFileSync(wav)], { type: "audio/wav" }), "clip.wav");
    for (const [k, v] of Object.entries(form)) fd.append(k, v);
    // A dropped connection is retried (up to 4 tries); the clip is charged once, before the first try.
    let r: Response | undefined;
    let ms = 0;
    for (let attempt = 1; attempt <= 4 && !r; attempt++) {
      const t0 = performance.now();
      try {
        r = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": key }, body: fd });
      } catch (e) {
        console.log("retry", c.clip, attempt, String((e as Error).message));
        await sleep(3000 * attempt);
      }
      ms = Math.round(performance.now() - t0);
    }
    if (!r) throw new Error(`network failed 4 times on ${c.clip}; rerun to resume`);
    if (r.status === 402 || r.status === 429) throw new Error(`Sarvam ${r.status}: stopping (credits or rate limit)`);
    done[c.clip] = r.ok ? { clip: c.clip, transcript: String(((await r.json()) as { transcript?: string }).transcript ?? ""), ms } : { clip: c.clip, transcript: "", ms, error: `${r.status} ${(await r.text()).slice(0, 120)}` };
    fs.writeFileSync(SARVAM_OUT, JSON.stringify(done, null, 1));
    console.log("stt", c.clip, JSON.stringify(done[c.clip].transcript).slice(0, 60), `${ms}ms`, `Rs ${rupees(ledger).toFixed(2)}`);
    await sleep(1050);
  }
}

/* ---------------- 4. report ---------------- */
/** Scores every cached transcript and returns the grouped results (used for the report and the before/after of fixes). */
function score() {
  const clips: Clip[] = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const tx: Record<string, Tx> = JSON.parse(fs.readFileSync(SARVAM_OUT, "utf8"));
  const today = new Date("2026-11-29T10:00:00+05:30");
  const rows = clips.map((c) => {
    const u = UTTERANCES.find((x) => x.id === c.utterance) as Utterance;
    const s = scoreTranscript(u, tx[c.clip]?.transcript ?? "", today);
    return { ...c, transcript: tx[c.clip]?.transcript ?? "", ms: tx[c.clip]?.ms ?? 0, ...s };
  });
  type Row = (typeof rows)[number];
  const group = (key: (r: Row) => string) => {
    const m = new Map<string, { right: number; fields: number; n: number; ms: number[] }>();
    for (const r of rows) {
      const k = key(r);
      const g = m.get(k) ?? { right: 0, fields: 0, n: 0, ms: [] };
      g.right += r.correct; g.fields += r.expected.length; g.n++; g.ms.push(r.ms);
      m.set(k, g);
    }
    return [...m.entries()].map(([k, g]) => {
      const ms = [...g.ms].sort((x, y) => x - y);
      return { k, right: g.right, fields: g.fields, n: g.n, pct: (100 * g.right) / g.fields, med: ms[Math.floor(ms.length / 2)], p90: ms[Math.floor(ms.length * 0.9)] };
    });
  };
  return { rows, group };
}

function report() {
  const { rows, group } = score();
  fs.writeFileSync(path.join(VT, "scored-sarvam.json"), JSON.stringify(rows.map(({ clip, voice, source, pitch, variant, cat, transcript, expected, got, correct, ms }) => ({ clip, voice, source, pitch, variant, cat, transcript, expected, got, correct, ms })), null, 1));
  const out = { overall: group(() => "all"), source: group((r) => r.source), pitch: group((r) => String(r.pitch)), variant: group((r) => r.variant), cat: group((r) => r.cat), voice: group((r) => `${r.source}:${r.voice}`) };
  fs.writeFileSync(path.join(VT, "summary-sarvam.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
}

const cmd = process.argv[2];
const run = { plan, tts, variants, sarvam, report }[cmd as "plan"];
if (!run) {
  console.error("usage: tsx scripts/voice-test.ts <plan|tts|variants|sarvam|report>");
  process.exit(1);
}
Promise.resolve(run()).catch((e) => {
  console.error(String(e?.message ?? e));
  process.exit(1);
});
