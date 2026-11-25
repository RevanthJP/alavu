"use client";
// A short two-note beep when the mic starts listening (no speech). Tonal and brief, so the voice gate never sends it.
let ctx: AudioContext | null = null;

export function beep(): Promise<void> {
  try {
    ctx ??= new AudioContext();
    const c = ctx;
    if (c.state === "suspended") void c.resume();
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
