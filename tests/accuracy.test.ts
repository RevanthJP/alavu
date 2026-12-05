import { describe, expect, it } from "vitest";
import { llmScore, LineRecord, rulesScore, SCRIPT, factsOf, report, scoreLine, summary, variantSummaries } from "@/lib/accuracy";

const TODAY = new Date(2026, 10, 24);

describe("accuracy test script", () => {
  it("has 30 Tanglish lines: English field names, Tamil and English numbers, fractions, inch, corrections, commands", () => {
    expect(SCRIPT).toHaveLength(30);
    const all = SCRIPT.map((l) => l.say).join(" ");
    for (const w of ["inch", "arai", "kaal", "mukkal", "illa", "maathu", "sorry", "muppathi", "pathinaalu", "thirty", "fifteen", "thappu", "mudinjichu", "delivery", "maarbu", "iduppu", "akkul", "madam"]) expect(all).toContain(w);
  });
  it.each(SCRIPT.map((l, i) => [i + 1, l.say, i] as const))("line %i read perfectly scores 100%%: %s", (_n, say, i) => {
    const r = scoreLine(i, say, TODAY);
    expect(r.correct).toBe(r.expected.length);
  });
  it("every clean script line is fully understood by the rules (so the LLM is asked only for real misses)", async () => {
    const { ruleUnderstanding } = await import("@/lib/understand");
    expect(SCRIPT.filter((l) => !ruleUnderstanding(l.say, TODAY).full).map((l) => l.say)).toEqual([]);
  });
  it("a misheard line loses only the facts it got wrong", () => {
    const r = scoreLine(9, "chest thirty six waist forty length fifteen", TODAY); // waist misheard
    expect(r.correct).toBe(2);
    expect(r.got).toContain("chest=36");
  });
  it("Tamil-script transcripts from the Chrome fallback score the same as Tanglish", () => {
    expect(scoreLine(1, "செஸ்ட் 34 அரை இன்ச்", TODAY).correct).toBe(1);
    expect(scoreLine(10, "மார்பு முப்பத்தி நான்கு", TODAY).correct).toBe(1);
    expect(scoreLine(28, "முடிஞ்சிச்சு", TODAY).correct).toBe(1);
  });
  it("summary and report", () => {
    const res = [scoreLine(1, "chest 34 arai", TODAY), scoreLine(15, "waist 28", TODAY)];
    expect(summary(res)).toMatchObject({ fields: 2, right: 1, lines: 1, pct: 50 });
    const text = report(res, "Chrome", "quiet");
    expect(text).toContain("Fields right: 1/2 (50%)");
    expect(text).toContain("missed waist=29");
  });
  it("empty or noise transcripts score zero, never crash", () => {
    expect(factsOf("", TODAY)).toEqual([]);
    expect(scoreLine(0, "…", TODAY).correct).toBe(0);
  });

  it("one reading is scored rules-only and rules + LLM; the LLM is asked only when the rules did not fully understand", async () => {
    const extract = async () => ({ proposal: { fields: [{ field: "sleeveLength", value: 10.75, confident: true }], deliveryDate: null, advance: null, total: null, command: "none", unclear: false }, ms: 190, usage: { input: 840, output: 40 } });
    const clean = await llmScore(["sleeveLength=10.75"], "sleeve length 10 mukkal", "sarvam", extract, TODAY);
    expect(clean).toMatchObject({ asked: false, correct: 1 });
    const garbled = await llmScore(["sleeveLength=10.75"], "Sleeve tenukkal.", "sarvam", extract, TODAY);
    expect(rulesScore(["sleeveLength=10.75"], "Sleeve tenukkal.", TODAY).correct).toBe(0);
    expect(garbled).toMatchObject({ asked: true, correct: 1, canon: "sleeve length 10.75", ms: expect.any(Number) });
  });
  it("the LLM's out-of-range values are dropped by the validator", async () => {
    const extract = async () => ({ proposal: { fields: [{ field: "shoulder", value: 140, confident: true }], deliveryDate: null, advance: null, total: null, command: "none", unclear: false } });
    expect((await llmScore(["shoulder=14"], "shoulder kumbalam 140", "sarvam", extract, TODAY)).correct).toBe(0);
  });
  it("summaries per engine and reader", () => {
    const line: LineRecord = { line: 1, say: "x", expected: ["chest=34"], engines: {
      "sarvam-translit": { heard: "a", sttMs: 300, readers: { rules: { asked: false, got: [], correct: 0 }, "sarvam-llm": { asked: true, got: ["chest=34"], correct: 1, ms: 200, usage: { input: 800, output: 40 } } } },
    } };
    const s = variantSummaries([{ lines: [line, line] }]);
    expect(s.find((v) => v.key === "sarvam-translit + rules")).toMatchObject({ fields: 2, right: 0, pct: 0 });
    expect(s.find((v) => v.key === "sarvam-translit + sarvam-llm")).toMatchObject({ fields: 2, right: 2, pct: 100, llmCalls: 2, sttMsMedian: 300, llmMsMedian: 200, tokens: { input: 1600, output: 80 } });
  });
});
