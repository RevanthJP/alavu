import { describe, expect, it } from "vitest";
import { parseUtterance } from "@/lib/parse";
import { tamilToRoman, transliterate } from "@/lib/tamil";
import { Ctx, EngineState, handle, startSession, chooseGarment } from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";

const TODAY = new Date(2026, 10, 24);
const nums = (t: string) => parseUtterance(t, TODAY).events.filter((e) => e.t === "num").map((e) => e.t === "num" && [e.target, e.value]);
const kinds = (t: string) => parseUtterance(t, TODAY).events.map((e) => e.t);

describe("Tamil-script input (Chrome ta-IN fallback, or typed Tamil)", () => {
  it("numbers and fractions in Tamil script", () => {
    expect(nums("செஸ்ட் முப்பத்தி நான்கு அரை")).toEqual([["chest", 34.5]]);
    expect(nums("இடுப்பு இருபத்தி எட்டு")).toEqual([["waist", 28]]);
    expect(nums("தோள் பதினாலு")).toEqual([["shoulder", 14]]);
    expect(nums("கை நீளம் பத்து முக்கால்")).toEqual([["sleeveLength", 10.75]]);
    expect(nums("நீளம் பதினைந்து கால்")).toEqual([["length", 15.25]]);
  });
  it("Tamil script mixed with digits and English words, as Chrome often returns", () => {
    expect(nums("chest 34 அரை")).toEqual([["chest", 34.5]]);
    expect(nums("செஸ்ட் 36")).toEqual([["chest", 36]]);
    expect(nums("ஷோல்டர் 14 அரை வெயிஸ்ட் 30")).toEqual([["shoulder", 14.5], ["waist", 30]]);
  });
  it("a lone Tamil fraction is a fraction event", () => {
    expect(parseUtterance("அரை", TODAY).events).toEqual([{ t: "fraction", value: 0.5 }]);
    expect(parseUtterance("முக்கால்", TODAY).events).toEqual([{ t: "fraction", value: 0.75 }]);
  });
  it("commands in Tamil script", () => {
    expect(kinds("முடிஞ்சிச்சு")).toEqual(["save"]);
    expect(kinds("சரி")).toEqual(["yes"]);
    expect(kinds("ஆமாம்")).toEqual(["yes"]);
    expect(kinds("விடுங்க")).toEqual(["skip"]);
    expect(kinds("தப்பு")).toEqual(["undo"]);
    expect(kinds("வேண்டாம்")).toEqual(["cancel"]);
  });
  it("corrections: 'waist 28 இல்ல 29' keeps 29", () => {
    expect(nums("இடுப்பு இருபத்தி எட்டு இல்ல இருபத்தி ஒன்பது")).toEqual([["waist", 28], ["waist", 29]]);
  });
  it("order details in Tamil script", () => {
    const ev = parseUtterance("டெலிவரி வெள்ளிக்கிழமை அட்வான்ஸ் ஐநூறு டோட்டல் ஆயிரத்து ஐநூறு", TODAY).events;
    expect(ev).toContainEqual({ t: "num", target: "advance", value: 500 });
    expect(ev).toContainEqual({ t: "num", target: "total", value: 1500 });
    expect(ev.some((e) => e.t === "delivery")).toBe(true);
  });
  it("unknown Tamil words are transliterated (names still work)", () => {
    expect(transliterate("மீனா")).toBe("meenaa");
    expect(transliterate("பிரியா")).toBe("piriyaa");
    expect(tamilToRoman("chest 34")).toBe("chest 34"); // Latin passes through untouched
  });
  it("end to end: a Tamil-script utterance fills the draft like Tanglish does", async () => {
    let n = 0;
    const ctx: Ctx = { repo: makeRepo(memoryStore()), today: TODAY, newId: () => `id${++n}` };
    let st: EngineState = (await startSession(ctx, { name: "Priya", phone: "9876543210", consent: false })).state;
    st = chooseGarment(st, "blouse").state;
    st = (await handle(st, "செஸ்ட் முப்பத்தி நான்கு அரை, இடுப்பு இருபத்தி எட்டு இல்ல இருபத்தி ஒன்பது", ctx)).state;
    expect(st.session!.fields.chest).toEqual({ value: 34.5, status: "ok" });
    expect(st.session!.fields.waist).toEqual({ value: 29, status: "ok" });
  });
});
