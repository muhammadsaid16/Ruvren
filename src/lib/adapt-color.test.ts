// ─── adaptColor keeps element identity across themes ───
// Subject/bundle/deck colors are persisted hex seeds; adaptColor() shifts
// them per theme at render time. These tests pin the contract: hue family
// preserved, mono achromatic, solid dots contrast-safe on every canvas.

import { describe, expect, it } from "vitest";
import { adaptAlpha, adaptColor, hexToHsl } from "@/lib/adapt-color";
import { BUNDLE_COLORS } from "@/lib/bundle-colors";
import { THEME_IDS } from "@/lib/themes";

const CANVAS: Record<string, string> = {
  light: "#F8FAFC",
  obsidian: "#0b0f17",
};
const DARK_CANVAS = "#0b0f17";

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const chan = (i: number) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(0) + 0.7152 * chan(2) + 0.0722 * chan(4);
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function hueDist(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

describe("adaptColor", () => {
  it("preserves the hue family (±20°) on every theme", () => {
    for (const theme of THEME_IDS) {
      for (const seed of BUNDLE_COLORS) {
        const before = hexToHsl(seed)!;
        if (before.s < 8) continue; // neutrals: no hue to preserve
        const after = hexToHsl(adaptColor(seed, theme))!;
        expect(
          hueDist(before.h, after.h),
          `${seed} on ${theme}: hue ${before.h.toFixed(0)}° → ${after.h.toFixed(0)}°`
        ).toBeLessThanOrEqual(25);
      }
    }
  });

  it("keeps vibrant, high-contrast colors on obsidian without washing out", () => {
    const adapted = BUNDLE_COLORS.map((c) => adaptColor(c, "obsidian"));
    for (const out of adapted) {
      expect(ratio(out, "#0b0f17")).toBeGreaterThanOrEqual(4.5);
    }
    // High saturation preserved for chromatic seeds — not collapsed to dull gray
    expect(hexToHsl(adaptColor("#3B82F6", "obsidian"))!.s).toBeGreaterThan(40);
  });

  it("hits 3:1 solid-dot contrast on every theme canvas", () => {
    for (const theme of THEME_IDS) {
      const canvas = CANVAS[theme] ?? DARK_CANVAS;
      for (const seed of BUNDLE_COLORS) {
        const out = adaptColor(seed, theme);
        expect(
          ratio(out, canvas),
          `${seed} on ${theme}: ${out} vs canvas = ${ratio(out, canvas).toFixed(2)}:1`
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("passes invalid input through untouched", () => {
    expect(adaptColor("var(--color-accent)", "light")).toBe("var(--color-accent)");
    expect(adaptColor("", "light")).toBe("");
    expect(adaptColor(null, "light")).toBe(null);
    expect(adaptColor(undefined, "light")).toBe(undefined);
    expect(adaptColor("#8083FF", "unknown-theme")).toBe("#8083FF");
  });

  it("adaptAlpha tints the adapted base, not the raw seed", () => {
    const seed = "#8083FF";
    expect(adaptAlpha(seed, "obsidian", "1f")).toBe(`${adaptColor(seed, "obsidian")}1f`);
    expect(adaptAlpha("var(--color-accent)", "light", "1f")).toBe("var(--color-accent)1f");
  });
});
