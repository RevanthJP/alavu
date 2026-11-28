import { realKey } from "@/lib/keys";
import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ProposalSchema } from "@/lib/validate";

// Fallback only: the client calls this when the on-device rule parser understood nothing.
// Claude proposes JSON; the app re-validates every value before it touches the draft.
const SYSTEM = `You extract tailoring data from one short Tamil-English (Tanglish) utterance spoken by a tailor while measuring a customer.
Fields (inches): length, chest, waist, shoulder, sleeveLength, sleeveRound, armhole, frontNeck, backNeck.
Text fields: neckStyle (boat/round/v/square/high/collar...), sleeveStyle (elbow/short/full/three-quarter/sleeveless/puff/cap), fabric, fit (e.g. "slightly loose"), notes.
Tamil numbers and fractions: kaal=0.25, arai=0.5, mukkal=0.75. "illa"/"no"/"maathu" means the next value replaces the previous one for that field: output only the final value.
Order: deliveryDate as YYYY-MM-DD resolved from today's date, advance and total in rupees.
command: "save" for mudinjichu/done/save, "cancel" for venaam/cancel, "yes" for sari/correct/aamaa, else "none".
Set confident=false when a number could have been misheard. If the utterance is background talk or contains nothing above, return empty fields and unclear=true. Never invent values.`;

export async function POST(req: NextRequest) {
  if (!realKey(process.env.ANTHROPIC_API_KEY)) return NextResponse.json({ error: "LLM not configured" }, { status: 501 });
  const { text, today } = await req.json().catch(() => ({}));
  const t = String(text ?? "").slice(0, 1000);
  if (!t) return NextResponse.json({ error: "no text" }, { status: 400 });
  const client = new Anthropic();
  try {
    const msg = await client.beta.messages.parse({
      model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ProposalSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: `Today is ${String(today ?? "")}.\nUtterance: ${t}` }],
    });
    if (msg.stop_reason === "refusal" || !msg.parsed_output) return NextResponse.json({ proposal: null });
    // Re-validate (defence in depth; the client validates ranges again).
    const parsed = ProposalSchema.safeParse(msg.parsed_output);
    return NextResponse.json({ proposal: parsed.success ? parsed.data : null });
  } catch (e) {
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `Claude ${e.status}` }, { status: 502 });
    return NextResponse.json({ error: "extract failed" }, { status: 500 });
  }
}
