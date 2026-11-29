"use client";
// Short sounds generated in code (Web Audio), no audio files:
// - beep(): two-note rising beep when the mic starts listening (unchanged)
// - earcon("tick"): a soft single click when a value is captured
// - earcon("check"): a two-note falling sound when a field needs checking
// - earcon("chime"): a three-note chime when the order is saved
// All are tonal and brief, so the voice gate never sends them as speech.
import type { Earcon } from "./feedback";

let ctx: AudioContext | null = null;
function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** One soft note: sine/triangle with a quick attack and exponential decay. */
function note(c: AudioContext, freq: number, start: number, dur: number, peak: number, type: OscillatorType = "sine") {
  const g = c.createGain();
  g.connect(c.destination);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  o.connect(g);
  o.start(start);
  o.stop(start + dur + 0.02);
}

export function beep(): Promise<void> {
  try {
    const c = audio();
    const t = c.currentTime;
    const g = c.createGain();
    g.connect(c.destination);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(880, t);
    o.frequency.setValueAtTime(1320, t + 0.08);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.2);
    return new Promise((r) => setTimeout(r, 220));
  } catch {
    return Promise.resolve();
  }
}

/** Plays an earcon; resolves when it has finished (so a spoken reply can follow without overlap). */
export function earcon(kind: Earcon): Promise<void> {
  try {
    const c = audio();
    const t = c.currentTime + 0.01;
    if (kind === "tick") {
      note(c, 1568, t, 0.07, 0.12); // G6, very short
      return wait(90);
    }
    if (kind === "check") {
      note(c, 740, t, 0.16, 0.14, "triangle"); // F#5 then D5: falling, "hm?"
      note(c, 587, t + 0.17, 0.22, 0.14, "triangle");
      return wait(420);
    }
    note(c, 1047, t, 0.5, 0.1); // C6 E6 G6, soft arpeggio
    note(c, 1319, t + 0.12, 0.5, 0.09);
    note(c, 1568, t + 0.24, 0.7, 0.08);
    return wait(950);
  } catch {
    return Promise.resolve();
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
