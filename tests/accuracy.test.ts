import { describe, expect, it } from "vitest";
import { SCRIPT, factsOf, report, scoreLine, summary } from "@/lib/accuracy";

const TODAY = new Date(2026, 10, 24);

describe("accuracy test script", () => {
  it("has 20 lines covering fractions, corrections, Tamil and English numbers, and commands", () => {
    expect(SCRIPT).toHaveLength(20);
    const all = SCRIPT.map((l) => l.say).join(" ");
    for (const w of ["arai", "kaal", "mukkal", "illa", "muppathi", "thirty", "fifteen", "thappu", "mudinjichu", "delivery"]) expect(all).toContain(w);
  });
  it.each(SCRIPT.map((l, i) => [i + 1, l.say, i] as const))("line %i read perfectly scores 100%%: %s", (_n, say, i) => {
    const r = scoreLine(i, say, TODAY);
    expect(r.correct).toBe(r.expected.length);
  });
  it("a misheard line loses only the facts it got wrong", () => {
    const r = scoreLine(13, "chest thirty six waist forty", TODAY); // waist misheard
    expect(r.correct).toBe(1);
    expect(r.got).toContain("chest=36");
  });
  it("Tamil-script transcripts from the Chrome fallback score the same as Tanglish", () => {
    expect(scoreLine(0, "செஸ்ட் 34 அரை", TODAY).correct).toBe(1);
    expect(scoreLine(9, "செஸ்ட் முப்பத்தி நான்கு", TODAY).correct).toBe(1);
    expect(scoreLine(19, "முடிஞ்சிச்சு", TODAY).correct).toBe(1);
  });
  it("summary and report", () => {
    const res = [scoreLine(0, "chest 34 arai", TODAY), scoreLine(1, "waist 28", TODAY)];
    expect(summary(res)).toMatchObject({ fields: 2, right: 1, lines: 1, pct: 50 });
    const text = report(res, "Chrome", "quiet");
    expect(text).toContain("Fields right: 1/2 (50%)");
    expect(text).toContain("missed waist=29");
  });
  it("empty or noise transcripts score zero, never crash", () => {
    expect(factsOf("", TODAY)).toEqual([]);
    expect(scoreLine(0, "…", TODAY).correct).toBe(0);
  });
});
