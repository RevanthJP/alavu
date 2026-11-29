// Sarvam 402 (credits exhausted) / 429 (rate limited): fall back to Chrome speech + the browser voice,
// with a "Basic speech mode" note, instead of showing an error.
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isQuotaStatus, sarvamFailure, speechModeFor } from "@/lib/fallback";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("fallback rules", () => {
  it("402 and 429 mean fall back; other errors stay errors", () => {
    expect(isQuotaStatus(402)).toBe(true);
    expect(isQuotaStatus(429)).toBe(true);
    for (const s of [400, 401, 403, 500, 503]) expect(isQuotaStatus(s)).toBe(false);
    expect(sarvamFailure("STT", 402, "no credits")).toEqual({ body: { fallback: true, reason: "credits" }, status: 503 });
    expect(sarvamFailure("TTS", 429, "slow down")).toEqual({ body: { fallback: true, reason: "rate" }, status: 503 });
    expect(sarvamFailure("STT", 500, "boom").body).toEqual({ error: "Sarvam STT 500: boom" });
  });

  it("once Sarvam is down the mic uses Chrome speech, or the typed box without it", () => {
    expect(speechModeFor({ sarvamKey: true, sarvamDown: false, browserSpeech: true })).toBe("sarvam");
    expect(speechModeFor({ sarvamKey: true, sarvamDown: true, browserSpeech: true })).toBe("browser");
    expect(speechModeFor({ sarvamKey: true, sarvamDown: true, browserSpeech: false })).toBe("none");
    expect(speechModeFor({ sarvamKey: false, sarvamDown: false, browserSpeech: true })).toBe("browser");
  });
});

function sarvamReplies(status: number) {
  vi.stubEnv("SARVAM_API_KEY", "sk_test_value");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("upstream says no", { status })));
}

describe("API routes", () => {
  it.each([402, 429])("speech-to-text: Sarvam %i -> { fallback: true }, not an error", async (code) => {
    sarvamReplies(code);
    const { POST } = await import("@/app/api/stt/route");
    const fd = new FormData();
    fd.append("audio", new Blob([new Uint8Array(100)], { type: "audio/wav" }), "chunk.wav");
    const res = await POST(new NextRequest("http://x/api/stt", { method: "POST", body: fd }));
    expect(res.status).toBe(503);
    const j = await res.json();
    expect(j.fallback).toBe(true);
    expect(j.error).toBeUndefined();
  });

  it.each([402, 429])("text-to-speech: Sarvam %i -> { fallback: true }", async (code) => {
    sarvamReplies(code);
    const { POST } = await import("@/app/api/tts/route");
    const res = await POST(new NextRequest("http://x/api/tts", { method: "POST", body: JSON.stringify({ text: "Sari" }), headers: { "content-type": "application/json" } }));
    expect(res.status).toBe(503);
    expect((await res.json()).fallback).toBe(true);
  });

  it("other Sarvam failures are still reported as errors", async () => {
    sarvamReplies(500);
    const { POST } = await import("@/app/api/stt/route");
    const fd = new FormData();
    fd.append("audio", new Blob([new Uint8Array(100)], { type: "audio/wav" }), "chunk.wav");
    const res = await POST(new NextRequest("http://x/api/stt", { method: "POST", body: fd }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/Sarvam STT 500/);
  });
});

describe("spoken replies", () => {
  it("after a 402 the browser voice speaks, and Sarvam is not asked again", async () => {
    const spoken: string[] = [];
    class Utt {
      lang = "";
      voice: unknown;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    const synth = { cancel() {}, getVoices: () => [], speak: (u: Utt) => { spoken.push(u.text); u.onend?.(); } };
    vi.stubGlobal("window", { speechSynthesis: synth });
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("SpeechSynthesisUtterance", Utt);
    vi.stubGlobal("navigator", { onLine: true });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ fallback: true, reason: "credits" }), { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);

    const { speak, onServerVoiceDown } = await import("@/lib/speak");
    const down = vi.fn();
    onServerVoiceDown(down);
    await speak("Sari", true);
    expect(down).toHaveBeenCalledTimes(1);
    expect(spoken).toHaveLength(1); // the same reply is still heard, in the browser voice
    await speak("Aamaa", true);
    expect(fetchMock).toHaveBeenCalledTimes(1); // no second Sarvam call
    expect(spoken).toHaveLength(2);
  });
});
