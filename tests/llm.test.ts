// LLM step: when it runs, what the validator lets through, and the Sarvam call shape (fetch is mocked: no paid calls).
import { describe, expect, it, vi } from "vitest";
import { extractSarvam, parseJsonObject, pickProvider, PROPOSAL_JSON_SCHEMA } from "@/lib/llm";
import { checkProposal, mergeWithRules, ruleUnderstanding } from "@/lib/understand";
import { proposalToText } from "@/lib/engine";
import { Proposal } from "@/lib/validate";

const P = (o: Partial<Proposal>): Proposal => ({ fields: [], deliveryDate: null, advance: null, total: null, command: "none", unclear: false, ...o });

describe("when the rules have not fully understood", () => {
  it("fully understood lines never go to the LLM", () => {
    for (const t of ["shoulder 14 inch", "chest 34 arai inch", "waist irupathi ezhu", "sleeve length 10 mukkal", "waist 28, illa 29", "mudinjichu", "boat neck, cotton", "elbow sleeve, romba tight"])
      expect(ruleUnderstanding(t), t).toEqual({ full: true, gaps: [] });
  });
  it("a value out of the field's range is a gap (the 'then mukkaal' case before the fix)", () => {
    expect(ruleUnderstanding("sleeve length mukkaal").gaps).toContain("out-of-range");
  });
  it("an unknown word, a field without a value, a number without a field, and nothing at all are gaps", () => {
    expect(ruleUnderstanding("chest kumbalam muppathi").gaps).toContain("unknown-word");
    expect(ruleUnderstanding("chest").gaps).toContain("field-without-value");
    expect(ruleUnderstanding("34").gaps).toContain("number-without-field");
    expect(ruleUnderstanding("hmm sollunga").gaps).toEqual(expect.arrayContaining(["unknown-word"]));
  });
});

describe("validator gate", () => {
  it("drops values outside the field's range and rounds to a quarter inch", () => {
    const { proposal, dropped } = checkProposal(P({ fields: [
      { field: "sleeveLength", value: 0.75, confident: true },
      { field: "chest", value: 34.6, confident: true },
      { field: "shoulder", value: "fourteen", confident: true },
    ] }));
    expect(proposal.fields).toEqual([{ field: "chest", value: 34.5, confident: true }]);
    expect(dropped).toHaveLength(2);
  });
  it("drops bad amounts and dates", () => {
    const { proposal } = checkProposal(P({ advance: -5, total: 1500, deliveryDate: "Friday" }));
    expect(proposal).toMatchObject({ advance: null, total: 1500, deliveryDate: null });
  });
  it("keeps what the rules read right when the LLM leaves it out", () => {
    const m = mergeWithRules("chest 34 waist kumbalam 28", P({ fields: [{ field: "waist", value: 28, confident: true }] }));
    expect(m.fields).toContainEqual({ field: "chest", value: 34, confident: true });
  });
  it("commands become words the rules know", () => {
    expect(proposalToText(P({ command: "undo" }))).toBe("thappu");
    expect(proposalToText(P({ command: "same" }))).toBe("same");
    expect(proposalToText(P({ fields: [{ field: "sleeveLength", value: 10.75, confident: true }], command: "save" }))).toBe("sleeve length 10.75 save");
  });
});

describe("providers", () => {
  it("Sarvam by default; Claude only with its key", () => {
    expect(pickProvider({ SARVAM_API_KEY: "k" })).toBe("sarvam");
    expect(pickProvider({ SARVAM_API_KEY: "k" }, "claude")).toBe("sarvam");
    expect(pickProvider({ SARVAM_API_KEY: "k", ANTHROPIC_API_KEY: "a" }, "claude")).toBe("claude");
    expect(pickProvider({})).toBeNull();
  });

  it("calls Sarvam's chat API with structured output and reads the JSON back", async () => {
    const reply = { fields: [{ field: "sleeveLength", value: 10.75, confident: false }], deliveryDate: null, advance: null, total: null, command: "none", unclear: false };
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }], usage: { prompt_tokens: 900, completion_tokens: 60, prompt_tokens_details: null } })));
    const r = await extractSarvam("Sleeve length then mukkaal.", "2026-12-05", { SARVAM_API_KEY: "k" }, fetchFn as unknown as typeof fetch);
    expect(r.proposal?.fields[0]).toEqual({ field: "sleeveLength", value: 10.75, confident: false });
    expect(r.usage).toEqual({ input: 900, output: 60, cachedInput: 0 });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("sarvam-105b");
    expect(body.response_format.json_schema.schema).toEqual(PROPOSAL_JSON_SCHEMA);
    expect((init.headers as Record<string, string>)["api-subscription-key"]).toBe("k");
  });

  it("a Sarvam error returns no proposal (the rules' result is kept)", async () => {
    const fetchFn = vi.fn(async () => new Response("rate limit", { status: 429 }));
    const r = await extractSarvam("x", "2026-12-05", { SARVAM_API_KEY: "k" }, fetchFn as unknown as typeof fetch);
    expect(r.proposal).toBeNull();
    expect(r.error).toContain("429");
  });

  it("finds the JSON object in a chatty reply", () => {
    expect(parseJsonObject('Here you go:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject("no json")).toBeNull();
  });
});
