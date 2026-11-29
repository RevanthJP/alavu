// The 100-utterance voice test set: every clean line must produce exactly the facts it expects,
// so a lower score on a recording means the speech engine (or a spelling it chose) lost something.
import { describe, expect, it } from "vitest";
import { UTTERANCES, scoreTranscript, voiceFacts } from "@/lib/voicetest";

describe("voice test set", () => {
  it("has 100 utterances across every category", () => {
    expect(UTTERANCES).toHaveLength(100);
    const cats = new Set(UTTERANCES.map((u) => u.cat));
    expect([...cats].sort()).toEqual(["commands", "corrections", "design", "fractions", "home", "numbers", "order", "tamil-fields", "tamil-numbers"]);
  });

  it("each clean line produces all its expected facts", () => {
    const bad = UTTERANCES.filter((u) => scoreTranscript(u, u.text).correct !== u.expect.length).map((u) => `${u.id} ${u.text}`);
    expect(bad).toEqual([]);
  });

  it("scores a transcript field by field", () => {
    const u = UTTERANCES.find((x) => x.text === "delivery Friday, advance 500, total 1500")!;
    expect(scoreTranscript(u, "delivery friday advance 500 total 1000").correct).toBe(2);
  });

  it("Home shortcuts are scored by intent and name", () => {
    expect(voiceFacts("Priya, new blouse")).toContain("intent:newOrder:priya");
    expect(voiceFacts("Kavitha order ready")).toContain("intent:ready:kavitha");
    expect(voiceFacts("Innaiku delivery enna?")).toContain("intent:today");
  });
});
