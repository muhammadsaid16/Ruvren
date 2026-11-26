import type { TranslationKey } from "@/lib/i18n";
// ─── Single source of truth for the theme system ──────────────────
// Consumed by the Zustand store, the settings picker, bundle-colors, and the
// no-flash init script in app/layout.tsx. That script runs before hydration,
// so it needs these as plain data — which is why they live here instead of in
// the "use client" store. Adding a theme means editing this file only.
//
// Kept free of "use client" on purpose: a server component cannot read a
// plain array out of a client module (the import becomes a client reference).

export type ThemeName = "obsidian" | "light";

export interface ThemeDef {
  id: ThemeName;
  /** Display name; ignored when nameKey is set. */
  name: string;
  /** i18n key, for themes whose label is localized. */
  nameKey?: TranslationKey;
  /**
   * Preview swatch colors for the settings picker.
   *
   * These MUST equal what globals.css resolves for the theme — `bg`/`fg` from the
   * active neutral ramp (the root @theme block, or the override inside the
   * [data-theme] block) and `accent` from --color-accent. The settings picker
   * paints the swatch with `bg` and the label/check/ring with `fg`, so a stale
   * value here advertises a colour the app never renders. `theme-tokens.test.ts`
   * fails the build when these drift.
   */
  bg: string;
  accent: string;
  fg: string;
}

export const THEMES: ThemeDef[] = [
  { id: "obsidian",  name: "Obsidian",  nameKey: "theme.obsidian",  bg: "#0b0f17", accent: "#5a5cf5", fg: "#f1f5f9" },
  { id: "light",     name: "Light",     nameKey: "theme.light",     bg: "#F8FAFC", accent: "#0066FF", fg: "#0F172A" },
];

export const THEME_IDS: ThemeName[] = THEMES.map((t) => t.id);

export const DEFAULT_THEME: ThemeName = "obsidian";

/** v1 theme names → their v2 equivalents, so old localStorage prefs keep working. */
export const LEGACY_THEME_MAP: Record<string, ThemeName> = {
  onyx: "obsidian",
  void: "obsidian",
  emerald: "obsidian",
  magma: "obsidian",
  grape: "obsidian",
  aurora: "obsidian",
  midnight: "obsidian",
  nebula: "obsidian",
  matrix: "obsidian",
  ember: "obsidian",
  rosewood: "obsidian",
  cyberpunk: "obsidian",
  arctic: "obsidian",
  sandstone: "obsidian",
  mono: "obsidian",
  paper: "light",
};

/** Map a stored (possibly legacy v1) theme name to a valid v2 theme. */
export function normalizeTheme(t: string | undefined | null): ThemeName {
  if (!t) return DEFAULT_THEME;
  if (LEGACY_THEME_MAP[t]) return LEGACY_THEME_MAP[t];
  return (THEME_IDS as string[]).includes(t) ? (t as ThemeName) : DEFAULT_THEME;
}
