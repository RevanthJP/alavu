import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { L, LabelLang, LangContext, LangToggle, startLang, useT } from "@/components/ui";

const inLang = (lang: LabelLang, el: ReturnType<typeof h>) => renderToStaticMarkup(h(LangContext.Provider, { value: lang }, el));
const label = (lang: LabelLang) => inLang(lang, h(L, { ta: "புதிய ஆர்டர்", en: "New order" }));

describe("screen-label language toggle (தமிழ் | English)", () => {
  it("default is Tamil", () => {
    expect(renderToStaticMarkup(h(L, { ta: "புதிய ஆர்டர்", en: "New order" }))).toBe('<span class="lbl">புதிய ஆர்டர்</span>');
  });
  it("Tamil shows only Tamil; English shows only English (no stacked mode)", () => {
    expect(label("ta")).toContain("புதிய ஆர்டர்");
    expect(label("ta")).not.toContain("New order");
    expect(label("en")).toContain("New order");
    expect(label("en")).not.toContain("புதிய");
  });
  it("plain strings follow the same language", () => {
    function Probe() {
      return h("i", null, useT()("தேடு", "Search"));
    }
    expect(inLang("ta", h(Probe))).toBe("<i>தேடு</i>");
    expect(inLang("en", h(Probe))).toBe("<i>Search</i>");
  });
  it("the pill marks the current language with pressed state and the 'on' (bold) style, never colour alone", () => {
    const ta = inLang("ta", h(LangToggle));
    expect(ta).toMatch(/aria-pressed="true" class="on"[^>]*>தமிழ்/);
    expect(ta).toMatch(/aria-pressed="false" class=""[^>]*>English/);
    const en = inLang("en", h(LangToggle));
    expect(en).toMatch(/aria-pressed="true" class="on"[^>]*>English/);
  });
  it("the CSS marks the selected option with bold text as well as colour", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(/\.langswitch button\.on \{[^}]*font-weight: 700/);
  });
});

describe("starting language", () => {
  it("follows the browser: Tamil for ta / ta-IN, English for anything else", () => {
    expect(startLang(undefined, "ta")).toBe("ta");
    expect(startLang(undefined, "ta-IN")).toBe("ta");
    expect(startLang(undefined, "TA-in")).toBe("ta");
    expect(startLang(undefined, "en-US")).toBe("en");
    expect(startLang(undefined, "en-IN")).toBe("en");
    expect(startLang(undefined, "hi-IN")).toBe("en");
    expect(startLang(undefined, undefined)).toBe("en");
  });
  it("a language picked with the toggle is remembered and always wins", () => {
    expect(startLang("ta", "en-US")).toBe("ta");
    expect(startLang("en", "ta-IN")).toBe("en");
  });
  it("an old or unknown saved value falls back to the browser", () => {
    expect(startLang("both", "en-GB")).toBe("en");
    expect(startLang("both", "ta-IN")).toBe("ta");
  });
});
