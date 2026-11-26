"use client";

// ─── Closest to Forgetting (Home dashboard) ──────────────────────
// Two jobs in one card, because they are the same question asked two ways:
//   • left alone, it ranks the cards closest to oblivion by how soon their own
//     recall probability crosses FORGET_THRESHOLD (70%) — not by due date —
//     including cards that were never reviewed at all, whose own due moment is
//     the clock (they are the least-known cards in the collection, so hiding
//     them was how a whole late backlog stayed off this list);
//   • typed into, it becomes a search across the whole collection, so any
//     specific card can be found and inspected instead of hunted for in the
//     Library.
// Every number comes from the scheduler's own curve
// (lib/fsrs.calculateTimeToForget) — this card never re-derives memory math of
// its own, so it can't disagree with the queue.
//
// Each row is a risk inspection + a one-click review: expand, reveal, rate.
// Rating goes through reviewFlashcardWithLog, the same action the review page
// uses, so logging, leech counting and lazy FSRS migration all happen here
// too. The list is its own Dexie live query, so a rated card re-ranks itself
// out of the list without the dashboard lifting a finger.
//
// Self-contained on purpose: mounting it is one line in app/page.tsx, and it
// owns the data it needs rather than widening the dashboard's live fan-out.

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, PencilLine, Search, Sparkles, Timer, X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { Badge, Button, Card, Modal, Skeleton, Textarea } from "@/components/ui";
import { ElementDot } from "@/components/element-dot";
import { showToast } from "@/components/toast";
import { useLiveData } from "@/lib/use-live-data";
import { useNowMs } from "@/lib/clock";
import { getFlashcards, reviewFlashcardWithLog, updateFlashcard } from "@/app/actions";
import {
  FORGET_THRESHOLD,
  predictFsrsIntervals,
  rankByRisk,
  type TimeToForget,
  type TimeToForgetUnit,
} from "@/lib/fsrs";
import { RATING_BUTTONS, isTrickyCard } from "@/lib/card-status";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";

export type AtRiskCard = Awaited<ReturnType<typeof getFlashcards>>[number];

/** How many cards the list shows by default (the spec's 5–10 window). */
export const AT_RISK_LIMIT = 6;

/** A search is a deliberate question, so it may answer with more rows. */
export const AT_RISK_SEARCH_LIMIT = 12;

/** Cloze markers and markdown emphasis make ugly row labels — strip them for
 *  the preview and hard-truncate so one long card can't own the dashboard. */
function previewText(text: string, max = 120): string {
  const plain = text
    .replace(/\{\{([^}]*)\}\}/g, "$1")
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

/** Everything a learner might remember a card BY — the question, the answer,
 *  and where it lives. Searched raw (cloze braces included) so `{{blank}}`
 *  markup can't hide a card from its own front text. */
function matchesQuery(card: AtRiskCard, q: string): boolean {
  return (
    card.front.toLowerCase().includes(q) ||
    card.back.toLowerCase().includes(q) ||
    (card.topic?.name.toLowerCase().includes(q) ?? false) ||
    (card.topic?.subject?.name.toLowerCase().includes(q) ?? false)
  );
}

const UNIT_KEYS: Record<TimeToForgetUnit, [TranslationKey, TranslationKey]> = {
  minutes: ["risk.unitMinute", "risk.unitMinutes"],
  hours: ["risk.unitHour", "risk.unitHours"],
  days: ["risk.unitDay", "risk.unitDays"],
  months: ["risk.unitMonth", "risk.unitMonths"],
  years: ["risk.unitYear", "risk.unitYears"],
};

/** Danger colour ramps with how far gone the card is, not with a fixed hue. */
function recallTone(r: number): "danger" | "warning" | "accent" {
  if (r < 0.5) return "danger";
  if (r < FORGET_THRESHOLD) return "warning";
  return "accent";
}

function gradeKeyFor(value: number): "again" | "hard" | "good" | "easy" {
  return value === 0 ? "again" : value === 3 ? "hard" : value === 4 ? "good" : "easy";
}

/**
 * Rewriting the card itself — the fix for a tricky card, since no schedule can
 * rescue a question that is really three questions. Deliberately front/back
 * only: those are the fields "break it down" changes, and updateFlashcard's
 * schema validates kind-specific rules for everything else.
 */
function EditCardModal({
  card,
  onClose,
  onSaved,
}: {
  card: AtRiskCard;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const [front, setFront] = useState(card.front);
  const [back, setBack] = useState(card.back);
  const [busy, setBusy] = useState(false);
  const dirty = front !== card.front || back !== card.back;

  const save = async () => {
    setBusy(true);
    try {
      await updateFlashcard(card.id, { front: front.trim(), back: back.trim() });
      showToast(t("risk.saved"), "success");
      onSaved();
    } catch (e) {
      showToast(e instanceof Error ? e.message : t("risk.saveFailed"), "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="risk.editTitle">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor={`risk-front-${card.id}`}
            className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg"
          >
            {t("fc.frontQuestion")}
          </label>
          <Textarea
            id={`risk-front-${card.id}`}
            value={front}
            onChange={(e) => setFront(e.target.value)}
            className="min-h-[80px] w-full resize-y"
          />
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor={`risk-back-${card.id}`}
            className="font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg"
          >
            {t("fc.backAnswer")}
          </label>
          <Textarea
            id={`risk-back-${card.id}`}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            className="min-h-[80px] w-full resize-y"
          />
        </div>
        <p className="text-[11px] leading-relaxed text-muted-fg">{t("risk.splitHint")}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            onClick={save}
            loading={busy}
            disabled={busy || !dirty || !front.trim() || !back.trim()}
          >
            {t("common.save")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function AtRiskRow({
  card,
  countdown,
  nowMs,
  index,
}: {
  card: AtRiskCard;
  countdown: TimeToForget;
  nowMs: number;
  /** Position in the rendered ranking. Test ids are derived from it so an
   *  automated replay can name "the first row" without knowing which card the
   *  data happens to put there. */
  index: number;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const tricky = isTrickyCard(card);
  // A card the scheduler has never touched has no countdown to show; saying
  // "0% recall" would be inventing a fact, so it says it is new instead.
  const untracked = !countdown.trackable;

  const predictions = useMemo(() => predictFsrsIntervals(card, nowMs), [card, nowMs]);

  const [amountKey, unitKey] = UNIT_KEYS[countdown.parts.unit];
  const unit = t(countdown.parts.amount === 1 ? amountKey : unitKey);
  const countdownLabel = countdown.fadingNow
    ? t("risk.fadingNow")
    : countdown.overdue
      ? t("risk.overdueBy", { amount: countdown.parts.amount, unit })
      : t("risk.fadesIn", { amount: countdown.parts.amount, unit });
  // A card that has never been reviewed has no curve to fade along, so it is
  // never "fading": its badge says New, and its timer says how late its own
  // schedule is — which is why it is sitting at the top of the list.
  const timerLabel = untracked
    ? countdown.overdue
      ? t("risk.overdueBy", { amount: countdown.parts.amount, unit })
      : t("risk.notReviewed")
    : countdownLabel;

  const rate = async (value: number) => {
    setBusy(true);
    try {
      await reviewFlashcardWithLog(card.id, value);
      showToast(t("risk.rated"), "success");
      setOpen(false);
      setRevealed(false);
    } catch {
      showToast(t("risk.rateFailed"), "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      data-testid={`at-risk-row-${index}`}
      className="rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3 shadow-inner"
    >
      <div className="flex items-start gap-3">
        <ElementDot
          color={card.topic?.subject?.color}
          className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold tracking-tight text-fg" title={card.front}>
            {previewText(card.front)}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
            <span className="max-w-[14rem] truncate">
              {card.topic
                ? `${card.topic.subject?.name ? `${card.topic.subject.name} › ` : ""}${card.topic.name}`
                : t("risk.noTopic")}
            </span>
            {tricky && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-tertiary/12 px-2 py-0.5 text-tertiary"
                title={t("risk.trickyHint", { count: card.fsrsLapses ?? 0 })}
              >
                <AlertTriangle size={10} aria-hidden />
                {t("risk.tricky")}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={untracked ? "default" : recallTone(countdown.retrievability)}>
            {untracked
              ? t("risk.new")
              : t("risk.recall", { pct: Math.round(countdown.retrievability * 100) })}
          </Badge>
          <span
            className={cn(
              "flex items-center gap-1 font-mono text-[10px] tabular-nums",
              countdown.overdue ? "text-danger" : "text-muted-fg"
            )}
          >
            <Timer size={11} aria-hidden />
            {timerLabel}
          </span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 ps-5">
        <Button
          size="sm"
          variant={open ? "secondary" : "primary"}
          className="h-7 px-2.5 text-[11px]"
          data-testid={`at-risk-review-${index}`}
          aria-expanded={open}
          onClick={() => {
            setOpen((v) => !v);
            setRevealed(false);
          }}
        >
          {open ? t("risk.close") : t("risk.review")}
        </Button>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-bold text-muted-fg transition-colors hover:border-primary/40 hover:text-primary"
        >
          <PencilLine size={12} aria-hidden />
          {t("risk.edit")}
        </button>
      </div>

      {editing && (
        <EditCardModal
          card={card}
          onClose={() => setEditing(false)}
          onSaved={() => setEditing(false)}
        />
      )}

      {open && (
        <div className="mt-3 space-y-3 rounded-xl border border-border/60 bg-bg/60 p-3">
          {/* Raw text, not the stripped preview: inspecting a card must not
              quietly rewrite it (log_b(a) has a real underscore in it). */}
          <p className="whitespace-pre-wrap text-sm font-semibold leading-relaxed tracking-tight text-fg">
            {card.front}
          </p>
          {!revealed ? (
            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              data-testid="at-risk-show-answer"
              onClick={() => setRevealed(true)}
            >
              {t("cards.showAnswer")}
            </Button>
          ) : (
            <>
              <p
                data-testid="at-risk-back"
                className="whitespace-pre-wrap border-t border-border/50 pt-3 text-sm leading-relaxed text-muted-fg"
              >
                {card.back}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {RATING_BUTTONS.map((q) => (
                  <button
                    key={q.value}
                    type="button"
                    data-testid={`at-risk-rate-${q.shortLabel.toLowerCase()}`}
                    disabled={busy}
                    onClick={() => rate(q.value)}
                    className={cn(
                      "rounded-xl border px-2 py-2 text-center transition-all duration-150 active:scale-95 disabled:opacity-50",
                      q.color
                    )}
                  >
                    <p className="text-[11px] font-bold uppercase tracking-tight">{q.shortLabel}</p>
                    <p className="font-mono text-[10px] opacity-80">
                      {predictions[gradeKeyFor(q.value)]}
                    </p>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export function AtRiskCardsList({
  limit = AT_RISK_LIMIT,
  className,
}: {
  limit?: number;
  className?: string;
}) {
  const t = useT();
  const nowMs = useNowMs();
  const cards = useLiveData(() => getFlashcards(), []);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  // Untyped: soonest to be lost first — the card you are about to lose, not the
  // one with the earliest due date (a card reviewed 40 days ago may be safer
  // than one reviewed yesterday: stability is what decides). Never-reviewed
  // cards are ranked on their own due moment rather than dropped, so an
  // untouched or freshly imported deck still surfaces here.
  // Typed into: the same ranking across EVERY card, so a specific card can be
  // found and inspected, not just the six that happen to be worst today.
  const rows = useMemo(() => {
    if (!cards || !nowMs) return [];
    if (!q) return rankByRisk(cards, nowMs, limit);
    return rankByRisk(cards.filter((card) => matchesQuery(card, q)), nowMs, AT_RISK_SEARCH_LIMIT);
  }, [cards, nowMs, limit, q]);

  const matchCount = useMemo(() => {
    if (!q || !cards) return 0;
    return cards.filter((card) => matchesQuery(card, q)).length;
  }, [cards, q]);

  const loading = !cards || !nowMs;

  return (
    <Card
      data-testid="at-risk-panel"
      data-loaded={loading ? "false" : "true"}
      className={cn("!p-5 border-border/80 space-y-3", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-tertiary/12 text-tertiary">
            <AlertTriangle size={15} aria-hidden />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-fg">{t("risk.title")}</p>
            <p className="text-[10px] uppercase tracking-widest text-muted-fg">
              {q
                ? t("risk.matches", { count: matchCount, total: cards?.length ?? 0 })
                : t("risk.subtitle", { pct: Math.round(FORGET_THRESHOLD * 100) })}
            </p>
          </div>
        </div>
        <Link href="/subjects" className="text-[11px] font-bold text-primary hover:underline">
          {t("risk.viewAll")}
        </Link>
      </div>

      {/* Find one specific card without leaving the dashboard: the answer is
          its live recall and countdown, which the Library can't show. */}
      <div className="relative flex h-10 items-center rounded-xl border border-[#1e293b] bg-[#0b0f17]">
        <Search size={15} aria-hidden className="absolute start-3.5 text-muted-fg" />
        <input
          data-testid="at-risk-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
          }}
          placeholder={t("risk.searchPlaceholder")}
          aria-label={t("risk.searchPlaceholder")}
          className="w-full bg-transparent ps-10 pe-9 text-sm text-white placeholder:text-muted-fg outline-none"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={t("risk.clearSearch")}
            className="absolute end-2.5 rounded p-1 text-muted-fg transition-colors hover:text-fg"
          >
            <X size={13} aria-hidden />
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl border border-border/50 bg-card/60 p-4">
          <Sparkles size={18} className="shrink-0 text-secondary" aria-hidden />
          <p className="text-sm text-muted-fg">
            {q ? t("risk.noResults", { query: query.trim() }) : t("risk.empty")}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map(({ card, countdown }, index) => (
            <AtRiskRow
              key={card.id}
              card={card}
              countdown={countdown}
              nowMs={nowMs}
              index={index}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}
