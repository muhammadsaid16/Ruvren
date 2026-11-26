// ─── FSRS scheduling engine (pure) ───────────────────────────────
// Replaces SM-2 as the app's single scheduler. Implementation of the
// FSRS-4.5 open algorithm (weights published by open-spaced-repetition;
// power-law forgetting curve, DECAY=-0.5, FACTOR=19/81) with the default
// parameter set — no external dependency, fully deterministic.
//
// Purity rules:
//   - No DOM, no Date.now(), no db — every function takes `now` as an arg.
//   - Quality enters ONLY through gradeFromQuality (contracts.ts), so the
//     app's 0/3/5 buttons are the single UI surface.
//   - Migration is lazy and additive: a card without FSRS state derives
//     it from its SM-2 fields on first FSRS review (deriveFsrsState) —
//     nothing is destroyed, no bulk rewrite, old review history untouched.

import type { FsrsGrade } from "@/lib/contracts";
import { gradeFromQuality } from "@/lib/contracts";

// Default FSRS-4.5 weights (17 parameters).
export const FSRS_W = [
  0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474,
  0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755,
] as const;

const DECAY = -0.5;
const FACTOR = 19 / 81;
const MS_PER_DAY = 86_400_000;

/** Stability bounds (days): never below ~36 seconds, never above a century. */
const MIN_STABILITY = 0.01;
const MAX_STABILITY = 36_525;

/** Difficulty range from the FSRS paper. */
const MIN_DIFFICULTY = 1;
const MAX_DIFFICULTY = 10;

/** The algorithm's neutral difficulty anchor — D0(Good) = w4. */
const DIFFICULTY_ANCHOR = FSRS_W[4];

/** Default target retention for interval computation. Users can override
 *  this per-install (Settings → Study Settings); the override flows through
 *  the requestRetention parameter everywhere intervals are computed. */
export const REQUESTED_RETENTION = 0.9;

/** Legal bounds for the user-facing retention slider (Settings). */
export const RETENTION_MIN = 0.8;
export const RETENTION_MAX = 0.95;

/** Clamp + sanity-check a user-supplied retention. Out-of-range or
 *  non-numeric values fall back to the default so a corrupt pref can never
 *  poison scheduling. */
export function normalizeRetention(r: unknown): number {
  const n = typeof r === "number" ? r : Number(r);
  if (!Number.isFinite(n)) return REQUESTED_RETENTION;
  return clamp(n, RETENTION_MIN, RETENTION_MAX);
}

/** The "about to be lost" line for ONE card: below 70% recall it is slipping
 * away, and the dashboard's at-risk list counts down to it. Distinct from the
 * retention-engine's statistical buckets (which use 0.9 / 0.8 across a
 * collection) — this is the per-card danger threshold a learner acts on. */
export const FORGET_THRESHOLD = 0.7;

/** A review this soon after the last one carries no information about
 *  long-term retention, so it is handled outside the forgetting curve. */
const SAME_DAY_WINDOW_MS = 12 * 3_600_000;

/** Hard ceiling on stability growth from one same-day review. */
const SAME_DAY_MAX_GROWTH = 1.5;

/**
 * Growth factor for a card answered again inside the same learning day.
 *
 * At elapsed≈0 the forgetting curve returns R=1, which collapses the FSRS-4.5
 * growth term `e^{w10(1-R)} - 1` to zero — so a same-day success would earn
 * NOTHING, while a same-day LAPSE still paid the full `e^{w14(1-R)}` price.
 * Cramming was therefore strictly dominated: you could lose stability and
 * never win it back that day.
 *
 * The fix is to take the MINIMUM of a real review's growth and a modest fixed
 * ceiling — not a fraction of the real one. That distinction matters: with
 * these weights a genuine review at low stability grows stability ~21x, so any
 * percentage credit is a percentage of a huge number, and a student cramming
 * twenty cards would compound it catastrophically. Capping at 1.5x means a
 * same-day retry is worth at most a small bump and can never exceed what a
 * real review would have earned.
 */
export function sameDayGrowthFactor(difficulty: number, stability: number): number {
  const realReviewGrowth =
    1 +
    Math.exp(FSRS_W[8]) *
      (11 - difficulty) *
      Math.pow(Math.max(stability, MIN_STABILITY), -FSRS_W[9]);
  return Math.min(realReviewGrowth, SAME_DAY_MAX_GROWTH);
}

/** Interval ceiling in days — the app displayed "in N days" under SM-2's 365
 * cap; keeping the cap preserves the UI's frame while FSRS runs underneath. */
export const MAX_INTERVAL_DAYS = 365;

/** Relearning step for a lapsed card, in days (10 minutes). Standard SRS
 * behavior: a forgotten card comes back the SAME session/shortly after, not
 * a day later. Used by stepFsrs for `again` grades and surfaced verbatim by
 * predictFsrsIntervals. */
export const RELEARN_STEP_DAYS = 10 / 1440;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Any stored timestamp (Date | ISO string | epoch ms) as epoch ms, or NaN. */
function timeOf(t: Date | string | number | null | undefined): number {
  if (t == null) return NaN;
  return t instanceof Date ? t.getTime() : new Date(t).getTime();
}

// ─── Card scheduling state (the FSRS-relevant slice) ─────────────
export interface FsrsCardState {
  stability: number; // days — when recall probability drops to 90%
  difficulty: number; // 1..10
  lapses: number;
  /** Epoch ms of the last review, or null for a never-reviewed card. */
  lastReview: number | null;
  reviewCount: number;
}

// ─── Core FSRS math ──────────────────────────────────────────

/** FSRS grades map to ratings 1..4 (again/hard/good/easy) — the scale every
 * weight vector is trained against. One mapping for the whole engine. */
function gradeToRating(grade: FsrsGrade): 1 | 2 | 3 | 4 {
  return grade === "again" ? 1 : grade === "hard" ? 2 : grade === "good" ? 3 : 4;
}

/** Initial stability for the first review of a given grade. */
export function initialStability(grade: FsrsGrade): number {
  return FSRS_W[gradeToRating(grade) - 1];
}

/** Initial difficulty (1..10) for the first review of a given grade.
 * FSRS-4.5's linear form D0(G) = w4 − w5·(G−3), anchored at Good:
 * D0(good) = w4, Again is 2·w5 harder, Easy 1·w5 easier (wiki: The
 * Algorithm, FSRS v4/4.5; reference FSRS4.step: new_d = w[4] − w[5]·(rating − 3)).
 * The exp form belongs to FSRS-5 and, fed FSRS-4.5 weights, crushes
 * Good/Easy difficulty to the 1.0 clamp — intervals then inflate ~2× per review. */
export function initialDifficulty(grade: FsrsGrade): number {
  return clamp(DIFFICULTY_ANCHOR - FSRS_W[5] * (gradeToRating(grade) - 3), MIN_DIFFICULTY, MAX_DIFFICULTY);
}

/** Recall probability after `elapsedDays` at the given stability. */
export function retrievability(stability: number, elapsedDays: number): number {
  if (stability <= 0) return 0;
  const t = Math.max(elapsedDays, 0);
  return Math.pow(1 + FACTOR * (t / stability), DECAY);
}

/** Post-review stability after a SUCCESSFUL recall. */
export function nextStabilityAfterRecall(
  d: number, s: number, r: number, grade: FsrsGrade
): number {
  const hardPenalty = grade === "hard" ? FSRS_W[15] : 1;
  const easyBonus = grade === "easy" ? FSRS_W[16] : 1;
  const growth =
    1 +
    Math.exp(FSRS_W[8]) *
      (11 - d) *
      Math.pow(s, -FSRS_W[9]) *
      (Math.exp(FSRS_W[10] * (1 - r)) - 1) *
      hardPenalty *
      easyBonus;
  return clamp(s * growth, MIN_STABILITY, MAX_STABILITY);
}

/** Post-review stability after a LAPSE (forgotten). */
export function nextStabilityAfterForget(
  d: number, s: number, r: number
): number {
  const sFail =
    FSRS_W[11] *
    Math.pow(d, -FSRS_W[12]) *
    (Math.pow(s + 1, FSRS_W[13]) - 1) *
    Math.exp(FSRS_W[14] * (1 - r));
  // A lapse must not leave the card MORE stable than it was.
  return clamp(Math.min(sFail, s), MIN_STABILITY, MAX_STABILITY);
}

/** Difficulty update with mean reversion toward the initial-difficulty
 * anchor w4 (reference FSRS4.mean_reversion(self.w[4], new_d) — the anchor
 * is the parameter itself, not the difficulty of any particular grade).
 *
 *  `prior` shifts ONLY the reversion target, never the linear term. A subject
 *  whose cards are genuinely harder (medicine, a language deck) otherwise has
 *  every card dragged back toward a global anchor that was fitted on Anki's
 *  mixed population. */
export function nextDifficulty(
  d: number,
  grade: FsrsGrade,
  prior: number = 0
): number {
  const linear = d - FSRS_W[6] * (gradeToRating(grade) - 3);
  const anchor = clamp(DIFFICULTY_ANCHOR + prior, MIN_DIFFICULTY, MAX_DIFFICULTY);
  const reverted = FSRS_W[7] * anchor + (1 - FSRS_W[7]) * linear;
  return clamp(reverted, MIN_DIFFICULTY, MAX_DIFFICULTY);
}

/** Reviews a subject needs before its prior is trusted at all. Below this the
 *  prior is exactly 0, so cold start is bit-for-bit unchanged. */
export const SUBJECT_PRIOR_MIN_REVIEWS = 20;

/**
 * Per-subject difficulty prior, as an OFFSET from the global anchor.
 *
 * Derived from the median grade the student actually produces in this subject,
 * mapped through the same linear difficulty form as `initialDifficulty`. Using
 * the median rather than the mean keeps one catastrophic session from dragging
 * a whole subject.
 *
 * Returned as an offset (usually small and signed) so it composes with the
 * existing mean-reversion rather than replacing learned per-card difficulty.
 * Returns exactly 0 below the evidence threshold, which is what makes this
 * safe to enable everywhere with no cold-start cost.
 */
export function subjectDifficultyPrior(grades: readonly number[]): number {
  if (grades.length < SUBJECT_PRIOR_MIN_REVIEWS) return 0;
  const sorted = [...grades].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  // Same linear form as `initialDifficulty` — anchor - w5*(rating - 3) — so a
  // subject graded only "again" (rating 1) reads as anchor + 2*w5, i.e. harder.
  const priorAnchor = clamp(
    DIFFICULTY_ANCHOR - FSRS_W[5] * (median - 3),
    MIN_DIFFICULTY,
    MAX_DIFFICULTY
  );
  return priorAnchor - DIFFICULTY_ANCHOR;
}

/** Invert the forgetting curve: the days from a review at stability `s`
 * until recall decays to `retention`. The ONE place `R(t)` is solved for t —
 * `intervalFor` rounds it up into a schedule, `calculateTimeToForget`
 * subtracts elapsed time from it to get a remaining countdown. */
function daysToRetention(stability: number, retention: number): number {
  return (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
}

/** Lapses at or above which a card is treated as a leech. Matches the
 *  consecutive-Again threshold the data layer already flags with `isLeech`. */
export const LEECH_LAPSE_THRESHOLD = 5;

/** Ceiling in days for a leech's interval, regardless of what stability says.
 *
 *  A genuine leech cannot accumulate much stability without recalling, so its
 *  interval is usually bounded already — but making the cap explicit means a
 *  card that slipped through on a single lucky recall can't jump a month, and
 *  the guarantee survives any future stability bug. 7 days ≈ where SM-2
 *  (EF 2.5) would park a chronically-hard card. */
export const LEECH_MAX_INTERVAL_DAYS = 7;

/** Interval ceiling for a leech, or null when the card isn't one. */
export function leechIntervalCap(lapses: number): number | null {
  return lapses >= LEECH_LAPSE_THRESHOLD ? LEECH_MAX_INTERVAL_DAYS : null;
}

/** Interval in days that brings recall to REQUESTED_RETENTION at stability s.
 *  `lapses` applies the leech ceiling when the card has one. */
export function intervalFor(
  stability: number,
  retention = REQUESTED_RETENTION,
  lapses = 0
): number {
  const base = clamp(Math.ceil(daysToRetention(stability, retention)), 1, MAX_INTERVAL_DAYS);
  const cap = leechIntervalCap(lapses);
  return cap == null ? base : Math.min(base, cap);
}

/** Interval for a scheduling step: the retention interval, except a LAPSE
 * gets the short relearning step (same-session requeue, not a day out —
 * matching what the rating buttons promise). */
export function intervalForStep(
  stability: number,
  wasLapse: boolean,
  retention: number = REQUESTED_RETENTION,
  lapses = 0
): number {
  return wasLapse ? RELEARN_STEP_DAYS : intervalFor(stability, retention, lapses);
}

// ─── The one scheduling step ─────────────────────────────────────
export interface FsrsStepResult {
  next: FsrsCardState;
  intervalDays: number;
  wasLapse: boolean;
}

/** Advance a card's FSRS state for a review of `grade` at `now`. The target
 * retention only shapes the resulting INTERVAL (stability math is independent
 * of it); defaults to the app-wide 0.9. */
export function stepFsrs(
  state: FsrsCardState,
  grade: FsrsGrade,
  now: number,
  retention: number = REQUESTED_RETENTION,
  /** Per-subject difficulty prior from `subjectDifficultyPrior`. 0 = off. */
  subjectPrior: number = 0
): FsrsStepResult {
  const first = state.lastReview === null;
  const elapsedDays = first ? 0 : Math.max((now - (state.lastReview as number)) / MS_PER_DAY, 0);
  const r = first ? 1 : retrievability(state.stability, elapsedDays);
  // A review this soon after the last one says nothing about long-term
  // retention: R is pinned at ~1, so the curve-derived growth term collapses
  // to zero and a lapse still pays full price. Handle it explicitly instead.
  const sameDay = !first && now - (state.lastReview as number) < SAME_DAY_WINDOW_MS;

  let stability: number;
  let difficulty: number;
  let lapses = state.lapses;
  const wasLapse = grade === "again";

  if (first) {
    stability = initialStability(grade);
    difficulty = initialDifficulty(grade);
  } else if (sameDay) {
    // Same-day repeat: a 60-second retry is weak evidence either way. Credit
    // success with a fraction of real growth; hold stability flat on failure
    // rather than collapsing it from a lapse the curve can't interpret.
    stability = wasLapse
      ? state.stability
      : clamp(state.stability * sameDayGrowthFactor(state.difficulty, state.stability), MIN_STABILITY, MAX_STABILITY);
    difficulty = nextDifficulty(state.difficulty, grade, subjectPrior);
    if (wasLapse) lapses += 1;
  } else if (wasLapse) {
    stability = nextStabilityAfterForget(state.difficulty, state.stability, r);
    difficulty = nextDifficulty(state.difficulty, grade, subjectPrior);
    lapses += 1;
  } else {
    stability = nextStabilityAfterRecall(state.difficulty, state.stability, r, grade);
    difficulty = nextDifficulty(state.difficulty, grade, subjectPrior);
  }

  const next: FsrsCardState = {
    stability,
    difficulty,
    lapses,
    lastReview: now,
    reviewCount: state.reviewCount + 1,
  };
  return {
    next,
    intervalDays: intervalForStep(stability, wasLapse, retention, lapses),
    wasLapse,
  };
}

// ─── Migration: SM-2 record → FSRS state (lazy, one-time per card) ──
export interface Sm2Like {
  intervalDays: number;
  easeFactor: number;
  reviewCount: number;
  consecutiveAgain: number;
  lastReview?: Date | string | number | null;
  /** The card's own next scheduled review. Never used for scheduling math —
   *  it is the only clock a never-reviewed card has (see calculateTimeToForget). */
  nextReview?: Date | string | number | null;
  lapseCount?: number | null; // computed from review logs when the caller has them
}

/**
 * Derive FSRS state from the SM-2 fields a card already carries.
 * Called by reviewFlashcardWithLog when a card has no FSRS state yet, so
 * existing collections migrate on first touch — no bulk rewrite, nothing
 * destructive, and the estimate only shapes the FIRST FSRS interval.
 */
export function deriveFsrsState(card: Sm2Like): FsrsCardState {
  const reviewed = card.reviewCount > 0 && card.lastReview != null;
  if (!reviewed) {
    return { stability: 0, difficulty: 5, lapses: 0, lastReview: null, reviewCount: 0 };
  }
  // Stability proxy: by construction an SM-2 interval lands near 90% recall,
  // which is exactly what "stability" means here.
  const stability = clamp(Math.max(card.intervalDays, 0.5), 0.5, MAX_STABILITY);
  // Difficulty proxy: default EF 2.5 → mid difficulty 5; low EF → hard.
  const difficulty = clamp(5 + (2.5 - card.easeFactor) * 4, MIN_DIFFICULTY, MAX_DIFFICULTY);
  const last = timeOf(card.lastReview);
  return {
    stability,
    difficulty,
    lapses: card.lapseCount ?? Math.max(0, Math.round(card.consecutiveAgain)),
    lastReview: Number.isFinite(last) ? last : null,
    reviewCount: card.reviewCount,
  };
}

export interface ReviewLogLike {
  quality: number;
  reviewedAt: Date | string | number;
}

/**
 * Migration refined by real review history, when the caller has it:
 * lapses are counted from the actual logs (not the counter field) and
 * difficulty is sharpened by recent form — a card the user has been
 * answering well recently starts FSRS easier than its EF alone suggests.
 */
export function deriveFsrsStateFromLogs(card: Sm2Like, logs: ReviewLogLike[]): FsrsCardState {
  const base = deriveFsrsState(card);
  if (logs.length === 0) return base;
  const sorted = [...logs].sort((a, b) => timeOf(a.reviewedAt) - timeOf(b.reviewedAt));
  let lapses = 0;
  for (const l of sorted) if (!isCorrectLike(l.quality)) lapses += 1;
  const recent = sorted.slice(-10);
  const recentCorrect = recent.filter((l) => isCorrectLike(l.quality)).length / recent.length;
  const difficulty = clamp(base.difficulty + (0.5 - recentCorrect) * 4, MIN_DIFFICULTY, MAX_DIFFICULTY);
  return { ...base, lapses, difficulty };
}

function isCorrectLike(quality: number): boolean {
  return quality >= 3; // mirrors card-status.isCorrect without importing it (purity)
}

/**
 * Format an interval (in days) into a clean, human-readable string.
 * Examples: 10m, 6h, 1.5d, 4d, 9d, 2.5mo, 1.2y.
 */
export function formatFsrsInterval(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return "10m";
  if (days < 1 / 24) {
    const mins = Math.max(10, Math.round(days * 1440));
    return `${mins}m`;
  }
  if (days < 1) {
    const hrs = Math.max(1, Math.round(days * 24));
    return `${hrs}h`;
  }
  if (days < 30) {
    const d = Math.round(days * 10) / 10;
    return `${d}d`;
  }
  if (days < 365) {
    const mo = Math.round((days / 30) * 10) / 10;
    return `${mo}mo`;
  }
  const y = Math.round((days / 365) * 10) / 10;
  return `${y}y`;
}

// ─── Time-to-forget (per-card risk inspection) ───────────────────
// "How long has THIS card got?" — the hours/days until its own recall
// probability crosses FORGET_THRESHOLD, measured from now. Same curve the
// scheduler uses, just read backwards and counted down.

export type TimeToForgetUnit = "minutes" | "hours" | "days" | "months" | "years";

export interface TimeToForget {
  /** False when the card has no FSRS state yet (never reviewed) — there is
   *  no curve to count down, and treating it as "0s left" would be a lie. */
  trackable: boolean;
  /** Recall probability at `now` (0..1); 0 when untrackable. */
  retrievability: number;
  /** Days from the card's LAST REVIEW until R reaches `threshold`. */
  totalDays: number;
  /** Days from `now` until R reaches `threshold`; negative once past it.
   *  A never-reviewed card has no curve to cross, so its own due moment stands
   *  in as the clock (negative = already late). That is what keeps an
   *  untouched deck rankable instead of invisible. */
  remainingDays: number;
  /** True once the card is past its own line — R below `threshold`, or (never
   *  reviewed) its due moment already gone. */
  overdue: boolean;
  /** True when it crossed the line within the last half hour — the UI says
   *  "fading now" instead of "overdue by 1 minute". */
  fadingNow: boolean;
  /** Rounded magnitude + unit for a human countdown. The UI localizes from
   *  these (i18n `risk.*`); `formatTimeToForget` renders the English form. */
  parts: { amount: number; unit: TimeToForgetUnit };
  /** The threshold this countdown was measured against. */
  threshold: number;
}

/** Coarsest useful scale for a countdown — nobody acts on "~1438 minutes".
 *  Hours stop at 23 so the next step up reads "1 day" rather than "24 hours",
 *  days stop at 90 so "124 days" becomes "4 months", and months stop at two
 *  years so a permanent card reads "2.5 years" instead of "31 months".
 *  ("~8 hours" and "~2 days" are the phrasings the dashboard was specified
 *  against.) */
function countdownParts(days: number): { amount: number; unit: TimeToForgetUnit } {
  const abs = Math.abs(days);
  if (abs < 1 / 24) return { amount: Math.max(1, Math.round(abs * 1440)), unit: "minutes" };
  if (abs < 23 / 24) return { amount: Math.max(1, Math.round(abs * 24)), unit: "hours" };
  if (abs < 90) return { amount: Math.max(1, Math.round(abs)), unit: "days" };
  if (abs < 730) return { amount: Math.max(1, Math.round(abs / 30)), unit: "months" };
  return { amount: Math.max(0.1, Math.round((abs / 365) * 10) / 10), unit: "years" };
}

/**
 * When a single card's recall probability will fall below `threshold`.
 * Purity: takes `now` (epoch ms); no clock of its own.
 */
export function calculateTimeToForget(
  card: CardWithFsrs,
  nowMs: number,
  threshold: number = FORGET_THRESHOLD
): TimeToForget {
  const state = fsrsStateOf(card);
  const last = state.lastReview;
  if (!Number.isFinite(state.stability) || state.stability <= 0 || last == null) {
    // No curve: this card has never been retrieved, so there is no R(t) to
    // read. Its own due moment is the only clock it has — which is exactly how
    // a fresh import looks (every card created due, none reviewed), so without
    // it the whole backlog reads as "nothing left" and cannot be ranked at all.
    const dueMs = timeOf(card.nextReview);
    const remainingDays = Number.isFinite(dueMs)
      ? (dueMs - nowMs) / MS_PER_DAY
      : Number.MAX_SAFE_INTEGER;
    return {
      trackable: false,
      retrievability: 0,
      totalDays: 0,
      remainingDays,
      overdue: remainingDays <= 0,
      fadingNow: remainingDays <= 0 && remainingDays > -0.5 / 24,
      parts: Number.isFinite(dueMs)
        ? countdownParts(remainingDays)
        : { amount: 0, unit: "minutes" },
      threshold,
    };
  }
  const totalDays = Math.max(daysToRetention(state.stability, threshold), 0);
  const elapsedDays = Math.max((nowMs - last) / MS_PER_DAY, 0);
  const remainingDays = totalDays - elapsedDays;
  return {
    trackable: true,
    retrievability: retrievability(state.stability, elapsedDays),
    totalDays,
    remainingDays,
    overdue: remainingDays <= 0,
    fadingNow: remainingDays <= 0 && remainingDays > -0.5 / 24,
    parts: countdownParts(remainingDays),
    threshold,
  };
}

/**
 * The dashboard's "Closest to Forgetting" ordering: one list, soonest to be
 * lost first, by the same countdown that renders each row.
 *
 * Never-reviewed cards are INCLUDED rather than dropped — they have no curve,
 * but `calculateTimeToForget` gives them their own due moment as a clock, so a
 * freshly imported deck (every card due, none reviewed) ranks by how late it
 * is instead of leaving the panel to fill up with just-reviewed 99% cards
 * while hundreds of overdue cards wait in the queue.
 *
 * Two clocks are in play (R dropping below the line vs. a due moment passing),
 * so the tiers are explicit rather than compared as raw day counts:
 *   0  recall already under FORGET_THRESHOLD — the list's actual subject;
 *   1  never reviewed, and its own schedule has passed — unlearned and late;
 *   2  still holding, soonest to slip first;
 *   3  never reviewed and not due yet.
 */
export function rankByRisk<C extends CardWithFsrs>(
  cards: readonly C[],
  nowMs: number,
  limit: number
): { card: C; countdown: TimeToForget }[] {
  const keyOf = (c: TimeToForget): [number, number] => [
    c.trackable ? (c.overdue ? 0 : 2) : c.overdue ? 1 : 3,
    c.remainingDays,
  ];
  return cards
    .map((card) => ({ card, countdown: calculateTimeToForget(card, nowMs) }))
    .sort((a, b) => {
      const ka = keyOf(a.countdown);
      const kb = keyOf(b.countdown);
      return ka[0] - kb[0] || ka[1] - kb[1];
    })
    .slice(0, limit);
}

const UNIT_WORDS: Record<TimeToForgetUnit, [string, string]> = {
  minutes: ["minute", "minutes"],
  hours: ["hour", "hours"],
  days: ["day", "days"],
  months: ["month", "months"],
  years: ["year", "years"],
};

/**
 * Plain-English render of a countdown: "Fades in ~8 hours", "Overdue by
 * 1 day", "Fading now". Used by tests and any non-React surface (toasts,
 * notifications); components localize from TimeToForget.parts instead so the
 * wording stays bilingual — keep the two phrasings in step.
 */
export function formatTimeToForget(remainingDays: number): string {
  if (!Number.isFinite(remainingDays)) return "";
  if (remainingDays > 0) {
    const { amount, unit } = countdownParts(remainingDays);
    return `Fades in ~${amount} ${UNIT_WORDS[unit][amount === 1 ? 0 : 1]}`;
  }
  // Just crossed the line: "overdue by 1 minute" is noise, not information.
  if (remainingDays > -0.5 / 24) return "Fading now";
  const { amount, unit } = countdownParts(remainingDays);
  return `Overdue by ${amount} ${UNIT_WORDS[unit][amount === 1 ? 0 : 1]}`;
}

export interface FsrsIntervalPredictions {
  again: string;
  hard: string;
  good: string;
  easy: string;
}

/**
 * The FSRS-relevant state of a stored card, when the card has been touched
 * by the FSRS scheduler. Callers branch on this to decide between using
 * the state directly or lazily migrating from SM-2 fields.
 */
export type CardWithFsrs = Sm2Like & {
  fsrsStability?: number | null;
  fsrsDifficulty?: number | null;
  fsrsLapses?: number | null;
};

/** Extract the FsrsCardState a card already carries (or migrate from SM-2). */
export function fsrsStateOf(card: CardWithFsrs): FsrsCardState {
  const hasFsrs =
    typeof card.fsrsStability === "number" &&
    typeof card.fsrsDifficulty === "number" &&
    typeof card.fsrsLapses === "number";
  if (!hasFsrs) return deriveFsrsState(card);
  return {
    stability: card.fsrsStability!,
    difficulty: card.fsrsDifficulty!,
    lapses: card.fsrsLapses!,
    lastReview: card.lastReview ? new Date(card.lastReview).getTime() : null,
    reviewCount: card.reviewCount,
  };
}

/**
 * Predict next review intervals for all four rating grades for a card at `now`.
 */
export function predictFsrsIntervals(
  card: CardWithFsrs,
  nowMs: number = Date.now(),
  retention: number = REQUESTED_RETENTION
): FsrsIntervalPredictions {
  const state = fsrsStateOf(card);

  const stepAgain = stepFsrs(state, "again", nowMs, retention);
  const stepHard = stepFsrs(state, "hard", nowMs, retention);
  const stepGood = stepFsrs(state, "good", nowMs, retention);
  const stepEasy = stepFsrs(state, "easy", nowMs, retention);

  return {
    again: formatFsrsInterval(stepAgain.intervalDays),
    hard: formatFsrsInterval(stepHard.intervalDays),
    good: formatFsrsInterval(stepGood.intervalDays),
    easy: formatFsrsInterval(stepEasy.intervalDays),
  };
}

// Re-export so callers import the mapping from one place.
export { gradeFromQuality };

