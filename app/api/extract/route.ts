import { NextRequest, NextResponse } from "next/server";
import { extract, pickProvider } from "@/lib/llm";
import { checkProposal } from "@/lib/understand";

// Called by the client only when the rule parser did not fully understand a transcript (lib/understand.ts).
// The LLM proposes JSON; checkProposal() (the validator) drops anything out of range before it is returned,
// and the client re-validates and applies it through the same engine as speech.
export async function POST(req: NextRequest) {
  const { text, today, provider: want } = await req.json().catch(() => ({}));
  const provider = pickProvider(process.env, want);
  if (!provider) return NextResponse.json({ error: "LLM not configured" }, { status: 501 });
  const t = String(text ?? "").slice(0, 1000);
  if (!t) return NextResponse.json({ error: "no text" }, { status: 400 });
  const r = await extract(provider, t, String(today ?? ""));
  if (!r.proposal) return NextResponse.json({ proposal: null, provider, model: r.model, ms: r.ms, usage: r.usage, error: r.error }, { status: r.error?.includes(" 4") || r.error?.includes(" 5") ? 502 : 200 });
  const { proposal, dropped } = checkProposal(r.proposal);
  return NextResponse.json({ proposal, dropped, provider, model: r.model, ms: r.ms, usage: r.usage });
}
