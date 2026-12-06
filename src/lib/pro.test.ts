import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  isProActive,
  getProPlan,
  getAiDailyUsage,
  recordAiUsage,
  getAiRemainingUses,
  canUseAiFeature,
  hasBYOKActive,
  PRO_FEATURES,
  isGracePeriodActive,
} from "./pro";
import { STORAGE_KEYS } from "./storage-keys";

describe("Ruvren Free & BYOK Access State", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("all platform features are unlocked and free by default", () => {
    expect(isProActive()).toBe(true);
    expect(getProPlan()).toBeNull();
    expect(isGracePeriodActive()).toBe(false);
  });

  it("controls AI feature access strictly via BYOK key configuration", () => {
    // No BYOK key set -> AI feature blocked until key is provided
    expect(hasBYOKActive()).toBe(false);
    expect(canUseAiFeature()).toBe(false);
    expect(getAiRemainingUses()).toBe(0);

    // User sets their personal key (e.g. Google Gemini / OpenAI)
    localStorage.setItem(STORAGE_KEYS.byokApiKey, "AIzaSyFakeGoogleKeyForTesting123");
    expect(hasBYOKActive()).toBe(true);
    expect(canUseAiFeature()).toBe(true);
    expect(getAiRemainingUses()).toBe(1000);
  });

  it("allows AI features when Ollama is selected without an API key", () => {
    localStorage.setItem(STORAGE_KEYS.byokProvider, "ollama");
    expect(hasBYOKActive()).toBe(true);
    expect(canUseAiFeature()).toBe(true);
    expect(getAiRemainingUses()).toBe(1000);
  });

  it("tracks local AI usage counters per calendar day without imposing server caps", () => {
    expect(getAiDailyUsage()).toBe(0);
    recordAiUsage();
    expect(getAiDailyUsage()).toBe(1);
    recordAiUsage();
    expect(getAiDailyUsage()).toBe(2);
  });

  it("prunes retired per-month usage keys on read", async () => {
    vi.resetModules();
    const fresh = await import("./pro");

    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");
    const liveKey = `ruvren:ai_usage_${y}_${m}_${d}`;
    const retiredKey = `ruvren:ai_usage_${y}_${m}`;

    localStorage.setItem(retiredKey, "99");
    localStorage.setItem(liveKey, "2");
    expect(fresh.getAiDailyUsage()).toBe(2);
    expect(localStorage.getItem(retiredKey)).toBeNull();
    expect(localStorage.getItem(liveKey)).toBe("2");
  });

  it("exports valid feature descriptions indicating free availability", () => {
    expect(PRO_FEATURES.ai.feature).toBe("ai");
    expect(PRO_FEATURES.exam.feature).toBe("exam");
    expect(PRO_FEATURES.audio.feature).toBe("audio");
    expect(PRO_FEATURES.sharing.feature).toBe("sharing");
    expect(PRO_FEATURES.exam.descEn).toContain("100% free");
    expect(PRO_FEATURES.audio.descEn).toContain("100% free");
  });
});
