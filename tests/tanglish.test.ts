// Tanglish diagnosis (2026-12-05): real Sarvam transcripts of 5 phrases x 6 voices x 3 modes
// (voice-test/tanglish-diag/results.json). Only the spellings Sarvam actually returned are added.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { voiceFacts } from "@/lib/voicetest";

const cases: [string, string][] = [
  ["West irubathi ezhu.", "waist=27"],
  ["Sleeve length then mukkaal.", "sleeveLength=10.75"],
  ["ஸ்லீவ் லென்த் தென் முக்கால்.", "sleeveLength=10.75"],
  ["sleeve length தென் முக்கால்.", "sleeveLength=10.75"],
  ["Shoulder padhinaalu inch.", "shoulder=14"],
  ["chest 34 அரை inch.", "chest=34.5"],
  ["செஸ்ட் 34.5 இன்ச்.", "chest=34.5"],
];

describe("Tanglish spellings from the diagnosis", () => {
  for (const [heard, fact] of cases) it(`"${heard}" -> ${fact}`, () => expect(voiceFacts(heard)).toContain(fact));

  it("'then' stays a filler everywhere else", () => {
    expect(voiceFacts("chest 34 then waist 28")).toEqual(expect.arrayContaining(["chest=34", "waist=28"]));
    expect(voiceFacts("chest 34 then arai")).not.toContain("chest=10.5");
  });

  it("13 is read in Tamil (pathimoonu / padhimoonu)", () => {
    expect(voiceFacts("armhole pathimoonu")).toContain("armhole=13");
    expect(voiceFacts("armhole padhimoonu")).toContain("armhole=13");
  });

  it("every recorded transcript now gives the expected value", () => {
    const file = path.join(__dirname, "..", "voice-test", "tanglish-diag", "results.json");
    const results: Record<string, { transcript: string; phrase: string }> = JSON.parse(fs.readFileSync(file, "utf8"));
    const expect_: Record<string, string> = {
      "shoulder 14 inch": "shoulder=14", "chest 34 arai inch": "chest=34.5", "waist irupathi ezhu": "waist=27",
      "sleeve length 10 mukkal": "sleeveLength=10.75", "shoulder pathinaalu inch": "shoulder=14",
    };
    const miss = Object.entries(results).filter(([, r]) => !voiceFacts(r.transcript).includes(expect_[r.phrase])).map(([id, r]) => `${id}: ${r.transcript}`);
    expect(miss).toEqual([]);
  });
});
