"use client";
// Continuous mic. Raw PCM goes through the VoiceGate (lib/vad.ts), which cuts one chunk per pause;
// each chunk is sent as 16 kHz mono WAV (Sarvam rejects the WebM/Opus that phone browsers record).

import { Level, VoiceGate } from "./vad";

const TARGET_RATE = 16000;
const FRAME = 2048; // ~43 ms at 48 kHz

export class ChunkRecorder {
  private stream?: MediaStream;
  private ctx?: AudioContext;
  private node?: ScriptProcessorNode;
  private gate?: VoiceGate;
  private stopped = false;
  private _paused = false;
  private _mode: "auto" | "hold" = "auto";

  constructor(
    private onChunk: (b: Blob) => void,
    private onTalking?: (talking: boolean) => void,
    private hooks: { onLevel?: (l: Level) => void; onNoisy?: () => void } = {},
  ) {}

  /** "auto": voice activity detection. "hold": only while the mic button is held. */
  get mode() {
    return this._mode;
  }
  set mode(m: "auto" | "hold") {
    this._mode = m;
    if (this.gate) this.gate.mode = m;
  }
  set held(h: boolean) {
    if (this.gate) this.gate.held = h;
  }

  /** True while Alavu is speaking: the mic ignores everything it hears. */
  get paused() {
    return this._paused;
  }
  set paused(p: boolean) {
    this._paused = p;
    if (this.gate) this.gate.paused = p;
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    if (this.stopped) return this.release();
    const ctx = (this.ctx = new AudioContext());
    if (ctx.state === "suspended") await ctx.resume();
    const rate = ctx.sampleRate;
    this.gate = new VoiceGate(rate, {
      onChunk: (samples) => {
        if (!this.stopped) this.onChunk(encodeWav(downsample(samples, rate, TARGET_RATE), TARGET_RATE));
      },
      onSpeaking: (t) => this.onTalking?.(t),
      onLevel: (l) => this.hooks.onLevel?.(l),
      onNoisy: () => this.hooks.onNoisy?.(),
    });
    this.gate.paused = this._paused;
    this.gate.mode = this._mode;
    const src = ctx.createMediaStreamSource(this.stream);
    const node = (this.node = ctx.createScriptProcessor(FRAME, 1, 1));
    const mute = ctx.createGain();
    mute.gain.value = 0; // the processor must reach the destination to run; keep it silent
    src.connect(node);
    node.connect(mute).connect(ctx.destination);
    node.onaudioprocess = (e) => this.gate?.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  }

  /** Mic off: stop at once and throw away any audio not yet sent. */
  stop() {
    this.stopped = true;
    this.gate?.stop();
    this.release();
  }

  private release() {
    if (this.node) this.node.onaudioprocess = null;
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
  }
}

// Average-based downsampling (acts as a crude low-pass filter).
export function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from <= to) return input;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = start; j < end; j++) s += input[j];
    out[i] = s / Math.max(1, end - start);
  }
  return out;
}

export function encodeWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
