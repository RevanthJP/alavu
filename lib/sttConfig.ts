// Sarvam speech-to-text settings, shared by /api/stt and the voice test, so both call Sarvam the same way.
import { KEYTERMS } from "./lang";

export const STT_KEYTERMS = KEYTERMS; // from the language packs

export function sttForm(env: Record<string, string | undefined>) {
  return {
    model: env.SARVAM_STT_MODEL || "saaras:v4",
    mode: env.SARVAM_STT_MODE || "translit",
    language_code: "ta-IN",
    keyterms: JSON.stringify(STT_KEYTERMS),
  };
}
