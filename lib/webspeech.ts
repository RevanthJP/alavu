"use client";
// No-key fallback: Chrome's built-in speech recognition (Web Speech API) with lang "ta-IN".
// Same contract as ChunkRecorder (paused / mode / held / stop), so the app treats both alike:
// it is paused (aborted) while Alavu speaks, and stop() drops anything not yet delivered.
// Chrome sends the audio to Google's servers, so it needs internet; it writes Tamil script,
// which lib/tamil.ts turns into the romanised words the parser understands.

type Rec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
};

function ctor(): (new () => Rec) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function webSpeechSupported(): boolean {
  return !!ctor();
}

export class BrowserRecognizer {
  private rec?: Rec;
  private stopped = false;
  private _paused = false;
  private running = false;
  /** Not used by the browser recogniser (no raw audio to gate); kept so the app can treat both alike. */
  mode: "auto" | "hold" = "auto";
  held = false;

  constructor(
    private onText: (text: string, confidence?: number) => void,
    private onTalking?: (talking: boolean) => void,
    private onFail?: (error: string) => void,
  ) {}

  get paused() {
    return this._paused;
  }
  /** While Alavu speaks the recogniser is aborted (so it can't hear the reply), then restarted. */
  set paused(p: boolean) {
    this._paused = p;
    if (p) this.halt();
    else this.kick();
  }

  start(): Promise<void> {
    const C = ctor();
    if (!C) return Promise.reject(new Error("unsupported"));
    return new Promise((resolve, reject) => {
      const rec = (this.rec = new C());
      rec.lang = "ta-IN";
      rec.continuous = true;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      let first = true;
      rec.onstart = () => {
        this.running = true;
        if (first) {
          first = false;
          resolve();
        }
      };
      rec.onresult = (e) => {
        if (this.stopped || this._paused) return;
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal && r[0]?.transcript.trim()) this.onText(r[0].transcript.trim(), r[0].confidence || undefined);
        }
      };
      rec.onspeechstart = () => this.onTalking?.(true);
      rec.onspeechend = () => this.onTalking?.(false);
      rec.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        if (first) {
          first = false;
          reject(new Error(e.error));
        }
        if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "network") {
          this.stopped = true;
          this.onFail?.(e.error);
        }
      };
      // Chrome ends a session after a pause in speech; keep listening until the mic is turned off.
      rec.onend = () => {
        this.running = false;
        this.onTalking?.(false);
        this.kick();
      };
      if (!this._paused) rec.start();
      else resolve();
    });
  }

  private kick() {
    if (this.stopped || this._paused || this.running || !this.rec) return;
    try {
      this.rec.start();
    } catch {
      /* already starting */
    }
  }

  private halt() {
    if (!this.rec || !this.running) return;
    try {
      this.rec.abort();
    } catch {
      /* not running */
    }
  }

  /** Mic off: stop at once; anything not yet recognised is dropped. */
  stop() {
    this.stopped = true;
    if (this.rec) {
      this.rec.onresult = null;
      this.rec.onend = null;
      try {
        this.rec.abort();
      } catch {
        /* not running */
      }
    }
  }
}
