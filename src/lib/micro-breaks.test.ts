import { describe, it, expect } from "vitest";
import { MICRO_BREAK_TIPS, getRandomBreakTip } from "./micro-breaks";

describe("MICRO_BREAK_TIPS", () => {
  it("ships a non-empty pool with unique ids and both languages", () => {
    expect(MICRO_BREAK_TIPS.length).toBeGreaterThanOrEqual(5);
    const ids = new Set(MICRO_BREAK_TIPS.map((t) => t.id));
    expect(ids.size).toBe(MICRO_BREAK_TIPS.length);
    for (const tip of MICRO_BREAK_TIPS) {
      expect(tip.en.trim().length).toBeGreaterThan(0);
      expect(tip.ar.trim().length).toBeGreaterThan(0);
      // Arabic must be a real translation, not an English copy.
      expect(tip.ar).toMatch(/[؀-ۿ]/);
    }
  });

  it("contains no en/em dashes in any visible string", () => {
    for (const tip of MICRO_BREAK_TIPS) {
      expect(tip.en).not.toMatch(/[—–]/);
      expect(tip.ar).not.toMatch(/[—–]/);
    }
  });
});

describe("getRandomBreakTip", () => {
  it("returns a tip from the pool in the requested language", () => {
    const en = getRandomBreakTip();
    expect(MICRO_BREAK_TIPS.some((t) => t.en === en)).toBe(true);

    const ar = getRandomBreakTip("ar");
    expect(MICRO_BREAK_TIPS.some((t) => t.ar === ar)).toBe(true);
  });

  it("is deterministic with an injected rng and covers both ends", () => {
    expect(getRandomBreakTip("en", () => 0)).toBe(MICRO_BREAK_TIPS[0].en);
    const last = MICRO_BREAK_TIPS[MICRO_BREAK_TIPS.length - 1];
    expect(getRandomBreakTip("en", () => 0.9999999)).toBe(last.en);
    // A rng returning exactly 1 must clamp to the last tip, not crash.
    expect(getRandomBreakTip("en", () => 1)).toBe(last.en);
  });
});
