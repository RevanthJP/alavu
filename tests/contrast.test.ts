import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the colour tokens from app/globals.css and checks WCAG contrast for the teal-to-navy accent, light and dark.
const css = readFileSync("app/globals.css", "utf8");
function block(selector: string) {
  const i = css.indexOf(`${selector} {`);
  if (i < 0) throw new Error(`no block ${selector}`);
  const body = css.slice(i, css.indexOf("}", i));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})/gi)) out[m[1]] = m[2];
  return out;
}
const baseLight = block(":root");
const baseDark = block(':root[data-theme="dark"]');
const themes = (["teal"] as const).flatMap((a) => [
  [`${a} light`, { ...baseLight, ...block(`:root[data-accent="${a}"]`) }] as const,
  [`${a} dark`, { ...baseLight, ...block(`:root[data-accent="${a}"]`), ...baseDark, ...block(`:root[data-accent="${a}"][data-theme="dark"]`) }] as const,
]);

function lum(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const WHITE = "#ffffff";

// [foreground, background] pairs actually used for text.
const TEXT: [string, string][] = [
  ["ink", "bg"], ["ink", "surface"], ["ink-2", "bg"], ["ink-2", "surface"],
  ["accent", "bg"], ["accent", "surface"], ["accent", "accent-soft"],
  ["accent-ink", "btn-a"], ["accent-ink", "btn-b"],
  ["done", "bg"], ["done", "surface"], ["done", "done-soft"],
  ["check", "check-soft"], ["check", "bg"], ["check", "surface"], ["ink", "check-soft"], ["ink", "accent-soft"],
];
// Meaningful non-text (state outlines, icons) and large text (wordmark): 3:1.
const THREE: [string, string][] = [["check-line", "surface"], ["check-line", "check-soft"], ["done", "surface"], ["mark-a", "bg"], ["mark-b", "bg"], ["mark-c", "bg"]];

describe("WCAG AA contrast of the design tokens", () => {
  for (const [name, t] of themes) {
    it(`${name}: every text pair is at least 4.5:1`, () => {
      const bad = TEXT.filter(([f, b]) => ratio(t[f], t[b]) < 4.5).map(([f, b]) => `${f} on ${b} = ${ratio(t[f], t[b]).toFixed(2)}`);
      expect(bad).toEqual([]);
    });
    it(`${name}: outlines, icons and the large wordmark are at least 3:1`, () => {
      const bad = THREE.filter(([f, b]) => ratio(t[f], t[b]) < 3).map(([f, b]) => `${f} on ${b} = ${ratio(t[f], t[b]).toFixed(2)}`);
      expect(bad).toEqual([]);
    });
    it(`${name}: white text on the hero gradient is at least 4.5:1 at every stop`, () => {
      const bad = ["hero-a", "hero-b", "hero-c"].filter((k) => ratio(WHITE, t[k]) < 4.5);
      expect(bad).toEqual([]);
    });
  }
  it("state colours are blue and orange, not red/green", () => {
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    for (const [, t] of themes) {
      expect(hue(t.done)).toBeGreaterThan(200);
      expect(hue(t.done)).toBeLessThan(240);
      expect(hue(t.check)).toBeGreaterThan(18);
      expect(hue(t.check)).toBeLessThan(45);
    }
  });
});

describe("chosen accent", () => {
  it("teal to navy is the app's accent, and the only one", () => {
    expect(readFileSync("app/layout.tsx", "utf8")).toContain('data-accent="teal"');
    expect([...css.matchAll(/data-accent="([a-z]+)"/g)].every((m) => m[1] === "teal")).toBe(true);
  });
});
