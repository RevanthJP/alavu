import { realKey } from "@/lib/keys";
import { sarvamFailure } from "@/lib/fallback";
import { sttForm } from "@/lib/sttConfig";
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
  // The accuracy test may ask for another Sarvam mode for the same audio ("codemix", "transcribe"); only these.
  const mode = String(form.get("mode") ?? "");
  const cfg = { ...sttForm(process.env), ...(["translit", "codemix", "transcribe"].includes(mode) ? { mode } : {}) };
  for (const [k, v] of Object.entries(cfg)) out.append(k, v);
  const t0 = performance.now();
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
  return NextResponse.json({ transcript: String(data.transcript ?? ""), ms: Math.round(performance.now() - t0) });
}
