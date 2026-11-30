// First run: the tour never forces practice, and the Home hint follows the screen language.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { HomeMic, homeHint, Tour } from "@/components/screens";
import { LangContext } from "@/components/ui";

const inLang = (lang: "ta" | "en", el: React.ReactElement) => renderToStaticMarkup(h(LangContext.Provider, { value: lang }, el));

describe("tour", () => {
  it("last step offers 'Try a practice order' and 'Skip'", () => {
    vi.spyOn(console, "error").mockImplementation(() => {}); // useLayoutEffect warning on the server render
    const html = inLang("en", h(Tour, { onDone: () => {}, onSkip: () => {}, startAt: 3 }));
    expect(html).toContain("Try a practice order");
    expect(html).toContain("Skip");
    expect(html).not.toContain("Start practice");
    const ta = inLang("ta", h(Tour, { onDone: () => {}, onSkip: () => {}, startAt: 3 }));
    expect(ta).toContain("பயிற்சி ஆர்டர் செய்து பார்");
    expect(ta).toContain("தவிர்");
  });
});

describe("Home hint", () => {
  it("follows the language toggle", () => {
    expect(homeHint("en")).toBe("Try saying: 'Priya, new blouse'");
    expect(homeHint("ta")).toBe("சொல்லுங்க: 'Priya, new blouse'");
  });

  it("is what Home shows", () => {
    const props = { listening: false, talking: false, holding: false, mode: "auto" as const, enabled: true, noise: null, prompt: undefined, onMic: () => {}, onHoldStart: () => {}, onHoldEnd: () => {}, onMode: () => {}, onMicOff: () => {}, typed: null };
    expect(inLang("en", h(HomeMic, { ...props, hint: homeHint("en") }))).toContain("Try saying: &#x27;Priya, new blouse&#x27;");
    expect(inLang("ta", h(HomeMic, { ...props, hint: homeHint("ta") }))).toContain("சொல்லுங்க: &#x27;Priya, new blouse&#x27;");
  });
});
