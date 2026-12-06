"use client";

import { cardKind, isCloze, parseClozeSpans, unmaskCloze } from "@/lib/card-kinds";
import { cn } from "@/lib/utils";

export interface ClozeCardTextProps {
  card: {
    front: string;
    back: string;
    kind?: string | null;
  };
  isFlipped: boolean;
  className?: string;
  blankClassName?: string;
  revealedClassName?: string;
  showBackNote?: boolean;
  showAnswerPill?: boolean;
}

export function ClozeCardText({
  card,
  isFlipped,
  className,
  blankClassName,
  revealedClassName,
  showBackNote = true,
  showAnswerPill = false,
}: ClozeCardTextProps) {
  const isClozeType = cardKind(card) === "cloze" || isCloze(card.front);

  if (!isClozeType) {
    return <span className={className}>{isFlipped ? card.back : card.front}</span>;
  }

  const spans = parseClozeSpans(card.front);

  if (!isFlipped) {
    return (
      <span className={className}>
        {spans.map((span, idx) =>
          span.isBlank ? (
            <span
              key={idx}
              className={cn(
                "inline-flex items-center mx-1 px-2.5 py-0.5 rounded-md border-2 border-dashed border-primary/50 bg-primary-container/20 text-primary font-mono text-[0.95em] font-bold tracking-normal select-none shadow-sm",
                blankClassName
              )}
            >
              {span.hint ? `[ ... (${span.hint}) ]` : "[ ... ]"}
            </span>
          ) : (
            <span key={idx}>{span.text}</span>
          )
        )}
      </span>
    );
  }

  // When flipped / revealed:
  const blanks = spans.filter((s) => s.isBlank);
  const rawAnswers = blanks.map((s) => s.text.trim().toLowerCase());
  const trimmedBack = (card.back || "").trim().toLowerCase();
  const unmaskedFront = unmaskCloze(card.front).trim().toLowerCase();

  // Does card.back provide extra notes beyond just repeating the blank or the full sentence?
  const hasExtraBack =
    Boolean(trimmedBack) &&
    !rawAnswers.includes(trimmedBack) &&
    trimmedBack !== rawAnswers.join(", ") &&
    trimmedBack !== unmaskedFront;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="leading-relaxed">
        {spans.map((span, idx) =>
          span.isBlank ? (
            <span
              key={idx}
              className={cn(
                "inline-flex items-center mx-1 px-2.5 py-0.5 rounded-md border border-primary/40 bg-primary-container/30 text-primary font-extrabold underline decoration-primary/50 shadow-sm",
                revealedClassName
              )}
            >
              {span.text}
            </span>
          ) : (
            <span key={idx}>{span.text}</span>
          )
        )}
      </div>

      {showAnswerPill && blanks.length > 0 && (
        <div className="flex justify-center pt-1">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/30 text-xs font-bold text-primary">
            Answer: {blanks.map((b) => b.text).join(", ")}
          </span>
        </div>
      )}

      {showBackNote && hasExtraBack && (
        <div className="mt-4 rounded-xl border border-border/60 bg-muted/25 p-3.5 text-sm font-normal text-muted-fg text-center leading-relaxed">
          {card.back}
        </div>
      )}
    </div>
  );
}
