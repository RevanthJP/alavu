import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { VoiceGate, NOISY_DB } from "@/lib/vad";

// Real speech (Sarvam voice, Tamil, 16 kHz) mixed with synthetic background noise at known levels.
const R = 16000;
const F = 512; // 32 ms frames
function wav(p: string) {
  const b = readFileSync(p);
  const n = (b.length - 44) / 2;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = b.readInt16LE(44 + i * 2) / 32768;
  return a;
}
const dbToRms = (db: number) => Math.pow(10, db / 20);
function atLevel(x: Float32Array, db: number) {
  let ms = 0;
  for (const v of x) ms += v * v;
  const g = dbToRms(db) / Math.sqrt(ms / x.length);
  return x.map((v) => v * g);
}
const SPEECH = atLevel(wav("tests/fixtures/speech-16k.wav"), -20); // typical close-talk level after AGC

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** Steady broadband noise (fan, traffic hiss). */
const hiss = (sec: number, db: number) => atLevel(new Float32Array(sec * R).map(() => rnd()), db);
/** Steady machine noise: engine/pump harmonics (30 Hz family) plus a little broadband. */
function machine(sec: number, db: number) {
  const a = new Float32Array(sec * R);
  for (let i = 0; i < a.length; i++) {
    let v = 0;
    for (let h = 1; h < 70; h++) v += Math.sin((2 * Math.PI * 30 * h * i) / R + h) / h;
    a[i] = v + rnd() * 0.3;
  }
  return atLevel(a, db);
}
/** Steady tonal whine (compressor, dispenser pump motor): strong harmonic, not flat at all. */
function whine(sec: number, db: number) {
  const a = new Float32Array(sec * R);
  for (let i = 0; i < a.length; i++) a[i] = Math.sin((2 * Math.PI * 800 * i) / R) + 0.5 * Math.sin((2 * Math.PI * 1600 * i) / R);
  return atLevel(a, db);
}
const mix = (...xs: Float32Array[]) => {
  const n = Math.max(...xs.map((x) => x.length));
  const o = new Float32Array(n);
  for (const x of xs) for (let i = 0; i < x.length; i++) o[i] += x[i];
  return o;
};
const seq = (...xs: Float32Array[]) => {
  const o = new Float32Array(xs.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of xs) {
    o.set(x, p);
    p += x.length;
  }
  return o;
};
/** Place speech at `atSec` inside a noise bed. */
const speechIn = (bed: Float32Array, atSec: number) => {
  const o = bed.slice();
  const s = Math.floor(atSec * R);
  for (let i = 0; i < SPEECH.length && s + i < o.length; i++) o[s + i] += SPEECH[i];
  return o;
};
function run(audio: Float32Array, setup?: (g: VoiceGate) => void) {
  const chunks: Float32Array[] = [];
  let noisyAt = -1;
  let frames = 0;
  const g = new VoiceGate(R, { onChunk: (c) => chunks.push(c), onNoisy: () => noisyAt < 0 && (noisyAt = (frames * F) / R) });
  setup?.(g);
  for (let i = 0; i + F <= audio.length; i += F) {
    frames++;
    g.push(audio.subarray(i, i + F));
  }
  return { chunks, noisyAt, secs: chunks.map((c) => c.length / R), g };
}

describe("voice activity detection (change 4)", () => {
  it("quiet room: the sentence is sent as one chunk", () => {
    const r = run(speechIn(hiss(6, -60), 1));
    expect(r.chunks).toHaveLength(1);
    expect(r.secs[0]).toBeGreaterThan(2.5);
    expect(r.secs[0]).toBeLessThan(4.5);
    expect(r.noisyAt).toBe(-1);
  });

  it("steady hiss alone is never sent", () => {
    expect(run(hiss(10, -30)).chunks).toHaveLength(0);
  });

  it("steady machine noise alone is never sent", () => {
    expect(run(machine(10, -30)).chunks).toHaveLength(0);
  });

  it("a loud steady tonal whine is not sent (rejected for not fluctuating like speech)", () => {
    expect(run(seq(hiss(1, -60), whine(10, -25))).chunks).toHaveLength(0);
  });

  it("speech over machine noise at 15 dB SNR is still sent", () => {
    const r = run(speechIn(machine(8, -35), 4));
    expect(r.chunks).toHaveLength(1);
    expect(r.secs[0]).toBeGreaterThan(2.5);
  });

  it("speech over a steady whine is sent", () => {
    const r = run(speechIn(seq(hiss(1, -60), whine(9, -35)), 5));
    expect(r.chunks.length).toBeGreaterThanOrEqual(1);
  });

  // The threshold applies to the speech band (300-3400 Hz). White hiss at -25 dBFS overall is about
  // -29 dBFS in that band; hiss at -40 overall is about -44.
  it("noise floor above the threshold for 3 s triggers the too-noisy warning", () => {
    const r = run(hiss(15, -25));
    expect(r.g.floorDb).toBeGreaterThan(NOISY_DB);
    expect(r.noisyAt).toBeGreaterThan(3);
    expect(r.noisyAt).toBeLessThan(4);
  });

  it("noise below the threshold does not warn", () => {
    const r = run(hiss(15, -40));
    expect(r.g.floorDb).toBeLessThan(NOISY_DB);
    expect(r.noisyAt).toBe(-1);
  });

  it("speech itself does not count as noise", () => {
    const r = run(seq(speechIn(hiss(4, -60), 0.2), speechIn(hiss(4, -60), 0.2), speechIn(hiss(4, -60), 0.2)));
    expect(r.noisyAt).toBe(-1);
  });

  it("speech over hiss at 15 dB SNR in the speech band is still sent", () => {
    const r = run(speechIn(hiss(8, -32), 4)); // band ~ -36, speech ~ -21
    expect(r.chunks).toHaveLength(1);
  });

  it("hold-to-talk sends exactly what was held, even in heavy noise", () => {
    const audio = speechIn(machine(6, -28), 2);
    const chunks: Float32Array[] = [];
    const g = new VoiceGate(R, { onChunk: (c) => chunks.push(c) });
    g.mode = "hold";
    for (let i = 0; i + F <= audio.length; i += F) {
      const t = i / R;
      if (t >= 1.8 && !g.held && t < 5) g.held = true;
      if (t >= 5 && g.held) g.held = false;
      g.push(audio.subarray(i, i + F));
    }
    expect(chunks).toHaveLength(1);
    expect(chunks[0].length / R).toBeGreaterThan(3);
    expect(chunks[0].length / R).toBeLessThan(3.6);
  });

  it("in hold mode nothing is sent without holding", () => {
    expect(run(speechIn(hiss(6, -60), 1), (g) => (g.mode = "hold")).chunks).toHaveLength(0);
  });
});
