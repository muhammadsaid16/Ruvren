// ─── Memory retention engine (pure) ──────────────────────────────
// Answers "how well does the user remember their cards RIGHT NOW, and how
// will that decay over the next month?" using the FSRS forgetting curve
// over the card's live scheduling state.
//
// Purity: every function takes `nowMs`; no DOM, no db.

import { retrievability } from "@/lib/fsrs";

const MS_PER_DAY = 86_400_000;

/** A card slice the engine needs. Dates as epoch ms. */
export interface RetentionCard {
  id: string;
  fsrsStability?: number | null;
  /** Epoch ms of the last review, or null for a never-reviewed card. */
  lastReview: number | null;
  reviewCount: number;
}

export interface CardRetention {
  id: string;
  /** 0..1 current recall probability. 0 for never-reviewed cards. */
  r: number;
  /** Whether the card has any scheduling state to compute from. */
  trackable: boolean;
}

/** Current recall probability for one card. */
export function cardRetention(card: RetentionCard, nowMs: number): CardRetention {
  const s = card.fsrsStability;
  if (typeof s !== "number" || !Number.isFinite(s) || s <= 0 || card.lastReview == null) {
    return { id: card.id, r: 0, trackable: false };
  }
  const elapsedDays = Math.max((nowMs - card.lastReview) / MS_PER_DAY, 0);
  return { id: card.id, r: retrievability(s, elapsedDays), trackable: true };
}

export interface RetentionSummary {
  /** Mean recall probability across trackable cards (0..1), or 0 if none. */
  average: number;
  /** Cards with scheduling state (the denominator of `average`). */
  trackable: number;
  /** R >= 0.9 — well consolidated. */
  strong: number;
  /** 0.8 <= R < 0.9 — approaching the review threshold. */
  dueSoon: number;
  /** R < 0.8 — likely to be forgotten without a review soon. */
  atRisk: number;
  /** Cards with no FSRS state (never reviewed / pre-migration). */
  untracked: number;
}

export function summarizeRetention(cards: CardRetention[]): RetentionSummary {
  let sum = 0;
  let trackable = 0;
  let strong = 0;
  let dueSoon = 0;
  let atRisk = 0;
  let untracked = 0;
  for (const c of cards) {
    if (!c.trackable) {
      untracked += 1;
      continue;
    }
    trackable += 1;
    sum += c.r;
    if (c.r >= 0.9) strong += 1;
    else if (c.r >= 0.8) dueSoon += 1;
    else atRisk += 1;
  }
  return {
    average: trackable > 0 ? sum / trackable : 0,
    trackable,
    strong,
    dueSoon,
    atRisk,
    untracked,
  };
}

/**
 * Projected average retention over the next `days` days if nothing is
 * reviewed. Each point is the mean R across trackable cards at t days from
 * `nowMs` — the classic forgetting-curve picture: each card's own decay
 * starts from its current position, so the aggregate falls as the least
 * stable cards drop first.
 */
export function projectRetention(
  cards: RetentionCard[],
  nowMs: number,
  days = 30,
  stepDays = 1
): { day: number; r: number }[] {
  const trackable = cards.filter(
    (c) =>
      typeof c.fsrsStability === "number" &&
      Number.isFinite(c.fsrsStability) &&
      (c.fsrsStability as number) > 0 &&
      c.lastReview != null
  );
  if (trackable.length === 0) return [];
  const points: { day: number; r: number }[] = [];
  for (let d = 0; d <= days; d += stepDays) {
    const tMs = nowMs + d * MS_PER_DAY;
    let sum = 0;
    for (const c of trackable) {
      const elapsedDays = Math.max((tMs - (c.lastReview as number)) / MS_PER_DAY, 0);
      sum += retrievability(c.fsrsStability as number, elapsedDays);
    }
    points.push({ day: d, r: sum / trackable.length });
  }
  return points;
}
