import { describe, it, expect } from "vitest";
import { toSpoken } from "@/lib/spoken";

describe("toSpoken: Tamil words in Tamil script, English words untouched", () => {
  it("confirmation", () => {
    expect(toSpoken("Priya, blouse, Friday delivery, advance 500, balance 1000. Sariya?")).toBe(
      "Priya, blouse, Friday delivery, advance 500, balance 1000. சரியா?",
    );
  });
  it("questions", () => {
    expect(toSpoken("Priya, blouse alavu edukkalama?")).toBe("Priya, blouse அளவு எடுக்கலாமா?");
    expect(toSpoken("Delivery date enna?")).toBe("Delivery date என்ன?");
    expect(toSpoken("Puriyala, thirumba sollunga")).toBe("புரியல, திரும்ப சொல்லுங்க");
  });
  it("fractions and -aa suffix", () => {
    expect(toSpoken("Shoulder 34-aa 44-aa?")).toBe("Shoulder 34 ஆ 44 ஆ?");
    expect(toSpoken("Chest 34.5? Sariya theriyala, thirumba sollunga.")).toBe("Chest 34 அரை? சரியா தெரியல, திரும்ப சொல்லுங்க.");
    expect(toSpoken("Sleeve length 10.75")).toBe("Sleeve length 10 முக்கால்");
  });
  it("english suffixed word", () => {
    expect(toSpoken("Advance total-ai vida adhigam.")).toBe("Advance total ஐ விட அதிகம்.");
  });
});

describe("noise messages are spoken the Tamil way", () => {
  it("first-use tip", () => {
    expect(toSpoken("Phone-ah pakkathula vechukonga.")).toBe("Phone ஆ பக்கத்துல வெச்சுக்கோங்க.");
  });
  it("too-noisy warning", () => {
    expect(toSpoken("Romba sathama irukku, phone pakkathula pesunga.")).toBe("ரொம்ப சத்தமா இருக்கு, phone பக்கத்துல பேசுங்க.");
  });
});
