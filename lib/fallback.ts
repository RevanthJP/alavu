// Sarvam out of credit (402) or rate limited (429): the app drops to Chrome's built-in speech and the
// browser voice for the rest of the visit, with a small "Basic speech mode" note, instead of an error.

export type SpeechMode = "sarvam" | "browser" | "none";

/** Sarvam statuses that mean "use the free fallback", not "something is broken". */
export function isQuotaStatus(status: number): boolean {
  return status === 402 || status === 429;
}

/** JSON body and HTTP status the API routes return when Sarvam fails. */
export function sarvamFailure(kind: "STT" | "TTS", status: number, detail: string): { body: Record<string, unknown>; status: number } {
  if (isQuotaStatus(status)) return { body: { fallback: true, reason: status === 402 ? "credits" : "rate" }, status: 503 };
  return { body: { error: `Sarvam ${kind} ${status}: ${detail.slice(0, 300)}` }, status: 502 };
}

/** Which speech-to-text the mic uses. Once Sarvam has said 402/429 it stays on the free engine. */
export function speechModeFor(o: { sarvamKey: boolean; sarvamDown: boolean; browserSpeech: boolean }): SpeechMode {
  if (o.sarvamKey && !o.sarvamDown) return "sarvam";
  return o.browserSpeech ? "browser" : "none";
}
