"use client";

import { cn } from "@/lib/utils";

type Tone = "dark" | "light";

// ─── Quiet grammatical-category subtitle ─────────────────────
// Sits ABOVE the headword (or in the card's top corner area), never between
// the word and its meaning — a pill badge there reads as clutter and splits
// the word from what it means.
export function CardTypeLabel({
  type,
  tone = "light",
  className,
}: {
  type?: string | null;
  tone?: Tone;
  className?: string;
}) {
  const label = type?.trim();
  if (!label) return null;
  return (
    <p
      className={cn(
        "text-[11px] font-semibold uppercase tracking-[0.18em]",
        tone === "dark" ? "text-on-primary-container/60" : "text-muted-fg/70",
        className
      )}
    >
      {label}
    </p>
  );
}

// ─── Chunk highlighter ────────────────────────────────────────
// Bolds the first case-insensitive occurrence of the English chunk inside
// the example sentence (highlighter style). Falls back to plain text when
// the chunk is absent — e.g. cloze cards whose back is a full statement.
function renderHighlighted(text: string, highlight: string | null | undefined, dark: boolean) {
  const needle = highlight?.trim() ?? "";
  if (needle.length < 2) return text;
  const idx = text.toLowerCase().indexOf(needle.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <strong
        className={cn(
          "font-extrabold not-italic underline decoration-2 underline-offset-2",
          dark ? "text-on-primary-container decoration-on-primary-container/60" : "text-primary decoration-primary/50"
        )}
      >
        {text.slice(idx, idx + needle.length)}
      </strong>
      {text.slice(idx + needle.length)}
    </>
  );
}

export interface CardExampleProps {
  card: {
    meaning?: string | null;
    example?: string | null;
  };
  /** The English chunk to spotlight inside the example (usually card.back). */
  highlight?: string | null;
  /** "dark" = rendered on primary-container surfaces (review back, flipped tiles). */
  tone?: Tone;
  /** Tighter spacing for dense grids. */
  compact?: boolean;
  className?: string;
}

/**
 * Meaning + example for vocab-chunk cards. The meaning runs directly in soft
 * gray (no "MEANING" label eating space); the example lives in its own soft
 * box with the chunk highlighted. Renders nothing when the card has neither,
 * so legacy cards are unaffected.
 */
export function CardExample({ card, highlight, tone = "light", compact = false, className }: CardExampleProps) {
  const meaning = card.meaning?.trim() || null;
  const example = card.example?.trim() || null;
  if (!meaning && !example) return null;

  const dark = tone === "dark";
  return (
    <div className={cn("w-full", compact ? "mt-2 space-y-2" : "mt-3 space-y-2.5", className)}>
      {meaning && (
        <p
          className={cn(
            "leading-relaxed tracking-tight",
            compact ? "text-xs" : "text-sm",
            dark ? "text-on-primary-container/75" : "text-muted-fg"
          )}
        >
          {meaning}
        </p>
      )}
      {example && (
        <div
          className={cn(
            "rounded-xl border px-3.5 text-start",
            compact ? "py-2" : "py-2.5",
            dark
              ? "border-on-primary-container/20 bg-black/15"
              : "border-border/70 bg-muted/50"
          )}
        >
          <p
            className={cn(
              "mb-1 text-[10px] font-bold uppercase tracking-[0.16em]",
              dark ? "text-on-primary-container/55" : "text-muted-fg/60"
            )}
          >
            Example in context
          </p>
          <p
            className={cn(
              "italic leading-relaxed tracking-tight",
              compact ? "text-xs" : "text-sm",
              dark ? "text-on-primary-container/90" : "text-fg/85"
            )}
          >
            “{renderHighlighted(example, highlight, dark)}”
          </p>
        </div>
      )}
    </div>
  );
}
