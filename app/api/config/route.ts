import { realKey } from "@/lib/keys";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({
    stt: !!realKey(process.env.SARVAM_API_KEY),
    tts: !!realKey(process.env.SARVAM_API_KEY),
    llm: !!realKey(process.env.ANTHROPIC_API_KEY),
  });
}
