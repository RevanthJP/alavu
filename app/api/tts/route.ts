import { realKey } from "@/lib/keys";
import { sarvamFailure } from "@/lib/fallback";
import { NextRequest, NextResponse } from "next/server";

import { toSpoken } from "@/lib/spoken";

// Sarvam text-to-speech. Tamil words are sent in Tamil script and English words in English letters
// (see lib/spoken.ts), so each is pronounced in its own language. The client falls back to the browser voice if this fails.

const SARVAM = "https://api.sarvam.ai";

export async function POST(req: NextRequest) {
  const key = realKey(process.env.SARVAM_API_KEY);
  if (!key) return NextResponse.json({ error: "TTS not configured" }, { status: 501 });
  const { text } = await req.json().catch(() => ({ text: "" }));
  const t = String(text ?? "").slice(0, 500);
  if (!t) return NextResponse.json({ error: "no text" }, { status: 400 });
  const spoken = toSpoken(t);
  const r = await fetch(`${SARVAM}/text-to-speech`, {
    method: "POST",
    headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      text: spoken,
      target_language_code: "ta-IN", // also makes amounts come out in Tamil (500 -> ainooru), as the user chose; en-IN would say "five hundred"
      model: process.env.SARVAM_TTS_MODEL || "bulbul:v3",
      speaker: process.env.SARVAM_TTS_SPEAKER || "kavitha",
      output_audio_codec: "mp3",
    }),
  });
  if (!r.ok) {
    const f = sarvamFailure("TTS", r.status, await r.text());
    return NextResponse.json(f.body, { status: f.status });
  }
  const data = await r.json();
  return NextResponse.json({ audio: (data.audios ?? []).join(""), mime: "audio/mpeg", spoken });
}
