// Tour highlight and card placement (lib/tourLayout.ts): the + that sticks out of the tab bar, Safari's toolbar,
// and a card that never covers the highlight or the mic / "Type what you'd say".
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Box, EDGE, GAP, PAD, placeTour, TourInput } from "@/lib/tourLayout";

const box = (top: number, left: number, right: number, bottom: number): Box => ({ top, left, right, bottom });
const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const card = (inp: TourInput, top: number): Box => ({ top, bottom: top + inp.cardH, left: inp.area.left, right: inp.area.right });

// 390x844 phone, Safari toolbar shown: the app ends at 760, no home-bar inset.
const area = box(47, 0, 390, 760);
// "New order": the button (label) sits in the bar, its round + rises 30px above it.
const fabButton = box(700, 130, 260, 754);
const fabCore = box(670, 165, 225, 730);
const newOrder: TourInput = { parts: [fabButton, fabCore], area, keep: [], cardH: 150, bar: true };

describe("tour highlight", () => {
  it("wraps the + and its label together, with even padding", () => {
    const { spot } = placeTour({ ...newOrder, area: box(47, 0, 390, 800) });
    expect(spot.top).toBe(fabCore.top - PAD); // the + no longer sticks out above the box
    expect(spot.left).toBe(fabButton.left - PAD);
    expect(spot.right).toBe(fabButton.right + PAD);
    expect(spot.bottom).toBe(fabButton.bottom + PAD);
  });

  it("stays above Safari's toolbar and the home bar", () => {
    const { spot } = placeTour(newOrder);
    expect(spot.bottom).toBeLessThanOrEqual(area.bottom - EDGE); // the 3px outline stays on screen
    expect(spot.top).toBe(fabCore.top - PAD);
  });

  it("follows the toolbar when it slides away and back", () => {
    const hidden = placeTour({ ...newOrder, parts: [box(744, 130, 260, 798), box(714, 165, 225, 774)], area: box(47, 0, 390, 810) });
    expect(hidden.spot.bottom).toBeLessThanOrEqual(810 - EDGE);
    const back = placeTour(newOrder);
    expect(back.spot.bottom).toBeLessThanOrEqual(760 - EDGE);
  });

  it("only highlights the part of the target that can be seen", () => {
    const { spot } = placeTour({ parts: [box(20, 18, 372, 300)], area, clip: box(120, 0, 390, 760), keep: [], cardH: 150, bar: false });
    expect(spot.top).toBe(120 - PAD); // not up under the sticky top bar
  });
});

describe("tour card", () => {
  it("goes above a bottom-bar target with a clear gap", () => {
    const p = placeTour(newOrder);
    expect(p.cardTop + newOrder.cardH).toBeLessThanOrEqual(p.spot.top - GAP);
  });

  it("does not cover 'Type what you'd say' or the mic when there is room", () => {
    const typed = { ...box(420, 90, 300, 450), weight: 2 };
    const mic = { ...box(200, 117, 273, 356), weight: 1 };
    const inp = { ...newOrder, keep: [typed, mic] };
    const p = placeTour(inp);
    expect(p.covered).toBe(0);
    expect(overlaps(card(inp, p.cardTop), typed)).toBe(false);
    expect(overlaps(card(inp, p.cardTop), mic)).toBe(false);
    expect(overlaps(card(inp, p.cardTop), p.spot)).toBe(false);
  });

  it("when something must be covered, keeps 'Type what you'd say' clear first", () => {
    const typed = { ...box(470, 90, 300, 500), weight: 2 };
    const mic = { ...box(120, 117, 273, 460), weight: 1 };
    const inp = { ...newOrder, cardH: 300, keep: [typed, mic] };
    const p = placeTour(inp);
    expect(overlaps(card(inp, p.cardTop), typed)).toBe(false);
    expect(p.covered).toBe(1);
  });

  it("goes below a target in the page, never on it", () => {
    const inp: TourInput = { parts: [box(130, 18, 372, 330)], area, keep: [], cardH: 150, bar: false };
    const p = placeTour(inp);
    expect(p.cardTop).toBe(p.spot.bottom + GAP);
  });

  it("with a list too tall for both, shows the top of it and puts the card underneath", () => {
    const inp: TourInput = { parts: [box(130, 18, 372, 700)], area, keep: [], cardH: 300, bar: false };
    const p = placeTour(inp);
    expect(overlaps(card(inp, p.cardTop), p.spot)).toBe(false);
    expect(p.spot.top).toBe(130 - PAD);
    expect(p.cardTop + inp.cardH).toBeLessThanOrEqual(area.bottom);
  });
});

describe("tour wiring", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "components", "screens.tsx"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "..", "app", "globals.css"), "utf8");
  it("re-places on resize, scroll and visualViewport changes", () => {
    for (const ev of ['addEventListener("resize", place)', 'addEventListener("scroll", place, true)', 'vv?.addEventListener("resize", place)', 'vv?.addEventListener("scroll", place)'])
      expect(src).toContain(ev);
    expect(src).toContain("window.visualViewport");
    expect(src).toContain("new MutationObserver(place)"); // content moving under the tour without a scroll
  });
  it("marks the mic and 'Type what you'd say' as controls the card keeps clear", () => {
    expect(src).toContain("data-tour-keep");
    expect(fs.readFileSync(path.join(__dirname, "..", "components", "App.tsx"), "utf8")).toContain('data-tour-keep="2"');
  });
  it("lifts the target itself above the dim instead of cutting a see-through hole", () => {
    expect(src).toContain('el.setAttribute("data-tour-lit", "")');
    expect(src).toContain("el.style.backgroundColor = solidBackground(el)"); // nothing shows through the target
    expect(src).toContain('v.className = "tourveil"'); // the rest of a lifted bar stays dimmed
    expect(src).toContain("el.style.clipPath"); // and nothing outside the white ring is lifted
    expect(css).not.toMatch(/box-shadow: 0 0 0 9999px/);
    expect(css).toMatch(/\.tour \{ position: absolute; inset: 0; \}/); // no z-index: its layers stack with the lifted target
    expect(css).toMatch(/\.tour \.spot \{[^}]*outline: 3px solid #fff/);
  });
  it("keeps the page fade from trapping a section under the dim", () => {
    expect(css).toMatch(/\.wrap \{[^}]*animation: fade 0\.35s var\(--ease\);/);
  });
  it("draws the bottom bars fully opaque", () => {
    expect(css).toMatch(/--bar: rgb\(242, 242, 247\)/);
    expect(css).toMatch(/--bar: rgb\(18, 18, 20\)/);
    for (const bar of ["tabs", "dock"]) expect(css).toMatch(new RegExp(`\\.${bar} \\{[^}]*background: var\\(--bar\\);`));
  });
  it("caps the card text so large text still leaves room for the highlight", () => {
    expect(css).toMatch(/\.coachline \{ font-size: min\(var\(--t-lg\), var\(--cap-coach\)\)/);
  });
});

describe("first load", () => {
  it("shows no speech note until /api/config answers, so nothing above the mic appears and vanishes", () => {
    const app = fs.readFileSync(path.join(__dirname, "..", "components", "App.tsx"), "utf8");
    expect(app).toMatch(/const speechNote =\s*!cfg \? null :/);
  });
});
