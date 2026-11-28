import { describe, expect, it } from "vitest";
import { parseUtterance } from "@/lib/parse";

// Exact transcripts Sarvam returned for the 20-line test script (synthetic Tamil voice). Each must now parse.
const TODAY = new Date(2026, 10, 24);
const nums = (t: string) => parseUtterance(t, TODAY).events.filter((e) => e.t === "num").map((e) => e.t === "num" && [e.target, e.value]);

describe("spellings Sarvam actually returned", () => {
  it.each([
    ["Chest muppathinaangu arai.", [["chest", 34.5]]],
    ["Shoulder padhinaangu.", [["shoulder", 14]]],
    ["Length padhinaindhu kaal.", [["length", 15.25]]],
    ["Front neck ezharaai.", [["frontNeck", 7.5]]],
    ["Sleeve round padhinondru.", [["sleeveRound", 11]]],
    ["Chest muppathinaalu.", [["chest", 34]]],
    ["Kai neelam patha mukkaal.", [["sleeveLength", 10.75]]],
    ["Waste irubathi ettu illai irubathi onbadhu.", [["waist", 28], ["waist", 29]]],
    ["Iruppu irubathi ettu arai.", [["waist", 28.5]]],
    ["Shoulder padhinmoondru illa padhinaangu arai.", [["shoulder", 13], ["shoulder", 14.5]]],
  ])("%s", (text, expected) => expect(nums(text)).toEqual(expected));

  it("fused tens+unit never changes plain tens", () => {
    expect(nums("chest muppathu")).toEqual([["chest", 30]]);
    expect(nums("chest muppathu naalu")).toEqual([["chest", 34]]);
    expect(nums("waist irubathi ettu")).toEqual([["waist", 28]]);
  });
});
