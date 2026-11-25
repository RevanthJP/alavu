import { NextResponse } from "next/server";
import { checkinBackend } from "@/lib/checkinStore";

export const dynamic = "force-dynamic";
export function GET() {
  return NextResponse.json({
    stt: !!process.env.SARVAM_API_KEY,
    tts: !!process.env.SARVAM_API_KEY,
    llm: !!process.env.ANTHROPIC_API_KEY,
    checkins: checkinBackend(),
  });
}
