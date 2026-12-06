// ─── Inflate-damage healing migration (one-time, conservative) ────
// The scheduler previously used FSRS-5's exponential initial-difficulty
// formula with FSRS-4.5 weights, which crushed difficulty toward the 1.0
// clamp AND mean-reverted toward that clamp, pinning difficulty near 1.0
// for the card's whole history. Stability growth scales with (11 − D), so
// those cards compounded ~1.2× more growth per review than honest math —
// multiplying up to a several-month lockout on long histories.
//
// Two repair paths, both conservative:
//
//   1. WITH review logs (the common case — every real review writes one):
//      REPLAY the actual history through the FIXED scheduler. This is an
//      exact reconstruction of the state the card would have today had the
//      bug never existed — not a guess.
//
//   2. WITHOUT logs: use the difficulty signature. Honest math cannot push
//      difficulty below the min-difficulty path (an all-Easy streak), so a
//      stored difficulty under that floor proves the bug touched the card.
//      For the (rare) cards proving the signature within the first few
//      reviews, stability is re-capped to an all-Good streak — the median
//      honest history for an unknown grade mix. Cards without logs and
//      without the signature are left untouched; their future reviews
//      self-correct through the fixed scheduler.
//
// Purity: everything here is a pure function over plain data. The Dexie
// v15 upgrade applies it.

import { initialDifficulty, intervalFor, nextDifficulty, stepFsrs, gradeFromQuality, type FsrsCardState } from "@/lib/fsrs";

const MS_PER_DAY = 86_400_000;

/** A card slice the healer needs. Dates as epoch ms or null. */
export interface HealableCard {
  id: string;
  fsrsStability?: number | null;
  fsrsDifficulty?: number | null;
  reviewCount: number;
  /** Epoch ms of the most recent review, or null for a never-reviewed card. */
  lastReview: number | null;
  intervalDays: number;
}

/** One review-log entry, coarse enough to replay. */
export interface ReplayLog {
  quality: number;
  /** Epoch ms of the review. */
  reviewedAt: number;
}

export interface HealedCard {
  id: string;
  fsrsStability: number;
  intervalDays: number;
  nextReviewMs: number;
}

/**
 * Replay a card's review history through the FIXED scheduler, returning the
 * honest state as of the last log entry — exactly what
 * reviewFlashcardWithLog would have written had the bug never existed.
 */
export function replayHonestState(logs: ReplayLog[]): FsrsCardState {
  const sorted = [...logs].sort((a, b) => a.reviewedAt - b.reviewedAt);
  let state: FsrsCardState = { stability: 0, difficulty: 5, lapses: 0, lastReview: null, reviewCount: 0 };
  for (const l of sorted) {
    state = stepFsrs(state, gradeFromQuality(l.quality), l.reviewedAt).next;
  }
  return state;
}

/**
 * The lowest difficulty honest math can produce after `n` reviews: an
 * all-Easy streak, each update drifting difficulty down toward the clamp.
 * Within the first 3 reviews a stored difficulty BELOW this floor is
 * impossible without the old bug (the clamp pinned it at 1.0 from review 1,
 * while honest all-Easy sits at 3.93 → 3.10 → 2.29). From ~4 reviews on, an
 * honest all-Easy streak also reaches the clamp, so the signature stops
 * being evidence — see healCard.
 */
export function honestMinDifficulty(n: number): number {
  let d = initialDifficulty("easy");
  for (let i = 1; i < n; i++) d = nextDifficulty(d, "easy");
  return d;
}

/**
 * The stability an all-Good streak of `n` reviews produces (reviewed exactly
 * on schedule, honest difficulty dynamics). Used as the re-cap estimate for
 * no-log cards proving the bug signature — Good is the median rating, so
 * this neither rewards nor punishes an unknown grade mix.
 */
export function allGoodStability(n: number): number {
  if (n <= 0) return 0;
  let state: FsrsCardState = { stability: 0, difficulty: 5, lapses: 0, lastReview: null, reviewCount: 0 };
  let now = 0;
  for (let i = 0; i < n; i++) {
    const step = stepFsrs(state, "good", now);
    state = step.next;
    now += step.intervalDays * MS_PER_DAY;
  }
  return state.stability;
}

/**
 * Healed scheduling values for an inflated card, or null when the card is
 * honest (or has nothing to compute from).
 *
 * Never heals upward; the healed interval/nextReview derive from the healed
 * stability via the SAME intervalFor the live scheduler uses.
 */
export function healCard(
  card: HealableCard,
  logs: ReplayLog[] = [],
  targetRetention = 0.9
): HealedCard | null {
  const stored = card.fsrsStability;
  if (typeof stored !== "number" || !Number.isFinite(stored) || stored <= 0) return null;

  let candidate: number | null = null;

  if (logs.length > 0) {
    // Exact reconstruction from the card's own history.
    candidate = replayHonestState(logs).stability;
  } else {
    // No logs: require the difficulty signature before touching anything.
    // The clamp pinned difficulty at 1.0 from the first review; honest math
    // cannot go below the all-Easy floor there. The signature is only valid
    // for the first 3 reviews — afterwards an honest all-Easy streak also
    // reaches the clamp, so late-review difficulty proves nothing. Cards
    // without logs and without the signature are left alone; their next
    // reviews self-correct through the fixed scheduler.
    const d = card.fsrsDifficulty;
    const n = card.reviewCount;
    if (typeof d === "number" && Number.isFinite(d) && n >= 1 && n <= 3) {
      const floor = honestMinDifficulty(n);
      // Strictly below the honest floor (small tolerance for float noise).
      if (d < floor - 0.05) {
        candidate = allGoodStability(n);
      }
    }
  }

  if (candidate === null || candidate <= 0 || stored <= candidate * 1.02) return null;

  const newStability = Math.max(candidate, 0.5);
  const intervalDays = intervalFor(newStability, targetRetention);
  const lastMs = card.lastReview ?? Date.now();
  return {
    id: card.id,
    fsrsStability: newStability,
    intervalDays,
    nextReviewMs: lastMs + intervalDays * MS_PER_DAY,
  };
}
