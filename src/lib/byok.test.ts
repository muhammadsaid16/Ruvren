import { describe, expect, it, beforeEach } from "vitest";
import {
  BYOK_PROVIDERS,
  getProviderMeta,
  getBYOKConfig,
  setBYOKConfig,
  clearBYOKConfig,
  hasBYOKKey,
  isBYOKConfigured,
  getBYOKHeaders,
} from "./byok";

describe("BYOK (Bring Your Own Key)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("features Google Gemini as the recommended provider with 1,000 free requests/day note", () => {
    const gemini = getProviderMeta("gemini");
    expect(gemini.recommended).toBe(true);
    expect(gemini.freeTierNote.ar).toContain("1,000 طلب يومياً مجاناً");
    expect(gemini.freeTierNote.en).toContain("1,000 free requests per day");
    expect(gemini.keyUrl).toBe("https://aistudio.google.com/app/apikey");
  });

  it("provides well-known AI providers: gemini, groq, openai, openrouter, anthropic, ollama", () => {
    const ids = BYOK_PROVIDERS.map((p) => p.id);
    expect(ids).toContain("gemini");
    expect(ids).toContain("groq");
    expect(ids).toContain("openai");
    expect(ids).toContain("openrouter");
    expect(ids).toContain("anthropic");
    expect(ids).toContain("ollama");
  });

  it("saves, retrieves, and clears BYOK configuration cleanly in storage", () => {
    expect(hasBYOKKey()).toBe(false);
    expect(isBYOKConfigured(null)).toBe(false);
    expect(getBYOKConfig()).toBeNull();

    setBYOKConfig({
      provider: "gemini",
      apiKey: "AIzaSyFakeGoogleKeyForTesting123",
      model: "gemini-3.8-flash",
    });

    expect(hasBYOKKey()).toBe(true);
    const cfg = getBYOKConfig();
    expect(isBYOKConfigured(cfg)).toBe(true);
    expect(cfg).toEqual({
      provider: "gemini",
      apiKey: "AIzaSyFakeGoogleKeyForTesting123",
      model: "gemini-3.8-flash",
    });

    const headers = getBYOKHeaders();
    expect(headers).toEqual({
      "x-byok-provider": "gemini",
      "x-byok-key": "AIzaSyFakeGoogleKeyForTesting123",
      "x-byok-model": "gemini-3.8-flash",
    });

    clearBYOKConfig();
    expect(hasBYOKKey()).toBe(false);
    expect(getBYOKConfig()).toBeNull();
    expect(getBYOKHeaders()).toEqual({});
  });

  it("supports Ollama without requiring an API key", () => {
    setBYOKConfig({
      provider: "ollama",
      apiKey: "",
      model: "qwen2.5",
    });

    expect(hasBYOKKey()).toBe(true);
    const cfg = getBYOKConfig();
    expect(cfg).toEqual({
      provider: "ollama",
      apiKey: "",
      model: "qwen2.5",
    });
    expect(isBYOKConfigured(cfg)).toBe(true);
    expect(getBYOKHeaders()).toEqual({
      "x-byok-provider": "ollama",
      "x-byok-key": "",
      "x-byok-model": "qwen2.5",
    });
  });
});
