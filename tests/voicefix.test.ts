// Spellings Sarvam actually returned in the 300-clip voice test (2026-11-29), now understood.
// Each line is the real transcript; only words seen in the results were added (no guessed variants).
import { describe, expect, it } from "vitest";
import { voiceFacts } from "@/lib/voicetest";

const cases: [string, string][] = [
  ["Back neck patthu.", "backNeck=10"],
  ["Cleve pannirendu.", "sleeveLength=12"],
  ["Cleave pannirendu.", "sleeveLength=12"],
  ["Back neck eleven illa ten araikku.", "backNeck=10.5"],
  ["Chest thirty four, ilath thirty five.", "chest=35"],
  ["Waist twenty eight, ilaiyam twenty nine.", "waist=29"],
  ["Waist muppathu, ila irupathi onbathu.", "waist=29"],
  ["Chest thirty six kaal matrum thirty six arai.", "chest=36.5"],
  ["Length sixteen mattu fifteen.", "length=15"],
  ["Armhole fifteen, are matru sixteen.", "armhole=16"],
  ["Malbo thirty four.", "chest=34"],
  ["Maalbo thirty four.", "chest=34"],
  ["Munkazhuthu seven.", "frontNeck=7"],
];

describe("Sarvam spellings from the voice test", () => {
  for (const [heard, fact] of cases) it(`"${heard}" -> ${fact}`, () => expect(voiceFacts(heard)).toContain(fact));

  it("a correction word still leaves a newly named field alone", () => {
    const f = voiceFacts("chest 34 matrum waist 28");
    expect(f).toContain("chest=34");
    expect(f).toContain("waist=28");
  });
});
