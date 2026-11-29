// Sarvam speech-to-text settings, shared by /api/stt and the voice test, so both call Sarvam the same way.
export const STT_KEYTERMS = ["chest", "waist", "shoulder", "sleeve", "armhole", "arai", "kaal", "mukkal", "mudinjichu", "illa", "blouse", "advance", "total", "delivery"];

export function sttForm(env: Record<string, string | undefined>) {
  return {
    model: env.SARVAM_STT_MODEL || "saaras:v4",
    mode: env.SARVAM_STT_MODE || "translit",
    language_code: "ta-IN",
    keyterms: JSON.stringify(STT_KEYTERMS),
  };
}
