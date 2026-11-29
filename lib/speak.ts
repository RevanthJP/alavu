"use client";
// Spoken replies. Exactly one voice at a time: Sarvam TTS when configured, otherwise the browser's
// Tamil voice, never both. Each new reply cancels the one still playing (or still loading).
import { toSpoken } from "./spoken";

let seq = 0;
/** Set once Sarvam says it is out of credit or rate limited (402/429): the browser voice is used from then on. */
let serverVoiceDown = false;
let onDown: (() => void) | null = null;
export function onServerVoiceDown(fn: (() => void) | null) {
  onDown = fn;
}
let current: HTMLAudioElement | null = null;
let finishCurrent: (() => void) | null = null;

/** Silence whatever is playing now. The cancelled reply's speak() promise resolves. */
export function stopSpeaking() {
  seq++;
  if (current) {
    current.onended = current.onerror = null;
    current.pause();
    current.src = "";
    current = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  finishCurrent?.();
  finishCurrent = null;
}

/** Speak a reply. Resolves when it has finished playing or was cancelled by a newer reply. */
export async function speak(text: string, useServer: boolean): Promise<void> {
  stopSpeaking();
  if (!text) return;
  const my = seq;
  if (useServer && !serverVoiceDown && navigator.onLine) {
    try {
      const r = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      if (my !== seq) return; // a newer reply took over while this one was loading
      if (r.status === 503) {
        const j = await r.json().catch(() => ({}));
        if (j.fallback) {
          serverVoiceDown = true;
          onDown?.();
        }
      } else if (r.ok) {
        const { audio, mime } = await r.json();
        if (my !== seq) return;
        if (audio) {
          await play(new Audio(`data:${mime};base64,${audio}`));
          return;
        }
      }
    } catch {
      /* fall through to the browser voice */
    }
    if (my !== seq) return;
  }
  if (!("speechSynthesis" in window)) return;
  await new Promise<void>((res) => {
    finishCurrent = res;
    const u = new SpeechSynthesisUtterance(toSpoken(text));
    u.lang = "ta-IN";
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith("ta"));
    if (v) u.voice = v;
    u.onend = () => res();
    u.onerror = () => res();
    speechSynthesis.speak(u);
    setTimeout(res, 8000);
  });
}

function play(a: HTMLAudioElement): Promise<void> {
  current = a;
  return new Promise<void>((res) => {
    finishCurrent = res;
    a.onended = () => res();
    a.onerror = () => res();
    a.play().catch(() => res());
  });
}
