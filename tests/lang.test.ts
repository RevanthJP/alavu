import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { L, LabelLang, LangContext, LangToggle, useT } from "@/components/ui";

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
