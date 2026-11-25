// Voice gate: decides which mic audio becomes a speech chunk for speech-to-text.
// Pure (no Web Audio), so it is tested with recorded speech and synthetic machine noise.
//
// Echo rules (bug 2):
// - While `paused` (Alavu is speaking) every frame is ignored: nothing recorded, pre-roll cleared,
//   noise floor not updated. Pausing mid-chunk discards that chunk (it would contain our own voice).
// - `stop()` discards everything; no chunk is emitted after it.
//
// Voice activity detection (change 4). Per ~43 ms frame we measure, in the speech band 300-3400 Hz:
// - level: band power in dBFS, compared with a running noise floor;
// - spectral flatness: voiced speech has harmonics (low flatness), hiss/fan/road noise is flat (high);
// The noise floor is the quietest frame level of the last 2 s (minimum statistics): speech always has
// short gaps, so the minimum follows the background even while someone is talking.
// A frame is "speech" if it is >= 12 dB above the floor and not flat. A chunk is only sent if it has
// >= 200 ms of speech frames AND its level fluctuates like syllables do; steady machine noise
// (generator, pump, engine hum) is rejected even when it is loud and tonal.

export interface GateOptions {
  endSilenceMs?: number; // silence that ends a chunk
  maxChunkMs?: number; // longest chunk
  prerollMs?: number; // kept from just before speech starts, so the first syllable is not clipped
  minChunkMs?: number; // shortest chunk worth sending
  /** Noise floor (dBFS, speech band) above which it is "too noisy". See NOISY_DB. */
  noisyDb?: number;
  /** How long the floor must stay above noisyDb before warning. */
  noisyForMs?: number;
}

export interface Level {
  /** Current speech-band level, dBFS. */
  levelDb: number;
  /** Background noise floor, dBFS. */
  floorDb: number;
  speech: boolean;
}

export interface GateEvents {
  onChunk: (samples: Float32Array) => void;
  onSpeaking?: (speaking: boolean) => void;
  onLevel?: (l: Level) => void;
  /** Floor stayed above the noisy threshold: suggest moving closer / hold-to-talk. */
  onNoisy?: () => void;
}

/**
 * Too-noisy threshold, dBFS of the speech-band noise floor after the browser's noise suppression and
 * automatic gain control. How it was chosen (an estimate to be calibrated on real phones):
 * - With AGC on, speech from a phone held at normal distance lands around -20 dBFS (the recorded
 *   test sentence normalised the same way is -20 dBFS).
 * - Speech-to-text accuracy drops sharply below roughly 15 dB signal-to-noise. Speech at -20 over a
 *   floor of -35 is 15 dB SNR, so above -35 recognition is unreliable and the tailor should move the
 *   phone closer (each halving of distance gives ~+6 dB of speech, so close talking restores SNR).
 * - A quiet room after suppression measures about -60 to -50; a shop with a fan or traffic outside
 *   about -50 to -42. -35 is far enough above those not to nag in a normal shop.
 * The noise meter shows the live floor so this can be checked at a real petrol station.
 */
export const NOISY_DB = -35;

const SPEECH_MARGIN_DB = 12; // frame must be this far above the floor
const FLOOR_WINDOW_MS = 2000;
const MIN_SPEECH_DB = -50; // and at least this loud
const MAX_FLATNESS = 0.45; // voiced speech ~0.05-0.3; white noise ~0.55
const MIN_VOICED_MS = 200;
const MIN_FLUCTUATION = 0.5; // coefficient of variation of frame power within a chunk
const BAND_LO = 300;
const BAND_HI = 3400;

export function rmsDb(frame: Float32Array): number {
  let sum = 0;
  for (const x of frame) sum += x * x;
  return 10 * Math.log10(sum / Math.max(1, frame.length) + 1e-12);
}

export interface FrameFeatures {
  levelDb: number;
  flatness: number;
  power: number;
}

/** Speech-band level and spectral flatness of one frame. Frame length must be a power of two. */
export function analyse(frame: Float32Array, rate: number): FrameFeatures {
  const n = frame.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  let meanSq = 0;
  for (let i = 0; i < n; i++) {
    meanSq += frame[i] * frame[i];
    re[i] = frame[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))); // Hann window
  }
  meanSq /= n;
  fft(re, im);
  const lo = Math.max(1, Math.floor((BAND_LO * n) / rate));
  const hi = Math.min(n / 2 - 1, Math.ceil((BAND_HI * n) / rate));
  let all = 0;
  let band = 0;
  let logSum = 0;
  for (let k = 1; k < n / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    all += p;
    if (k >= lo && k <= hi) {
      band += p;
      logSum += Math.log(p + 1e-20);
    }
  }
  const bins = hi - lo + 1;
  const power = meanSq * (all > 0 ? band / all : 0);
  const flatness = band > 0 ? Math.exp(logSum / bins) / (band / bins) : 1;
  return { levelDb: 10 * Math.log10(power + 1e-12), flatness, power };
}

/** In-place iterative radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

export class VoiceGate {
  private readonly o: Required<GateOptions>;
  private _paused = false;
  private stopped = false;
  private speaking = false;
  private preroll: Float32Array[] = [];
  private parts: Float32Array[] = [];
  private powers: number[] = [];
  private voicedMs = 0;
  private silentMs = 0;
  private chunkMs = 0;
  private speechRun = 0;
  private noisyMs = 0;
  private quietMs = 0;
  private warned = false;
  private recent: number[] = []; // frame levels in the floor window
  /** Noise floor estimate, dBFS (speech band). */
  floorDb = -60;
  /** "auto": voice activity detection cuts chunks. "hold": only audio while `held` is sent. */
  mode: "auto" | "hold" = "auto";
  private _held = false;

  constructor(private rate: number, private ev: GateEvents, opts: GateOptions = {}) {
    this.o = { endSilenceMs: 900, maxChunkMs: 15000, prerollMs: 300, minChunkMs: 400, noisyDb: NOISY_DB, noisyForMs: 3000, ...opts };
  }

  get paused() {
    return this._paused;
  }
  set paused(p: boolean) {
    if (p && !this._paused) this.reset(); // Alavu starts talking: drop half-recorded audio and pre-roll
    this._paused = p;
  }

  /** Hold-to-talk: pressing starts a chunk, releasing sends it (no voice-activity filtering). */
  get held() {
    return this._held;
  }
  set held(h: boolean) {
    if (this.stopped || h === this._held) return;
    this._held = h;
    if (h) {
      this.speaking = true;
      this.parts = [...this.preroll];
      this.preroll = [];
      this.chunkMs = 0;
      this.ev.onSpeaking?.(true);
    } else if (this.speaking) {
      const parts = this.parts;
      this.reset();
      this.emit(parts);
    }
  }

  /** Feed one frame of mono samples (length a power of two). */
  push(frame: Float32Array) {
    if (this.stopped || this._paused) return;
    const frameMs = (frame.length / this.rate) * 1000;
    const f = analyse(frame, this.rate);
    this.trackFloor(f.levelDb, frameMs);
    const speech = f.levelDb > this.floorDb + SPEECH_MARGIN_DB && f.levelDb > MIN_SPEECH_DB && f.flatness < MAX_FLATNESS;
    this.ev.onLevel?.({ levelDb: f.levelDb, floorDb: this.floorDb, speech });

    if (this.mode === "hold") {
      if (this._held) {
        this.parts.push(frame);
        this.chunkMs += frameMs;
        if (this.chunkMs >= this.o.maxChunkMs) {
          const parts = this.parts;
          this.parts = [];
          this.chunkMs = 0;
          this.emit(parts);
        }
      } else {
        this.keepPreroll(frame, frameMs);
      }
      return;
    }

    if (!this.speaking) {
      this.keepPreroll(frame, frameMs);
      this.speechRun = speech ? this.speechRun + 1 : 0;
      if (this.speechRun >= 2) this.begin();
      return;
    }
    this.parts.push(frame);
    this.powers.push(f.power);
    this.chunkMs += frameMs;
    if (speech) {
      this.voicedMs += frameMs;
      this.silentMs = 0;
    } else {
      this.silentMs += frameMs;
    }
    if (this.silentMs >= this.o.endSilenceMs || this.chunkMs >= this.o.maxChunkMs) this.end();
  }

  /** Stop for good. Anything not yet sent is discarded. */
  stop() {
    this.stopped = true;
    this.reset();
  }

  private keepPreroll(frame: Float32Array, frameMs: number) {
    this.preroll.push(frame);
    const keep = Math.ceil(this.o.prerollMs / frameMs);
    while (this.preroll.length > keep) this.preroll.shift();
  }

  /** Noise floor = quietest frame of the last 2 s. */
  private trackFloor(levelDb: number, frameMs: number) {
    this.recent.push(levelDb);
    const keep = Math.ceil(FLOOR_WINDOW_MS / frameMs);
    while (this.recent.length > keep) this.recent.shift();
    this.floorDb = Math.min(...this.recent);
    if (this.floorDb > this.o.noisyDb) {
      this.noisyMs += frameMs;
      this.quietMs = 0;
      if (this.noisyMs >= this.o.noisyForMs && !this.warned) {
        this.warned = true;
        this.ev.onNoisy?.();
      }
    } else {
      this.noisyMs = 0;
      // re-arm the warning once it has been clearly quieter for a while
      if (this.floorDb < this.o.noisyDb - 5 && (this.quietMs += frameMs) >= this.o.noisyForMs) this.warned = false;
    }
  }

  private begin() {
    this.speaking = true;
    this.silentMs = 0;
    this.chunkMs = 0;
    this.voicedMs = 0;
    this.powers = [];
    this.parts = [...this.preroll];
    this.preroll = [];
    this.ev.onSpeaking?.(true);
  }

  private end() {
    const parts = this.parts;
    const powers = this.powers;
    const voicedMs = this.voicedMs;
    this.speaking = false;
    this.parts = [];
    this.powers = [];
    this.speechRun = 0;
    this.ev.onSpeaking?.(false);
    if (voicedMs < MIN_VOICED_MS || fluctuation(powers) < MIN_FLUCTUATION) return; // a click, or steady machine noise
    this.emit(parts);
  }

  private emit(parts: Float32Array[]) {
    const samples = concat(parts);
    if ((samples.length / this.rate) * 1000 < this.o.minChunkMs) return;
    this.ev.onChunk(samples);
  }

  private reset() {
    if (this.speaking) this.ev.onSpeaking?.(false);
    this.speaking = false;
    this._held = false;
    this.parts = [];
    this.powers = [];
    this.preroll = [];
    this.silentMs = 0;
    this.chunkMs = 0;
    this.voicedMs = 0;
    this.speechRun = 0;
  }
}

/** Coefficient of variation (std / mean) of frame powers. */
export function fluctuation(powers: number[]): number {
  if (powers.length < 2) return 0;
  const mean = powers.reduce((a, b) => a + b, 0) / powers.length;
  const v = powers.reduce((a, b) => a + (b - mean) ** 2, 0) / powers.length;
  return mean > 0 ? Math.sqrt(v) / mean : 0;
}

export function concat(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
