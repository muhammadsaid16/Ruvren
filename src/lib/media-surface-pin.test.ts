// ─── Media surfaces pin the dark ramp (regression guard) ───────────
// The Tailwind name aliases rewrite `black` → --color-bg and `white` →
// --color-fg, which is right for a card sitting on the theme canvas and wrong
// for chrome painted on top of a photo or a video. On `light`/`paper` the focus
// timer's `bg-black/25` veil resolved to oklab(0.98 / 0.25) — a near-white film
// — its `from-black/80 … to-black/70` vignette brightened the wallpaper instead
// of dimming it, and the clock measured 2.07:1 against its own card (16.1:1 on
// the dark themes).
//
// globals.css fixes that with `.on-media`, a subtree that re-declares the dark
// ramp. Re-declaring is mandatory rather than tidy: a custom property holding
// var() is substituted where it is DECLARED, so an alias inherited from :root
// already carries the active theme's value and cannot follow a ramp set below
// it. That is why the pin has to list the palette-family aliases separately
// from the ramp, and why this test scans the focus page for the families it
// paints with: the day someone writes `bg-sky-500` in there, the pin is
// incomplete and the class silently reverts to the light theme's colour.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const CSS = readFileSync(join("src", "app", "globals.css"), "utf8");
const FOCUS_VIEW = readFileSync(join("src", "app", "focus", "_focus-view.tsx"), "utf8");
const FOCUS_MODALS = readFileSync(join("src", "app", "focus", "_focus-modals.tsx"), "utf8");
const FOCUS_PAGE = `${FOCUS_VIEW}\n${FOCUS_MODALS}`;
const SCOPE = "on-media";

type Tokens = Record<string, string>;

/** Every `--color-*: value;` declaration inside a block body. */
function declarations(body: string): Tokens {
  const out: Tokens = {};
  for (const m of body.matchAll(/--color-([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out[m[1]] = m[2].trim();
  }
  return out;
}

/** The body of the first `selector { … }` block in globals.css. */
function rule(selector: string): Tokens {
  const start = CSS.indexOf(`\n${selector} {`);
  expect(start, `${selector} is missing from globals.css`).toBeGreaterThan(-1);
  const open = CSS.indexOf("{", start);
  return declarations(CSS.slice(open, CSS.indexOf("\n}", open)));
}

/** The base (dark) palette: every @theme block merged, aliases last. */
function basePalette(): Tokens {
  const merged: Tokens = {};
  for (const m of CSS.matchAll(/@theme \{([\s\S]*?)\n\}/g)) {
    Object.assign(merged, declarations(m[1]));
  }
  expect(Object.keys(merged).length, "no @theme declarations found").toBeGreaterThan(40);
  return merged;
}

/** var() substitution, the way the browser does it: at the declaring element. */
function resolve(value: string, table: Tokens): string {
  let out = value;
  for (let hop = 0; hop < 5 && out.includes("var("); hop += 1) {
    out = out.replace(/var\(--color-([a-z0-9-]+)\)/g, (_, key: string) => table[key] ?? `__missing:${key}__`);
  }
  return out;
}

/**
 * Palette-family colour utilities in a source file (`bg-emerald-500`,
 * `from-emerald-400`, `border-zinc-900`) — the same families the app aliases in
 * globals.css, and the ones whose values are baked in at :root.
 */
function paletteFamilies(source: string): Set<string> {
  const utilities = "bg|text|border|from|via|to|ring|fill|stroke|divide|outline|decoration|shadow|caret|accent";
  const families =
    "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
  const pattern = new RegExp(`\\b(?:[a-z-]+:)*(?:${utilities})-(${families})-(\\d{2,3})\\b`, "g");
  return new Set([...source.matchAll(pattern)].map((m) => `${m[1]}-${m[2]}`));
}

describe(`media-surface ramp pin (.${SCOPE})`, () => {
  const pinned = rule(`.${SCOPE}`);
  const base = basePalette();

  it("keeps the veil and the ink literal, so no theme can move them", () => {
    // These two are what sits on the photo — the deliberately un-themed names.
    expect(pinned.black).toBe("#000000");
    expect(pinned.white).toBe("#FFFFFF");
  });

  it("mirrors the base palette instead of drifting from it", () => {
    const shared = Object.keys(pinned).filter((key) => key !== "black" && key !== "white");
    expect(shared.length, "the pin declares no ramp tokens").toBeGreaterThan(15);
    const drift = shared.flatMap((key) => {
      if (base[key] === undefined) return [`--color-${key} is not declared in any @theme block`];
      const mine = resolve(pinned[key], pinned);
      const theirs = resolve(base[key], base);
      return mine === theirs ? [] : [`--color-${key}: .${SCOPE}=${mine} but @theme=${theirs}`];
    });
    expect(drift).toEqual([]);
  });

  it("re-declares every palette family the focus page paints with", () => {
    const used = paletteFamilies(FOCUS_PAGE);
    expect(used.size, "no palette utilities found in the focus page").toBeGreaterThan(2);
    const missing = [...used].filter((token) => pinned[token] === undefined);
    expect(missing, `focus/page.tsx paints with unpinned families: ${missing.join(", ")}`).toEqual([]);
  });

  it("is opted into by the focus page and by every dialog it portals to <body>", () => {
    expect(FOCUS_PAGE, `focus/page.tsx never applies .${SCOPE}`).toContain(` ${SCOPE}`);
    // A portal renders outside the root subtree, so each dialog root carries the
    // scope itself; without it the modal veil again washes the page white.
    const dialogRoots = [...FOCUS_PAGE.matchAll(/className="([^"]*z-\[9999\][^"]*)"/g)].map((m) => m[1]);
    expect(dialogRoots.length, "no portaled dialog roots found").toBeGreaterThan(0);
    expect(dialogRoots.filter((cls) => !cls.includes(SCOPE))).toEqual([]);
  });
});
