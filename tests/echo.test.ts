import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { VoiceGate } from "@/lib/vad";

// Mic gate tests use a real speech recording (16 kHz) for the tailor and a loud tone for Alavu's voice.
const RATE = 16000;
const FRAME = 512;
function wav(p: string) {
  const b = readFileSync(p);
  const n = (b.length - 44) / 2;
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = b.readInt16LE(44 + i * 2) / 32768;
  return a;
}
const SPEECH = (() => {
  const x = wav("tests/fixtures/speech-16k.wav");
  let ms = 0;
  for (const v of x) ms += v * v;
  const g = 0.1 / Math.sqrt(ms / x.length); // -20 dBFS
  return x.map((v) => v * g);
})();
let seed = 7;
const quiet = (ms: number) => new Float32Array(Math.round((ms / 1000) * RATE)).map(() => (((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1) * 0.001);
const tone = (ms: number, amp: number) => new Float32Array(Math.round((ms / 1000) * RATE)).map((_, i) => amp * Math.sin((2 * Math.PI * 600 * i) / RATE) * (1 + 0.8 * Math.sin((2 * Math.PI * 4 * i) / RATE)));
const feed = (g: VoiceGate, a: Float32Array) => {
  for (let i = 0; i + FRAME <= a.length; i += FRAME) g.push(a.subarray(i, i + FRAME));
};
const maxAbs = (a: Float32Array) => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

describe("mic ignores Alavu's own voice (bug 2)", () => {
  it("speech then silence gives one chunk", () => {
    const chunks: Float32Array[] = [];
    const g = new VoiceGate(RATE, { onChunk: (c) => chunks.push(c) });
    feed(g, quiet(1000));
    feed(g, SPEECH);
    feed(g, quiet(1500));
    expect(chunks).toHaveLength(1);
  });

  it("nothing heard while paused is sent, not even as pre-roll", () => {
    const chunks: Float32Array[] = [];
    const g = new VoiceGate(RATE, { onChunk: (c) => chunks.push(c) });
    feed(g, quiet(500));
    g.paused = true;
    feed(g, tone(2000, 0.9)); // Alavu speaking through the speaker (would pass as speech if not paused)
    g.paused = false;
    expect(chunks).toHaveLength(0);
    feed(g, quiet(300));
    feed(g, SPEECH); // tailor speaks
    feed(g, quiet(1500));
    expect(chunks).toHaveLength(1);
    // the pre-roll at the start of the chunk is quiet room audio, not the 0.9 "Alavu" tone heard while paused
    expect(maxAbs(chunks[0].subarray(0, RATE * 0.2))).toBeLessThan(0.05);
  });

  it("the same Alavu audio is sent if not paused (so the test above is meaningful)", () => {
    const chunks: Float32Array[] = [];
    const g = new VoiceGate(RATE, { onChunk: (c) => chunks.push(c) });
    feed(g, quiet(500));
    feed(g, tone(2000, 0.9));
    feed(g, quiet(1500));
    expect(chunks).toHaveLength(1);
  });

  it("pausing mid-chunk discards that chunk", () => {
    const chunks: Float32Array[] = [];
    const g = new VoiceGate(RATE, { onChunk: (c) => chunks.push(c) });
    feed(g, quiet(300));
    feed(g, SPEECH.subarray(0, RATE * 2));
    g.paused = true;
    feed(g, quiet(1500));
    g.paused = false;
    feed(g, quiet(1500));
    expect(chunks).toHaveLength(0);
  });

  it("stop() discards the unfinished chunk and ignores later audio", () => {
    const chunks: Float32Array[] = [];
    const g = new VoiceGate(RATE, { onChunk: (c) => chunks.push(c) });
    feed(g, quiet(300));
    feed(g, SPEECH.subarray(0, RATE * 2));
    g.stop();
    feed(g, quiet(1500));
    feed(g, SPEECH);
    feed(g, quiet(1500));
    expect(chunks).toHaveLength(0);
  });
});

describe("one voice at a time (bug 2)", () => {
  let played: string[];
  let playing: { src: string; paused: boolean }[];
  beforeEach(() => {
    vi.resetModules();
    played = [];
    playing = [];
    class FakeAudio {
      src: string;
      paused = false;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(src: string) {
        this.src = src;
      }
      play() {
        played.push(this.src);
        playing.push(this);
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
    }
    const synth = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] };
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("window", { speechSynthesis: synth });
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
  });

  it("a newer reply cancels one that is still loading, so they never overlap", async () => {
    let releaseFirst!: () => void;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            releaseFirst = () => res({ ok: true, json: async () => ({ audio: "AAA", mime: "audio/mpeg" }) });
          }),
      )
      .mockImplementationOnce(async () => ({ ok: true, json: async () => ({ audio: "BBB", mime: "audio/mpeg" }) }));
    vi.stubGlobal("fetch", fetchMock);
    const { speak } = await import("@/lib/speak");
    const first = speak("Idhu endha alavu?", true);
    const second = speak("Delivery date enna?", true);
    await new Promise((r) => setTimeout(r, 0));
    releaseFirst();
    await first; // resolves without playing
    expect(played).toEqual(["data:audio/mpeg;base64,BBB"]);
    void second;
  });

  it("a new reply stops the one playing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ audio: "X", mime: "audio/mpeg" }) })));
    const { speak } = await import("@/lib/speak");
    const a = speak("one", true);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(playing).toHaveLength(1);
    void speak("two", true);
    await a; // cancelled reply's promise resolves
    expect(playing[0].paused).toBe(true);
  });

  it("the browser voice is not used when the server voice works", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ audio: "X", mime: "audio/mpeg" }) })));
    const { speak } = await import("@/lib/speak");
    void speak("one", true);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect((globalThis as any).speechSynthesis.speak).not.toHaveBeenCalled();
  });
});
