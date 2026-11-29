import { realKey } from "@/lib/keys";
import { sarvamFailure } from "@/lib/fallback";
import { NextRequest, NextResponse } from "next/server";

// Sarvam speech-to-text (REST). Docs read 2026-11-24: POST /speech-to-text, header api-subscription-key,
// multipart file/model/mode/language_code, response { transcript }. No confidence field is returned.
export async function POST(req: NextRequest) {
  const key = realKey(process.env.SARVAM_API_KEY);
  if (!key) return NextResponse.json({ error: "Speech not configured" }, { status: 501 });
  const form = await req.formData();
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return NextResponse.json({ transcript: "" });
  if (audio.size > 5_000_000) return NextResponse.json({ error: "audio too large" }, { status: 413 });

  const out = new FormData();
  const ext = /mpeg|mp3/.test(audio.type) ? "mp3" : /wav/.test(audio.type) ? "wav" : /ogg/.test(audio.type) ? "ogg" : /mp4|m4a|aac/.test(audio.type) ? "m4a" : "webm";
  out.append("file", audio, `chunk.${ext}`);
  out.append("model", process.env.SARVAM_STT_MODEL || "saaras:v4");
  out.append("mode", process.env.SARVAM_STT_MODE || "translit");
  out.append("language_code", "ta-IN");
  out.append(
    "keyterms",
    JSON.stringify(["chest", "waist", "shoulder", "sleeve", "armhole", "arai", "kaal", "mukkal", "mudinjichu", "illa", "blouse", "advance", "total", "delivery"]),
  );
  const r = await fetch("https://api.sarvam.ai/speech-to-text", {
    method: "POST",
    headers: { "api-subscription-key": key },
    body: out,
  });
  if (!r.ok) {
    const f = sarvamFailure("STT", r.status, await r.text());
    return NextResponse.json(f.body, { status: f.status });
  }
  const data = await r.json();
  return NextResponse.json({ transcript: String(data.transcript ?? "") });
}
