// ─── No colour utility may bypass the theme (regression guard) ───
// The design system offers a token for every semantic role, but the components
// were written against Tailwind's stock palette instead (amber-500, emerald-400,
// purple-500, …). Only some families had been aliased back to tokens, so 448 of
// 533 colour utilities — 84% — stayed frozen on Tailwind's defaults and the Pro
// badge, upgrade CTAs and admin accents ignored whichever theme was active.
//
// globals.css closes that gap by aliasing every family in use to a live token.
// This test scans the source for palette-style classes (`<family>-<shade>`) and
// fails if any used family has no alias — so a future `bg-rose-500` cannot land
// and quietly refuse to recolour with the theme.
//
// It only looks at families Tailwind actually ships, which keeps non-colour
// utilities (`text-xs`, `border-b`, `leading-tight`, …) out of the report.
// Literal hexes are a separate question — bundle colours are data and stay hex.

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const COLOR_UTILITIES = [
  "bg", "text", "border", "from", "via", "to", "ring", "fill", "stroke",
  "divide", "outline", "decoration", "shadow", "caret", "accent",
];

/** Tailwind's built-in colour families. Anything else with a numeric shade is ignored. */
const PALETTE_FAMILIES = [
  "slate", "gray", "zinc", "neutral", "stone",
  "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal",
  "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose",
];

/** Every `--color-<family>-<shade>` declared or aliased in globals.css. */
function aliasedTokens(): Set<string> {
  const css = readFileSync(join("src", "app", "globals.css"), "utf8");
  return new Set(
    [...css.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]),
  );
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

function unthemedPaletteUsages(): Map<string, number> {
  const aliased = aliasedTokens();
  const pattern = new RegExp(
    `\\b(?:[a-z-]+:)*(?:${COLOR_UTILITIES.join("|")})-(${PALETTE_FAMILIES.join("|")})-(\\d{2,3})\\b`,
    "g",
  );
  const offenders = new Map<string, number>();
  for (const file of sourceFiles(join("src"))) {
    for (const m of readFileSync(file, "utf8").matchAll(pattern)) {
      const token = `${m[1]}-${m[2]}`;
      if (!aliased.has(token)) offenders.set(token, (offenders.get(token) || 0) + 1);
    }
  }
  return offenders;
}

describe("theme palette coverage", () => {
  it("aliases every Tailwind colour family in use", () => {
    const offenders = unthemedPaletteUsages();
    const report = [...offenders.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([token, count]) => `${token} x${count}`)
      .join(", ");
    expect(offenders.size, `unthemed palette utilities: ${report}`).toBe(0);
  });

  it("keeps a token for every semantic role the theme blocks set", () => {
    // The roles below are what components read; dropping one silently reverts
    // those elements to an inherited/initial colour.
    const css = readFileSync(join("src", "app", "globals.css"), "utf8");
    const declared = new Set(
      [...css.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]),
    );
    const required = [
      "primary", "primary-container", "on-primary-container", "accent", "accent-fg",
      "secondary", "tertiary", "error", "danger", "info", "warning", "success",
      "on-color", "premium", "premium-strong", "flow",
      "bg", "fg", "muted", "muted-fg", "outline", "surface", "border",
    ];
    expect(required.filter((r) => !declared.has(r))).toEqual([]);
  });
});
