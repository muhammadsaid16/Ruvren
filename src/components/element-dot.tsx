// ─── Element dot — theme-adaptive data-color swatch ─────────────
// Wraps any stored subject/bundle/deck hex seed so dots, rails, chart
// strokes and graph nodes re-render per theme (mono → gray, light/paper →
// darkened, dark → lightened). Pure presentational: the seed is untouched.
//
// Non-hex values (e.g. "var(--color-accent)" fallbacks) have no hue to
// adapt, so they pass through verbatim instead of hitting the fallback.
"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { adaptColor, hexToHsl } from "@/lib/adapt-color";
import { BUNDLE_COLORS } from "@/lib/bundle-colors";

export function useElementColor(
  seed: string | null | undefined,
  fallback = "#8083FF"
): string {
  const theme = useAppStore((s) => s.theme);
  return useMemo(() => {
    const raw = seed || fallback;
    // CSS vars / non-hex tokens carry no seed hue — render as-is.
    if (raw.trim().startsWith("var(") || !hexToHsl(raw)) return raw;
    const isPreset = BUNDLE_COLORS.some((c) => c.toUpperCase() === raw.toUpperCase());
    return isPreset ? adaptColor(raw, theme) : raw;
  }, [seed, fallback, theme]);
}

export function ElementDot({
  color,
  fallback = "#8083FF",
  className = "h-2.5 w-2.5 shrink-0 rounded-full",
}: {
  color: string | null | undefined;
  fallback?: string;
  className?: string;
}) {
  const adapted = useElementColor(color, fallback);
  return <span className={className} style={{ backgroundColor: adapted }} aria-hidden />;
}
