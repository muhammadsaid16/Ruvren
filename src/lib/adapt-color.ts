// ─── Theme-adaptive element colors (OKLCH Perceptual Color Engine) ──────────
// Subject / bundle / deck colors are persisted hex seeds (user-chosen data
// identity). This module adapts a stored hex seed to the active theme at
// *render* time using the OKLCH / Oklab color model (CSS Color Module Level 4).
//
// Unlike legacy HSL math which distorts perceived brightness and washes out
// colors into chalky pastel, OKLCH provides uniform perceptual lightness
// and preserves vibrant Chroma across all hues.

export interface Hsl {
  h: number; // 0-360
  s: number; // 0-100
  l: number; // 0-100
}

export interface Oklch {
  L: number; // 0-1 (Lightness)
  C: number; // 0-0.4 (Chroma)
  H: number; // 0-360 (Hue)
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Canonical "#rrggbb" validation regex — shared with lib/validations.ts so
 *  the accepted color format lives in exactly one place. */
export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function hexToRgb(hex: string): [number, number, number] | null {
  if (!hex || typeof hex !== "string") return null;
  let h = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

/** Parse #rgb / #rrggbb (with or without #). Returns null when invalid. */
export function hexToHsl(hex: string | null | undefined): Hsl | null {
  if (!hex || typeof hex !== "string") return null;
  let h = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(h)) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue = 0;
  if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) hue = ((b - r) / d + 2) * 60;
  else hue = ((r - g) / d + 4) * 60;
  return { h: hue, s: s * 100, l: l * 100 };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0, g = 0, b = 0;
  if (hh < 60) { r = c; g = x; }
  else if (hh < 120) { r = x; g = c; }
  else if (hh < 180) { g = c; b = x; }
  else if (hh < 240) { g = x; b = c; }
  else if (hh < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${to(r)}${to(g)}${to(b)}`;
}

// ─── OKLCH & Oklab Perceptual Equations (Björn Ottosson, 2020) ──────────────

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

export function rgbToOklch(r: number, g: number, b: number): Oklch {
  const lr = srgbToLinear(r / 255);
  const lg = srgbToLinear(g / 255);
  const lb = srgbToLinear(b / 255);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const b_ = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;

  const C = Math.sqrt(a * a + b_ * b_);
  let H = Math.atan2(b_, a) * (180 / Math.PI);
  if (H < 0) H += 360;

  return { L, C, H };
}

function oklchToLinearRgb(L: number, C: number, H: number): [number, number, number] {
  const hRad = H * (Math.PI / 180);
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  return [lr, lg, lb];
}

/** Check if linear RGB coordinates fit cleanly within sRGB gamut */
function inGamut(lr: number, lg: number, lb: number): boolean {
  const eps = 0.0001;
  return lr >= -eps && lr <= 1 + eps && lg >= -eps && lg <= 1 + eps && lb >= -eps && lb <= 1 + eps;
}

/** Convert OKLCH to hex with gamut mapping (binary-searches chroma to fit display) */
export function oklchToHex(L: number, C: number, H: number): string {
  let [lr, lg, lb] = oklchToLinearRgb(L, C, H);

  // CSS Color 4 Gamut Mapping: reduce Chroma while preserving Lightness and Hue
  if (!inGamut(lr, lg, lb)) {
    let low = 0;
    let high = C;
    for (let i = 0; i < 8; i++) {
      const mid = (low + high) / 2;
      const [testLr, testLg, testLb] = oklchToLinearRgb(L, mid, H);
      if (inGamut(testLr, testLg, testLb)) {
        low = mid;
        lr = testLr;
        lg = testLg;
        lb = testLb;
      } else {
        high = mid;
      }
    }
  }

  const r = Math.round(linearToSrgb(lr) * 255);
  const g = Math.round(linearToSrgb(lg) * 255);
  const b = Math.round(linearToSrgb(lb) * 255);

  const to = (v: number) => clamp(v, 0, 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function hexToOklch(hex: string | null | undefined): Oklch | null {
  const rgb = hex ? hexToRgb(hex) : null;
  if (!rgb) return null;
  return rgbToOklch(rgb[0], rgb[1], rgb[2]);
}

/**
 * Perceived brightness of a hex color (0-255) via the broadcast luma weights.
 */
export function perceivedBrightness(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
}

/** Relative luminance of a hex color (0-1), for WCAG contrast maths. */
export function hexLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const lr = srgbToLinear(rgb[0] / 255);
  const lg = srgbToLinear(rgb[1] / 255);
  const lb = srgbToLinear(rgb[2] / 255);
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

const LIGHT_THEMES: ReadonlySet<string> = new Set(["light"]);
const KNOWN_THEMES: ReadonlySet<string> = new Set(["obsidian", "light"]);

/**
 * Adapt a stored element color seed to the active theme using the OKLCH
 * perceptual color model.
 *
 * - Dark themes & Mono: targets perceptual Lightness L ~ 0.74 and preserves
 *   high Chroma (vibrancy C >= 0.16) so colors pop with clarity against
 *   dark backgrounds and NEVER appear washed out or chalky.
 *   In Mono theme: user subjects and chart data retain their distinct vibrant
 *   colors on top of the sleek monochrome UI frame (Linear/Raycast style).
 * - Light & Paper themes: targets perceptual Lightness L ~ 0.44 and rich Chroma,
 *   guaranteeing crisp WCAG AA contrast (>= 4.5:1) without turning into muddy brown.
 * - Neutrals (C < 0.02): adjusted along the lightness axis without artificial hue drift.
 * - Unknown/invalid input: passed through untouched.
 */
export function adaptColor(
  seed: string | null | undefined,
  theme: string | null | undefined
): string {
  if (!seed || typeof seed !== "string") return seed as unknown as string;
  const t = theme ?? "";
  if (!KNOWN_THEMES.has(t)) return seed;

  const oklch = hexToOklch(seed);
  if (!oklch) return seed;

  const isLight = LIGHT_THEMES.has(t);
  const { C, H } = oklch;

  // Neutrals (grayscale seeds with near-zero chroma)
  if (C < 0.02) {
    if (isLight) {
      return "#374151"; // crisp dark charcoal on light canvas
    }
    return "#E4E4E7"; // bright silver/white on dark/mono canvas
  }

  if (isLight) {
    // Light themes (Canvas L ~ 0.97): Target deep, saturated jewel tones
    // Lightness L ~ 0.44 gives >= 4.5:1 contrast against white/paper canvas
    const targetL = 0.44;
    const targetC = clamp(Math.max(C, 0.16), 0.14, 0.24);
    return oklchToHex(targetL, targetC, H);
  }

  // Dark themes & Mono (Canvas L ~ 0.06 - 0.12):
  // Target luminous, vibrant, electric tones that never look washed out ("باهتة")
  // Lightness L ~ 0.74 gives >= 7:1 contrast against dark/mono canvas
  const targetL = 0.74;
  const targetC = clamp(Math.max(C, 0.17), 0.15, 0.26);
  return oklchToHex(targetL, targetC, H);
}

/** Adapt, then append a hex-alpha suffix (e.g. "1f") to the adapted color. */
export function adaptAlpha(
  seed: string | null | undefined,
  theme: string | null | undefined,
  alpha: string
): string {
  const base = adaptColor(seed, theme);
  if (typeof base !== "string" || !HEX_COLOR_RE.test(base)) return `${seed}${alpha}`;
  return `${base}${alpha}`;
}
