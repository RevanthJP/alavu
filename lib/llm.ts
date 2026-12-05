// Server-only. LLM extraction for transcripts the rules did not fully understand (lib/understand.ts).
// The LLM only proposes: its JSON is parsed with ProposalSchema, then checkProposal() (the validator) drops any value
// outside the field's range, and the engine applies what is left through the same rules as speech.
// Providers: Sarvam's chat model (default) and Claude (only if ANTHROPIC_API_KEY is set).
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { realKey } from "./keys";
import { NUMERIC_FIELDS, TEXT_FIELDS } from "./types";
import { Proposal, ProposalSchema } from "./validate";

export type Provider = "sarvam" | "claude";

export const SYSTEM = `You extract tailoring data from one short utterance a tailor in Tamil Nadu said while measuring a customer.
The speech engine wrote it in Tanglish: Tamil and English mixed, in English letters and/or Tamil script, sometimes misheard.
Numeric fields (inches): length, chest, waist, shoulder, sleeveLength, sleeveRound, armhole, frontNeck, backNeck.
Field words: chest = maarbu/bust; waist = iduppu (also misheard as "waste"/"west"); shoulder = thol; length = neelam; sleeveLength = sleeve/kai neelam (also "cleve"); sleeveRound = arm round/kai suthu; armhole = akkul/kakkam; frontNeck = mun kazhuthu/front neck; backNeck = pin kazhuthu/back neck.
Numbers can be digits, English words or Tamil words (pathu 10, pathinaalu 14, irupathi ezhu 27, muppathi aaru 36). Fractions: kaal = 0.25, arai = 0.5, mukkal/mukkaal = 0.75 ("34 arai" = 34.5). "inch" is only a unit.
A number word misheard as a similar English word still means the number when it sits where a value belongs ("armhole for teen" = armhole 14).
Corrections: "illa", "no", "maathu", "sorry" mean the next value replaces the previous one for that field: output only the final value.
Text fields: neckStyle (boat/round/v/square/high/collar/sweetheart/halter/keyhole), sleeveStyle (elbow/short/full/three-quarter/sleeveless/puff/cap), fabric, fit (e.g. "slightly loose"; konjam = slightly, romba = very), notes.
Order: deliveryDate as YYYY-MM-DD resolved from today's date, advance and total in rupees.
command: "save" for mudinjichu/done/save/finish/that's all, "cancel" for venaam/cancel, "yes" for sari/aamaa/correct, "no" for a plain no, "undo" for thappu, "skip" for vidunga/skip, "same" for pazhaya alavu/same, else "none".
List ONLY the fields that were actually said, each once, with its final value; never list a field with an empty value.
Set confident=false when a number could have been misheard. If the utterance is background talk or has none of the above, return empty fields and unclear=true. Never invent values that were not said.
Examples (utterance -> JSON):
"Armhole pathinaaru arai inch." -> {"fields":[{"field":"armhole","value":16.5,"confident":true}],"deliveryDate":null,"advance":null,"total":null,"command":"none","unclear":false}
"Iduppu thirty one, illa thirty, konjam loose." -> {"fields":[{"field":"waist","value":30,"confident":true},{"field":"fit","value":"slightly loose","confident":true}],"deliveryDate":null,"advance":null,"total":null,"command":"none","unclear":false}
"Advance aayiram, avlo thaan." -> {"fields":[],"deliveryDate":null,"advance":1000,"total":null,"command":"save","unclear":false}
"Amma inga vaanga." -> {"fields":[],"deliveryDate":null,"advance":null,"total":null,"command":"none","unclear":true}`;

const FIELD_NAMES = [...NUMERIC_FIELDS, ...TEXT_FIELDS];

/** The same shape as ProposalSchema, as plain JSON Schema (Sarvam structured output). */
export const PROPOSAL_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["fields", "deliveryDate", "advance", "total", "command", "unclear"],
  properties: {
    fields: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["field", "value", "confident"],
        properties: {
          field: { type: "string", enum: FIELD_NAMES },
          value: { type: ["number", "string"] },
          confident: { type: "boolean" },
        },
      },
    },
    deliveryDate: { type: ["string", "null"] },
    advance: { type: ["number", "null"] },
    total: { type: ["number", "null"] },
    command: { type: "string", enum: ["none", "save", "cancel", "yes", "no", "undo", "skip", "same"] },
    unclear: { type: "boolean" },
  },
} as const;

export interface LlmResult {
  provider: Provider;
  model: string;
  proposal: Proposal | null;
  ms: number;
  usage: { input: number; output: number; cachedInput?: number };
  error?: string;
}

/** Which provider runs: an explicit choice if its key is set, else Sarvam, else Claude, else none. */
export function pickProvider(env: Record<string, string | undefined>, want?: string): Provider | null {
  const has = { sarvam: !!realKey(env.SARVAM_API_KEY), claude: !!realKey(env.ANTHROPIC_API_KEY) };
  const pref = (want || env.LLM_PROVIDER || "") as Provider;
  if (pref in has && has[pref]) return pref;
  return has.sarvam ? "sarvam" : has.claude ? "claude" : null;
}

const userPrompt = (text: string, today: string) => `Today is ${today}.\nUtterance: ${text.slice(0, 1000)}`;

/** Pull the JSON object out of a model's text (tolerates code fences or a sentence around it). */
export function parseJsonObject(s: string): unknown {
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch {
    return null;
  }
}

export async function extractSarvam(text: string, today: string, env: Record<string, string | undefined> = process.env, fetchFn: typeof fetch = fetch): Promise<LlmResult> {
  const model = env.SARVAM_LLM_MODEL || "sarvam-105b";
  const t0 = performance.now();
  const base = { provider: "sarvam" as const, model, usage: { input: 0, output: 0 } };
  // Docs read 2026-12-05 (docs.sarvam.ai/api-reference/chat/chat-completions-v2): header api-subscription-key,
  // OpenAI-style messages, response_format json_schema. Reasoning off ("none"): with reasoning on, one short
  // utterance used all 1,500 output tokens thinking and returned no JSON (probe 2026-12-05).
  const r = await fetchFn("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: { "api-subscription-key": realKey(env.SARVAM_API_KEY) ?? "", "content-type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: userPrompt(text, today) },
      ],
      temperature: 0,
      max_tokens: 600,
      reasoning_effort: env.SARVAM_LLM_REASONING || "none",
      response_format: { type: "json_schema", json_schema: { name: "tailoring_proposal", schema: PROPOSAL_JSON_SCHEMA, strict: true } },
    }),
  });
  const ms = Math.round(performance.now() - t0);
  if (!r.ok) return { ...base, proposal: null, ms, error: `Sarvam LLM ${r.status}: ${(await r.text()).slice(0, 200)}` };
  const j = (await r.json()) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null };
  };
  const usage = { input: j.usage?.prompt_tokens ?? 0, output: j.usage?.completion_tokens ?? 0, cachedInput: j.usage?.prompt_tokens_details?.cached_tokens ?? 0 };
  const parsed = ProposalSchema.safeParse(parseJsonObject(j.choices?.[0]?.message?.content ?? ""));
  return { ...base, usage, ms, proposal: parsed.success ? parsed.data : null, error: parsed.success ? undefined : "unparseable reply" };
}

export async function extractClaude(text: string, today: string, env: Record<string, string | undefined> = process.env): Promise<LlmResult> {
  const model = env.ANTHROPIC_MODEL || "claude-haiku-5-5";
  const t0 = performance.now();
  const client = new Anthropic({ apiKey: realKey(env.ANTHROPIC_API_KEY) });
  try {
    // Same call shape the app used before this step (beta parse + zod output format). Haiku has no server-side
    // refusal fallback, so none is requested.
    const msg = await client.beta.messages.parse({
      model,
      max_tokens: 4000,
      output_config: { effort: "low", format: betaZodOutputFormat(ProposalSchema) },
      system: SYSTEM,
      messages: [{ role: "user", content: userPrompt(text, today) }],
    });
    const ms = Math.round(performance.now() - t0);
    const usage = { input: msg.usage.input_tokens, output: msg.usage.output_tokens, cachedInput: msg.usage.cache_read_input_tokens ?? 0 };
    if (msg.stop_reason === "refusal" || !msg.parsed_output) return { provider: "claude", model, proposal: null, ms, usage, error: msg.stop_reason ?? "no output" };
    const parsed = ProposalSchema.safeParse(msg.parsed_output);
    return { provider: "claude", model, proposal: parsed.success ? parsed.data : null, ms, usage };
  } catch (e) {
    const ms = Math.round(performance.now() - t0);
    return { provider: "claude", model, proposal: null, ms, usage: { input: 0, output: 0 }, error: e instanceof Anthropic.APIError ? `Claude ${e.status}` : "extract failed" };
  }
}

export function extract(provider: Provider, text: string, today: string): Promise<LlmResult> {
  return provider === "sarvam" ? extractSarvam(text, today) : extractClaude(text, today);
}
