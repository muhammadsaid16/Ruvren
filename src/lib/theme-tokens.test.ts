// ─── Every theme must render readable text (regression guard) ───
// The 12 [data-theme] blocks in globals.css are hand-written data: nothing in the
// build validates them, and Tailwind will happily ship a token pair whose
// foreground and background are the same colour. That is what actually happened —
// in 7 themes --color-accent-fg was a near-white label on a near-white pastel
// accent (1.04:1–1.82:1), --color-outline was 2.45:1 on the light canvas, and
// --color-on-primary-container was under 4.5:1 in 6 themes.
//
// This test resolves the real cascade out of globals.css (root @theme ramp, then
// the [data-theme] override) and asserts WCAG AA for every text-on-background
// role the design system documents, so a bad token fails at review time instead
// of on a user's screen.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { THEMES, THEME_IDS } from "@/lib/themes";

type Tokens = Record<string, string>;

const CSS = readFileSync(join("src", "app", "globals.css"), "utf8");

/** Every `--color-*: value;` declaration inside a block body. */
function declarations(body: string): Tokens {
  const out: Tokens = {};
  for (const m of body.matchAll(/--color-([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out[m[1]] = m[2].trim();
  }
  return out;
}

/**
 * The root palette. globals.css opens with a single @theme block holding the
 * neutral ramp + semantic roles; later @theme blocks only add type scale,
 * spacing and the legacy Tailwind name aliases.
 */
function rootTokens(): Tokens {
  const start = CSS.indexOf("@theme {");
  const body = CSS.slice(start, CSS.indexOf("\n}", start));
  return declarations(body);
}

/** One `[data-theme="id"] { ... }` override block. */
function themeTokens(id: string): Tokens {
  const start = CSS.indexOf(`[data-theme="${id}"]`);
  if (start < 0) return {};
  const open = CSS.indexOf("{", start);
  return declarations(CSS.slice(open, CSS.indexOf("\n}", open)));
}

/** What the browser actually computes for a theme: root ramp + theme overrides. */
function resolve(id: string): Tokens {
  return { ...rootTokens(), ...themeTokens(id) };
}


// ─── colour maths ───────────────────────────────────────────────────────
function toRgb(value: string): [number, number, number] | null {
  const hex = value.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(hex)) return null; // skip rgba() etc.
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function luminance([r, g, b]: [number, number, number]): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrastRatio(a: string, b: string): number | null {
  const fg = toRgb(a), bg = toRgb(b);
  if (!fg || !bg) return null;
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * The text/background roles the QI v2 design system promises. Every one of these
 * is body-size text somewhere in the app, so all of them owe WCAG AA (4.5:1) —
 * not just the obvious fg/bg pair.
 */
const TEXT_PAIRS: Array<[fg: string, bg: string, role: string]> = [
  ["fg", "bg", "body text on the canvas"],
  ["fg", "surface", "body text on cards"],
  ["muted-fg", "bg", "secondary text on the canvas"],
  ["muted-fg", "surface", "secondary text on cards"],
  ["outline", "bg", "labels + metadata on the canvas"],
  ["outline", "surface", "labels + metadata on cards"],
  ["outline", "surface-raised", "labels + metadata in modals and raised surfaces"],
  ["primary", "bg", "accent text and links on the canvas"],
  ["primary", "surface", "accent text and links on cards"],
  ["on-primary-container", "primary-container", "label on a filled primary button"],
  ["accent-fg", "accent", "label on an accent fill"],
  ["secondary", "surface", "success text on cards"],
  ["tertiary", "surface", "warning text on cards"],
  ["error", "surface", "error text on cards"],
];

const AA = 4.5;

describe("theme text contrast (WCAG AA 4.5:1)", () => {
  for (const id of THEME_IDS) {
    it(`${id} keeps every documented text role legible`, () => {
      const tokens = resolve(id);
      const failures = TEXT_PAIRS.flatMap(([fgRole, bgRole, role]) => {
        const fg = tokens[fgRole];
        const bg = tokens[bgRole];
        if (!fg || !bg) return [`${role}: missing --color-${!fg ? fgRole : bgRole}`];
        const ratio = contrastRatio(fg, bg);
        if (ratio === null) return []; // non-hex token (rgba border, etc.)
        return ratio < AA
          ? [`${role}: ${fg} on ${bg} = ${ratio.toFixed(2)}:1 (needs ${AA})`]
          : [];
      });
      expect(failures).toEqual([]);
    });
  }

  it("defines an override block for every catalogued theme", () => {
    for (const id of THEME_IDS) {
      expect(Object.keys(themeTokens(id)).length, `${id} has no [data-theme] block`).toBeGreaterThan(8);
    }
  });
});

describe("theme catalogue matches the stylesheet", () => {
  // themes.ts feeds the settings picker's swatches and the document-level
  // no-flash script; globals.css feeds the actual paint. When they drift the
  // picker advertises a colour you never get — which is exactly what shipped:
  // 8 of 12 dark swatches claimed #111316 while the canvas paints #0B1220.
  for (const theme of THEMES) {
    it(`${theme.id} swatch equals its resolved tokens`, () => {
      const tokens = resolve(theme.id);
      expect(theme.bg.toLowerCase(), `${theme.id} bg swatch`).toBe(tokens.bg.toLowerCase());
      expect(theme.accent.toLowerCase(), `${theme.id} accent swatch`).toBe(tokens.accent.toLowerCase());
      expect(theme.fg.toLowerCase(), `${theme.id} fg swatch`).toBe(tokens.fg.toLowerCase());
    });
  }

  it("no two themes resolve to the same canvas + accent", () => {
    const seen = new Map<string, string>();
    for (const id of THEME_IDS) {
      const tokens = resolve(id);
      const key = `${tokens.bg}|${tokens.primary}`.toLowerCase();
      expect(seen.has(key), `${id} is visually identical to ${seen.get(key)}`).toBe(false);
      seen.set(key, id);
    }
  });
});

describe("brand identity tokens & accessibility", () => {
  it("maps brand palette (#0A84FF, #0B1220, #F8FAFC) and Sora typography tokens", () => {
    const root = rootTokens();
    expect(root.bg.toLowerCase()).toBe("#0b1220");
    expect(root.fg.toLowerCase()).toBe("#f8fafc");
    expect(root["primary-container"].toLowerCase()).toBe("#0a84ff");

    // Sora in typography tokens
    expect(CSS).toMatch(/--font-sans:\s*"Sora"/);
    expect(CSS).toMatch(/--font-display:\s*"Sora"/);

    // Light theme uses light paper (#F8FAFC) canvas
    const light = resolve("light");
    expect(light.bg.toLowerCase()).toBe("#f8fafc");
  });

  it("satisfies WCAG 2.1 AA contrast on Light (#F8FAFC) and Dark (#0B1220) core typography", () => {
    const root = rootTokens();
    const light = resolve("light");

    // Dark canvas: #F8FAFC on #0B1220
    const darkRatio = contrastRatio(root.fg, root.bg);
    expect(darkRatio).not.toBeNull();
    expect(darkRatio!).toBeGreaterThanOrEqual(AA);

    // Light canvas: #0F172A on #F8FAFC
    const lightRatio = contrastRatio(light.fg, light.bg);
    expect(lightRatio).not.toBeNull();
    expect(lightRatio!).toBeGreaterThanOrEqual(AA);
  });

  it("falls back to solid surfaces and disables blur under prefers-reduced-transparency", () => {
    const mediaRegex = /@media\s*\(prefers-reduced-transparency:\s*reduce\)[\s\S]*?backdrop-filter:\s*none\s*!important[\s\S]*?var\(--color-surface-raised\)/;
    expect(mediaRegex.test(CSS)).toBe(true);
    expect(CSS).toMatch(/\[data-reduced-transparency="true"\]/);
  });
});

