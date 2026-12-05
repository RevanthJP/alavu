// Design round: eyes-free feedback (sounds + "last heard" line + field focus) and the readability rules.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { earconFor, fmtFraction, focusTarget, heardLine } from "@/lib/feedback";
import { STEPS } from "@/components/ui";
import type { Session } from "@/lib/types";

const S = (fields: Session["fields"], extra: Partial<Session> = {}) => ({ fields, ...extra }) as Session;
const ok = (value: number | string) => ({ value, status: "ok" as const });

describe("eyes-free feedback", () => {
  const empty = S({});
  it("a captured value ticks, a value that needs checking plays the two-note sound, saving chimes", () => {
    expect(earconFor(empty, S({ chest: ok(34.5) }), [])).toBe("tick");
    expect(earconFor(empty, S({ shoulder: { value: 140, status: "check", suggest: 14 } }), [])).toBe("check");
    expect(earconFor(S({ chest: ok(34.5) }), S({ chest: ok(34.5) }), [])).toBeNull(); // nothing new: silent
    expect(earconFor(S({ chest: ok(34.5) }), null, [{ type: "saved", orderId: "o", customerId: "c" }])).toBe("chime");
  });

  it("the last-heard line reads like the tailor said it, with ½ ¼ ¾", () => {
    expect(heardLine(empty, S({ chest: ok(34.5) }), "en")).toBe("Chest 34½");
    expect(heardLine(empty, S({ chest: ok(34.5), waist: ok(29) }), "en")).toBe("Chest 34½ · Waist 29");
    expect(heardLine(empty, S({ shoulder: { value: 140, status: "check" } }), "en")).toBe("Shoulder 140?");
    expect(heardLine(empty, S({ sleeveLength: ok(10.75) }), "ta")).toMatch(/10¾$/);
  });

  it("keeps the line short: only the last two values", () => {
    const line = heardLine(empty, S({ length: ok(15), chest: ok(34.5), waist: ok(29) }), "en");
    expect(line.split(" · ")).toHaveLength(2);
  });

  it("fractions", () => {
    expect(fmtFraction(15.25)).toBe("15¼");
    expect(fmtFraction(7)).toBe("7");
    expect(fmtFraction(10.3)).toBe("10.3");
    expect(fmtFraction("boat")).toBe("boat");
  });

  it("brings into view the field being asked about, else the one just filled", () => {
    expect(focusTarget(empty, S({ chest: ok(34.5), waist: ok(29) }))).toBe("waist");
    expect(focusTarget(empty, S({ length: ok(15) }, { awaiting: { k: "field", field: "shoulder" } } as Partial<Session>))).toBe("shoulder");
  });
});

describe("readability rules", () => {
  const css = readFileSync("app/globals.css", "utf8");
  it("light is the default: dark only when chosen, never from the system setting alone", () => {
    expect(css).not.toMatch(/prefers-color-scheme:\s*dark/);
    expect(css).toMatch(/:root\[data-theme="dark"\]/);
    expect(readFileSync("app/layout.tsx", "utf8")).toMatch(/data-theme="light"/);
  });

  it("text is at least 18px (English) and one step larger for Tamil, in rem so it follows the phone's text size", () => {
    const root = 17; // html { font-size: 106.25% } at the default setting
    expect(css).toMatch(/html \{ font-size: 106\.25%; \}/);
    expect(css).toMatch(/font: -apple-system-body/); // Dynamic Type on iPhone
    const en = Number(/--base: ([\d.]+)rem; \/\* 18px English/.exec(css)![1]) * root;
    const ta = Number(/\.app\[data-lang="ta"\] \{ --base: ([\d.]+)rem/.exec(css)![1]) * root;
    expect(en).toBeGreaterThanOrEqual(18);
    expect(ta).toBeGreaterThan(en);
    // no fixed pixel font sizes anywhere
    expect(css).not.toMatch(/font-size:\s*\d+px/);
  });

  it("placeholders use the 4.5:1 secondary ink", () => {
    expect(css).toMatch(/::placeholder \{ color: var\(--ink-2\); opacity: 1; \}/);
  });

  it("the order flow names its five steps", () => {
    expect(STEPS.map((s) => s[1])).toEqual(["Customer", "Garment", "Measure", "Details", "Review"]);
  });
});

describe("no browser auto-translation", () => {
  it("the page opts out (the app's own language toggle handles Tamil)", () => {
    const layout = readFileSync("app/layout.tsx", "utf8");
    expect(layout).toMatch(/<html [^>]*translate="no"/);
    expect(layout).toMatch(/other: \{ google: "notranslate" \}/);
  });
});

describe("mobile layout", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const layout = readFileSync("app/layout.tsx", "utf8");
  it("the phone frame appears only on a desktop (wide screen with a mouse), never on a phone", () => {
    expect(css).toMatch(/@media \(min-width: 600px\) and \(hover: hover\) and \(pointer: fine\) \{\s*\.app \{ max-width: 440px;[^}]*border-radius: 38px/);
    const base = css.slice(css.indexOf(".app {"), css.indexOf(".app[data-lang"));
    expect(base).not.toMatch(/max-width|border-radius/);
  });
  it("full height uses the dynamic viewport, not 100vh", () => {
    expect(css).toMatch(/height: 100dvh/);
    expect(css).not.toMatch(/100vh/);
  });
  it("viewport-fit=cover and every safe area is used", () => {
    expect(layout).toMatch(/viewportFit: "cover"/);
    for (const side of ["top", "bottom", "left", "right"]) expect(css).toContain(`env(safe-area-inset-${side}`);
    for (const v of ["--safe-t", "--safe-b", "--safe-l", "--safe-r"]) expect(css.split(`var(${v})`).length).toBeGreaterThan(2);
  });
  it("compact bars keep their size when system text is larger (caps equal the normal sizes)", () => {
    for (const sel of [".tabs button {", ".stepper li {", ".langswitch button {", ".micword {", ".statrow span {"]) {
      const rule = css.slice(css.indexOf(sel), css.indexOf("}", css.indexOf(sel)));
      expect(rule, sel).toMatch(/font-size: min\(/);
    }
  });
});
