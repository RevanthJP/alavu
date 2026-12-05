import { realKey } from "@/lib/keys";
import { pickProvider } from "@/lib/llm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export function GET() {
  const llm = pickProvider(process.env);
  return NextResponse.json({
    stt: !!realKey(process.env.SARVAM_API_KEY),
    tts: !!realKey(process.env.SARVAM_API_KEY),
    llm: !!llm,
    llmProvider: llm,
    llmProviders: { sarvam: !!realKey(process.env.SARVAM_API_KEY), claude: !!realKey(process.env.ANTHROPIC_API_KEY) },
  });
}
