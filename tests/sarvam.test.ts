import { describe, it, expect } from "vitest";
import { parseUtterance } from "@/lib/parse";

// Transcripts returned by Sarvam saaras:v4 (translit) for Tamil speech, captured 2026-11-25.
const today = new Date(2026, 10, 25);
const nums = (text: string) =>
  Object.fromEntries(parseUtterance(text, today).events.filter((e) => e.t === "num").map((e: any) => [e.target, e.value]));

describe("real Sarvam transcripts", () => {
  it("measurements with correction and mukkaal", () => {
    expect(nums("Chest muppathi naalu arai, waist irubathi ettu illai irubathi onbadhu, sleeve pathu mukkaal.")).toEqual({
      chest: 34.5, waist: 29, sleeveLength: 10.75,
    });
  });
  it("arai attached to the wrong side by punctuation", () => {
    expect(nums("Chest muppathu naangu, arai waist irubathu ettu, illa irubathu onbadhu, boat neck cotton.")).toEqual({ chest: 34.5, waist: 29 });
  });
  it("order details with ayirathu", () => {
    const p = parseUtterance("Delivery vellikizhamai, advance ainooru, total ayirathu ainooru.", today);
    expect(p.events).toEqual([
      { t: "delivery", iso: "2026-11-27" },
      { t: "num", target: "advance", value: 500 },
      { t: "num", target: "total", value: 1500 },
    ]);
  });
  it("Mudinjuchu saves", () => {
    expect(parseUtterance("Mudinjuchu.", today).events).toEqual([{ t: "save" }]);
  });
});

describe("more real Sarvam transcripts", () => {
  it("'Hip padinaaru.' (16) is a number, so an unknown field, not a name", () => {
    expect(parseUtterance("Hip padinaaru.", today).events).toEqual([{ t: "orphanNumber", value: 16, word: "hip" }]);
  });
});
