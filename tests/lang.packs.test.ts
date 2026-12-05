// Language packs: every recognised word lives in one pack per language (lib/lang/en.ts, lib/lang/ta.ts).
import { describe, expect, it } from "vitest";
import { KEYTERMS, PACKS, phraseTable } from "@/lib/lang";
import { en } from "@/lib/lang/en";
import { ta } from "@/lib/lang/ta";
import { NUMERIC_FIELDS } from "@/lib/types";
import { voiceFacts } from "@/lib/voicetest";

describe("language packs", () => {
  it("English and Tamil are active", () => expect(PACKS.map((p) => p.code)).toEqual(["en", "ta"]));

  it("each pack covers numbers, fractions, field names, commands and confirmations", () => {
    for (const p of [en, ta]) {
      expect(Object.keys(p.numbers.exact).length, p.code).toBeGreaterThan(10);
      expect(p.numbers.fractions.length, p.code).toBeGreaterThan(1);
      for (const f of NUMERIC_FIELDS) expect(p.fields[f]?.length, `${p.code} ${f}`).toBeGreaterThan(0);
      for (const c of ["correction", "save", "yes", "skip", "same", "undo", "cancel"] as const) expect(p.commands[c].length, `${p.code} ${c}`).toBeGreaterThan(0);
    }
  });

  it("no phrase means two different things", () => {
    const seen = new Map<string, string>();
    const clash: string[] = [];
    for (const [phrase, kind] of phraseTable()) {
      const k = JSON.stringify(kind);
      if (seen.has(phrase) && seen.get(phrase) !== k) clash.push(`${phrase}: ${seen.get(phrase)} vs ${k}`);
      seen.set(phrase, k);
    }
    expect(clash).toEqual([]);
  });

  it("words are lower case (the parser lower-cases what it hears)", () => {
    const bad = phraseTable().map(([p]) => p).filter((p) => p !== p.toLowerCase());
    expect(bad).toEqual([]);
  });

  it("a sentence mixing both packs works", () => {
    expect(voiceFacts("iduppu twenty eight arai, chest muppathi naalu, sleeve 10 mukkal")).toEqual(
      expect.arrayContaining(["waist=28.5", "chest=34", "sleeveLength=10.75"]),
    );
  });

  it("the speech engine's key terms come from the packs", () => {
    expect([...KEYTERMS].sort()).toEqual(["advance", "arai", "armhole", "blouse", "chest", "delivery", "illa", "kaal", "mudinjichu", "mukkal", "shoulder", "sleeve", "total", "waist"]);
  });
});
