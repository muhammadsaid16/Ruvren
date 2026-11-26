"use client";

import { useT } from "@/lib/i18n";
import { Plus, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CardKind } from "@/lib/db";

// Shared kind selector + per-kind extras for every card create/edit modal:
// BASIC (plain front/back), CLOZE ({{blanks}} hidden until flip),
// CHOICE (multiple-choice options; guaranteed to include correct answer).
export function CardKindFields({
  kind,
  onKindChange,
  choicesText,
  onChoicesTextChange,
  correctAnswer = "",
  onCorrectAnswerChange,
}: {
  kind: CardKind;
  onKindChange: (k: CardKind) => void;
  choicesText: string;
  onChoicesTextChange: (v: string) => void;
  correctAnswer?: string;
  onCorrectAnswerChange?: (v: string) => void;
}) {
  const t = useT();

  const lines = choicesText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const ans = (correctAnswer || "").trim();
  const ansInList = ans
    ? lines.some((l) => l.toLowerCase() === ans.toLowerCase())
    : false;

  const handleAddAnswerToChoices = () => {
    if (!ans || ansInList) return;
    const updated = choicesText.trim() ? `${choicesText.trim()}\n${ans}` : ans;
    onChoicesTextChange(updated);
  };

  return (
    <div className="space-y-2">
      <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("ui.card_type")}</label>
      <div className="grid grid-cols-3 gap-2">
        {(["basic", "cloze", "choice"] as CardKind[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onKindChange(k)}
            className={cn(
              "rounded-xl border px-3 py-2 text-xs font-bold uppercase tracking-widest transition-colors",
              kind === k ? "border-primary bg-primary-container/10 text-primary" : "border-border text-muted-fg hover:border-primary"
            )}
          >
            {k}
          </button>
        ))}
      </div>

      {kind === "cloze" && (
        <p className="text-[10px] uppercase tracking-widest text-muted-fg">
          WRAP EACH BLANK IN {"{{...}}"} — E.G. THE CAPITAL OF FRANCE IS {"{{PARIS}}"}. BLANKS HIDE UNTIL YOU FLIP.
        </p>
      )}

      {kind === "choice" && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-fg">
              {t("cards.choicesList") || "Options / Choices (one per line)"}
            </span>
            {ans && !ansInList && (
              <button
                type="button"
                onClick={handleAddAnswerToChoices}
                className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary transition-colors hover:bg-primary/20"
              >
                <Plus size={10} />
                {t("cards.addAnswerToChoices") || `Add "${ans.slice(0, 16)}"`}
              </button>
            )}
          </div>

          <textarea
            value={choicesText}
            onChange={(e) => onChoicesTextChange(e.target.value)}
            placeholder={
              "Enter all choices, one per line (e.g. Yes / No / Maybe).\nThe correct answer is guaranteed to be in the options."
            }
            rows={3}
            className="w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm font-bold tracking-tight text-fg placeholder:text-muted-fg/60 focus:outline-none"
          />

          {/* Live options preview & answer selector */}
          <div className="rounded-xl border border-border/60 bg-muted/20 p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-fg mb-1.5">
              Options preview (click any option to set as correct answer):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {/* If answer exists but isn't in textarea lines, show it as included */}
              {ans && !ansInList && (
                <span className="inline-flex items-center gap-1 rounded-full border border-success/60 bg-success/15 px-2.5 py-1 text-xs font-bold text-success shadow-sm">
                  <Check size={12} />
                  {ans} (Correct Answer)
                </span>
              )}

              {lines.map((line, idx) => {
                const isSelected = ans && line.toLowerCase() === ans.toLowerCase();
                return (
                  <button
                    key={`${line}-${idx}`}
                    type="button"
                    onClick={() => onCorrectAnswerChange?.(line)}
                    title="Click to set as correct answer"
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold transition-all",
                      isSelected
                        ? "border border-success/60 bg-success/15 text-success shadow-sm"
                        : "border border-border/80 bg-bg text-fg hover:border-primary hover:text-primary hover:bg-primary-container/10"
                    )}
                  >
                    {isSelected && <Check size={12} />}
                    <span>{line}</span>
                    {isSelected && <span className="text-[9px] opacity-80">(Correct)</span>}
                  </button>
                );
              })}

              {lines.length === 0 && !ans && (
                <span className="text-xs text-muted-fg italic">
                  Type choices above or fill the Answer (Back) field
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}