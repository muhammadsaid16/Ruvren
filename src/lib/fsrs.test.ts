import { describe, expect, it } from "vitest";
import {
  FORGET_THRESHOLD,
  MAX_INTERVAL_DAYS,
  calculateTimeToForget,
  rankByRisk,
  deriveFsrsState,
  deriveFsrsStateFromLogs,
  formatTimeToForget,
  gradeFromQuality,
  initialDifficulty,
  initialStability,
  intervalFor,
  nextDifficulty,
  nextStabilityAfterForget,
  nextStabilityAfterRecall,
  retrievability,
  stepFsrs,
  type ReviewLogLike,
} from "@/lib/fsrs";
import { isCorrect } from "@/lib/card-status";

// Deterministic helper: N good reviews AT each computed interval (the real
// spaced schedule, not fixed 1-day gaps). Returns the final state and the
// per-review growth multipliers (stability_after / stability_before).
function simulateGood(n: number) {
  const DAY = 86_400_000;
  let state = { stability: 0, difficulty: 5, lapses: 0, lastReview: null as number | null, reviewCount: 0 };
  let now = 0;
  let prev = 0;
  const mults: number[] = [];
  for (let i = 0; i < n; i++) {
    const step = stepFsrs(state, "good", now);
    if (prev > 0) mults.push(step.next.stability / prev);
    state = step.next;
    prev = state.stability;
    now += step.intervalDays * DAY;
  }
  return { state, mults };
}

describe("gradeFromQuality mapping (contract 6)", () => {
  it("maps the app's 0/3/5 buttons onto FSRS grades", () => {
    expect(gradeFromQuality(0)).toBe("again");
    expect(gradeFromQuality(3)).toBe("hard");
    expect(gradeFromQuality(5)).toBe("easy");
    // Out-of-range inputs still land in the scale: sub-3 is a failed recall
    // (again), never a passing grade.
    expect(gradeFromQuality(1)).toBe("again");
    expect(gradeFromQuality(2)).toBe("again");
    expect(gradeFromQuality(4)).toBe("good");
  });

  it("keeps isCorrect(>=3) as the pass boundary", () => {
    for (const q of [0, 1, 2, 3, 4, 5]) {
      expect(isCorrect(q)).toBe(gradeFromQuality(q) !== "again");
    }
  });
});

describe("FSRS-4.5 core math", () => {
  it("initial stability follows w1..w4 by grade", () => {
    expect(initialStability("again")).toBeCloseTo(0.4872, 6);
    expect(initialStability("hard")).toBeCloseTo(1.4003, 6);
    expect(initialStability("good")).toBeCloseTo(3.7145, 6);
    expect(initialStability("easy")).toBeCloseTo(13.8206, 6);
  });

  it("retrievability decays from 1 and reaches ~0.9 at stability", () => {
    expect(retrievability(5, 0)).toBe(1);
    // At t = stability, r = (1 + FACTOR)^DECAY — the FSRS calibration point.
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 5);
    expect(retrievability(10, 20)).toBeLessThan(0.9);
    expect(retrievability(0, 5)).toBe(0);
  });

  it("harder grades grow stability less: easy > good > hard", () => {
    const base = { stability: 5, difficulty: 5, lapses: 0, lastReview: 0, reviewCount: 1 };
    const r = retrievability(5, 1);
    const sEasy = nextStabilityAfterRecall(base.difficulty, base.stability, r, "easy");
    const sGood = nextStabilityAfterRecall(base.difficulty, base.stability, r, "good");
    const sHard = nextStabilityAfterRecall(base.difficulty, base.stability, r, "hard");
    expect(sEasy).toBeGreaterThan(sGood);
    expect(sGood).toBeGreaterThan(sHard);
  });

  it("a lapse never leaves the card more stable than before", () => {
    const r = retrievability(10, 3);
    const s = nextStabilityAfterForget(5, 10, r);
    expect(s).toBeLessThanOrEqual(10);
    expect(s).toBeGreaterThan(0);
  });

  it("difficulty is clamped to 1..10 and mean-reverts upward for good answers", () => {
    const d = nextDifficulty(9, "good");
    expect(d).toBeLessThan(9);
    expect(d).toBeGreaterThanOrEqual(1);
    expect(nextDifficulty(1, "again")).toBeGreaterThan(1);
    expect(nextDifficulty(5, "easy")).toBeLessThanOrEqual(10);
  });

  // Regression: the exp form D0(G)=w4−e^(w5·(G−1))+1 is FSRS-5's formula; fed
  // FSRS-4.5 weights it crushed Good/Easy to the 1.0 clamp and intervals
  // inflated ~2× per review. FSRS-4.5 is LINEAR and anchored at Good.
  it("initial difficulty uses FSRS-4.5's linear form anchored at Good (w4)", () => {
    // Exact reference values: D0(good)=w4=5.1618, Again +2·w5, Easy −w5.
    expect(initialDifficulty("good")).toBeCloseTo(5.1618, 4);
    expect(initialDifficulty("hard")).toBeCloseTo(5.1618 + 1.2298, 4);
    expect(initialDifficulty("again")).toBeCloseTo(5.1618 + 2 * 1.2298, 4);
    expect(initialDifficulty("easy")).toBeCloseTo(5.1618 - 1.2298, 4);
    // Again is harder than Good; Easy is easier. (The exp bug made Again ≈ Good.)
    expect(initialDifficulty("again")).toBeGreaterThan(initialDifficulty("good"));
    expect(initialDifficulty("easy")).toBeLessThan(initialDifficulty("good"));
  });

  it("mean reversion anchors at w4 (D0(3)), not the Easy difficulty", () => {
    // The anchor is the w4 parameter itself; with default w7=0.031 the pull
    // is small but must be toward 5.1618.
    const d = nextDifficulty(5, "good");
    const linear = 5 - 0; // good: no ΔD
    const expected = 0.031 * 5.1618 + 0.969 * linear;
    expect(d).toBeCloseTo(expected, 6);
  });

  it("a lapsed card is scheduled for the short relearn step, not a day out", () => {
    const { state } = simulateGood(3);
    const now = state.lastReview! + 86_400_000;
    const lapse = stepFsrs(state, "again", now);
    expect(lapse.wasLapse).toBe(true);
    // 10 minutes in days, matching the Again button's "10m" promise.
    expect(lapse.intervalDays).toBeCloseTo(10 / 1440, 6);
  });

  it("intervalFor hits the requested retention and respects the ceiling", () => {
    // interval that yields r≈0.9 for s=10 must be ≈ s.
    expect(intervalFor(10)).toBeGreaterThanOrEqual(9);
    expect(intervalFor(10)).toBeLessThanOrEqual(12);
    expect(intervalFor(100_000)).toBe(MAX_INTERVAL_DAYS);
  });
});

describe("stepFsrs scheduling dynamics", () => {
  it("first review sets initial stability by grade and counts the review", () => {
    const fresh = { stability: 0, difficulty: 5, lapses: 0, lastReview: null, reviewCount: 0 };
    const now = 1_700_000_000_000;
    const good = stepFsrs(fresh, "good", now);
    expect(good.next.stability).toBeCloseTo(initialStability("good"), 6);
    expect(good.next.reviewCount).toBe(1);
    expect(good.next.lastReview).toBe(now);
    expect(good.wasLapse).toBe(false);
    expect(good.intervalDays).toBeGreaterThan(0);
  });

  it("a lapse increments lapses and schedules the card sooner than a pass", () => {
    const { state } = simulateGood(3);
    const now = state.lastReview! + 86_400_000;
    const lapse = stepFsrs(state, "again", now);
    const pass = stepFsrs(state, "good", now);
    expect(lapse.next.lapses).toBe(1);
    expect(lapse.next.stability).toBeLessThan(pass.next.stability);
    expect(lapse.intervalDays).toBeLessThan(pass.intervalDays);
  });

  it("repeated good reviews grow stability, and the growth MULTIPLIER shrinks", () => {
    // FSRS growth compounds in absolute days, but each at-interval pass
    // multiplies stability by less than the previous one did — that shrinking
    // factor (via s^-w9 and rising difficulty) is the real deceleration.
    const { state: s4, mults } = simulateGood(4);
    expect(s4.stability).toBeGreaterThan(0);
    expect(mults).toHaveLength(3);
    expect(mults[0]).toBeGreaterThan(mults[1]);
    expect(mults[1]).toBeGreaterThan(mults[2]);
    expect(mults.every((m) => m > 1)).toBe(true);
  });

  it("waiting longer before a pass yields more stability (the same r-in term)", () => {
    // Same card, same grade; reviewing late (r < 1) grows stability more than
    // reviewing immediately — the FSRS spacing-growth property.
    const s = { stability: 3, difficulty: 5, lapses: 0, lastReview: 0, reviewCount: 1 };
    const immediate = nextStabilityAfterRecall(s.difficulty, s.stability, retrievability(3, 0.01), "good");
    const late = nextStabilityAfterRecall(s.difficulty, s.stability, retrievability(3, 2), "good");
    expect(late).toBeGreaterThan(immediate);
  });
});

describe("SM-2 → FSRS migration (lazy, non-destructive)", () => {
  it("a never-reviewed card gets a neutral fresh state", () => {
    const st = deriveFsrsState({ intervalDays: 0, easeFactor: 2.5, reviewCount: 0, consecutiveAgain: 0, lastReview: null });
    expect(st.lastReview).toBeNull();
    expect(st.reviewCount).toBe(0);
    expect(st.stability).toBe(0);
    expect(st.difficulty).toBe(5);
  });

  it("a reviewed card maps interval→stability and EF→difficulty", () => {
    const st = deriveFsrsState({
      intervalDays: 12,
      easeFactor: 2.0, // harder card → difficulty above 5
      reviewCount: 5,
      consecutiveAgain: 2,
      lastReview: new Date("2026-09-01T10:00:00Z"),
    });
    expect(st.stability).toBe(12);
    expect(st.difficulty).toBeCloseTo(7, 5);
    expect(st.lapses).toBe(2);
    expect(st.lastReview).toBe(new Date("2026-09-01T10:00:00Z").getTime());
  });

  it("real review history sharpens the migration", () => {
    const DAY = 86_400_000;
    const t0 = 1_700_000_000_000;
    const logs: ReviewLogLike[] = [
      { quality: 5, reviewedAt: t0 },
      { quality: 3, reviewedAt: t0 + DAY },
      { quality: 0, reviewedAt: t0 + 2 * DAY },
      { quality: 5, reviewedAt: t0 + 20 * DAY },
      { quality: 5, reviewedAt: t0 + 30 * DAY },
    ];
    const st = deriveFsrsStateFromLogs(
      { intervalDays: 15, easeFactor: 2.3, reviewCount: 5, consecutiveAgain: 1, lastReview: new Date(t0 + 30 * DAY) },
      logs
    );
    // One real lapse survived in history.
    expect(st.lapses).toBe(1);
    // The card was reviewed on schedule and passed — stability at least the
    // SM-2 interval, difficulty pushed down by two easy passes.
    expect(st.stability).toBeGreaterThanOrEqual(15);
    expect(st.difficulty).toBeLessThan(
      deriveFsrsState({ intervalDays: 15, easeFactor: 2.3, reviewCount: 5, consecutiveAgain: 1, lastReview: new Date(t0 + 30 * DAY) }).difficulty
    );
  });

  it("calibrated difficulty stays in bounds for extreme EFs", () => {
    expect(deriveFsrsState({ intervalDays: 3, easeFactor: 1.3, reviewCount: 2, consecutiveAgain: 2, lastReview: new Date() }).difficulty).toBeLessThanOrEqual(10);
    expect(deriveFsrsState({ intervalDays: 60, easeFactor: 3.2, reviewCount: 9, consecutiveAgain: 0, lastReview: new Date() }).difficulty).toBeGreaterThanOrEqual(1);
  });
});

describe("calculateTimeToForget (per-card risk countdown)", () => {
  const DAY = 86_400_000;
  const NOW = 1_700_000_000_000;

  // A card that already carries FSRS state. intervalDays/easeFactor are set to
  // values the SM-2 migration proxy would read very differently, so any test
  // that still passes when this helper is ignored is a false positive.
  const cardWith = (stability: number, daysSinceReview: number) => ({
    intervalDays: 1,
    easeFactor: 2.5,
    reviewCount: 3,
    consecutiveAgain: 0,
    lastReview: new Date(NOW - daysSinceReview * DAY),
    fsrsStability: stability,
    fsrsDifficulty: 5,
    fsrsLapses: 0,
  });

  it("is untrackable without FSRS state instead of claiming zero seconds left", () => {
    const fresh = calculateTimeToForget(
      { intervalDays: 0, easeFactor: 2.5, reviewCount: 0, consecutiveAgain: 0, lastReview: null },
      NOW
    );
    expect(fresh.trackable).toBe(false);
    expect(fresh.retrievability).toBe(0);
    expect(fresh.overdue).toBe(false);
  });

  // A bulk import creates every card due and none reviewed. Those cards have
  // no forgetting curve, and the dashboard used to drop them entirely, leaving
  // "Closest to Forgetting" full of just-reviewed 99% cards while the late
  // backlog was invisible. Their own due moment is the clock instead.
  const neverReviewed = (nextReviewInDays: number) => ({
    intervalDays: 0,
    easeFactor: 2.5,
    reviewCount: 0,
    consecutiveAgain: 0,
    lastReview: null,
    nextReview: new Date(NOW + nextReviewInDays * DAY),
  });

  it("counts a never-reviewed card down from its own due moment", () => {
    const late = calculateTimeToForget(neverReviewed(-7), NOW);
    expect(late.trackable).toBe(false); // still no recall curve to read
    expect(late.retrievability).toBe(0);
    expect(late.overdue).toBe(true);
    expect(late.remainingDays).toBeCloseTo(-7, 6);
    expect(late.parts).toEqual({ amount: 7, unit: "days" });

    const upcoming = calculateTimeToForget(neverReviewed(3), NOW);
    expect(upcoming.overdue).toBe(false);
    expect(upcoming.remainingDays).toBeCloseTo(3, 6);
  });

  it("ranks a late never-reviewed backlog above freshly reviewed cards", () => {
    const daysSince = (d: number, stability: number) => ({
      ...cardWith(stability, d),
      nextReview: new Date(NOW - 7 * DAY),
    });
    const deck = [
      { id: "fresh", ...cardWith(0.7, 0.02), nextReview: new Date(NOW + DAY) },
      { id: "lateNew", ...neverReviewed(-7) },
      { id: "decayed", ...daysSince(50, 10), nextReview: new Date(NOW - 3 * DAY) },
      { id: "newLater", ...neverReviewed(5) },
    ];
    const ranked = rankByRisk(deck, NOW, 3).map((r) => r.card.id);
    // Most decayed first, then the 7-day-late never-reviewed card, then the one
    // still fading — and the not-yet-due new card never makes the cut.
    expect(ranked).toEqual(["decayed", "lateNew", "fresh"]);
  });

  it("solves R(t) = 0.70 by construction: the crossing time reproduces the threshold", () => {
    const ttf = calculateTimeToForget(cardWith(10, 0), NOW);
    // 44.37d is the closed form (S/FACTOR)·(0.7^-2 − 1) for S=10, pinning the
    // scale so a DAY/ms or sign slip can't hide behind the round-trip check.
    expect(ttf.totalDays).toBeCloseTo(44.371, 2);
    expect(retrievability(10, ttf.totalDays)).toBeCloseTo(FORGET_THRESHOLD, 6);
    expect(ttf.overdue).toBe(false);
    // Now, same card: the countdown is the crossing time with elapsed removed.
    expect(ttf.remainingDays).toBeCloseTo(ttf.totalDays, 6);
  });

  it("uses the card's FSRS stability, not the SM-2 interval proxy", () => {
    // intervalDays is 1 (≈4.4d to 70%) while fsrsStability is 10 (≈44.4d).
    expect(calculateTimeToForget(cardWith(10, 0), NOW).totalDays).toBeGreaterThan(30);
  });

  it("agrees with the scheduler: at 90% the crossing time IS the next interval", () => {
    for (const s of [1, 5, 10, 42.5]) {
      const at90 = calculateTimeToForget(cardWith(s, 0), NOW, 0.9);
      expect(at90.totalDays).toBeCloseTo(s, 6);
      expect(intervalFor(s)).toBe(Math.ceil(at90.totalDays));
    }
  });

  it("subtracts elapsed time, then reports overdue once the line is crossed", () => {
    const fresh = calculateTimeToForget(cardWith(10, 1), NOW);
    expect(fresh.remainingDays).toBeCloseTo(43.371, 2);
    expect(fresh.overdue).toBe(false);

    // 50 days elapsed on a 44.4-day budget: 5.6 days past the line.
    const late = calculateTimeToForget(cardWith(10, 50), NOW);
    expect(late.overdue).toBe(true);
    expect(late.remainingDays).toBeCloseTo(-5.629, 2);
    expect(late.retrievability).toBeLessThan(FORGET_THRESHOLD);
    expect(retrievability(10, 50)).toBeCloseTo(late.retrievability, 10);
  });

  it("a custom threshold moves the line, not just the label", () => {
    const strict = calculateTimeToForget(cardWith(10, 0), NOW, 0.95);
    const loose = calculateTimeToForget(cardWith(10, 0), NOW, 0.5);
    expect(strict.threshold).toBe(0.95);
    expect(strict.totalDays).toBeLessThan(10);
    expect(loose.totalDays).toBeGreaterThan(strict.totalDays);
    expect(retrievability(10, loose.totalDays)).toBeCloseTo(0.5, 6);
  });

  it("flags the half hour around the crossing as fading now", () => {
    const crossing = calculateTimeToForget(cardWith(10, 44.38), NOW);
    expect(crossing.fadingNow).toBe(true);
    expect(formatTimeToForget(crossing.remainingDays)).toBe("Fading now");
    expect(calculateTimeToForget(cardWith(10, 43), NOW).fadingNow).toBe(false);
  });

  it("buckets the countdown into minutes, hours, days, months", () => {
    const unitOf = (daysSinceReview: number, stability: number) =>
      calculateTimeToForget(cardWith(stability, daysSinceReview), NOW).parts;
    // S=1 → 4.44d to the line; 4d elapsed leaves ~10.5 hours.
    expect(unitOf(4, 1)).toEqual({ amount: 10, unit: "hours" });
    // …while 2.4d elapsed leaves ~2.04 days, the classic "Fades in ~2 days".
    expect(unitOf(2.4, 1)).toEqual({ amount: 2, unit: "days" });
    // S=30 → 133d to the line; past the 90-day cut it reads in months…
    expect(unitOf(0, 30).unit).toBe("months");
    // …and a well-consolidated card (S=200 → 887d) reads in years, not "29 months".
    expect(unitOf(0, 200)).toEqual({ amount: 2.4, unit: "years" });
    // S=0.05 → 0.22d to the line, i.e. hours when untouched…
    expect(unitOf(0, 0.05)).toEqual({ amount: 5, unit: "hours" });
    // …and minutes once 0.2d of it has elapsed (31 minutes left).
    expect(unitOf(0.2, 0.05)).toEqual({ amount: 31, unit: "minutes" });
  });
});

describe("formatTimeToForget", () => {
  it("phrases the countdown the way the dashboard reads it", () => {
    expect(formatTimeToForget(8 / 24)).toBe("Fades in ~8 hours");
    expect(formatTimeToForget(2)).toBe("Fades in ~2 days");
    expect(formatTimeToForget(20)).toBe("Fades in ~20 days");
    expect(formatTimeToForget(45)).toBe("Fades in ~45 days");
    expect(formatTimeToForget(120)).toBe("Fades in ~4 months");
    expect(formatTimeToForget(915)).toBe("Fades in ~2.5 years");
  });

  it("singularises the unit at one, and never says 24 hours", () => {
    expect(formatTimeToForget(1)).toBe("Fades in ~1 day");
    expect(formatTimeToForget(0.95)).toBe("Fades in ~23 hours");
    // Just past 23 hours the day reading is clearer than "24 hours".
    expect(formatTimeToForget(0.97)).toBe("Fades in ~1 day");
    expect(formatTimeToForget(-1)).toBe("Overdue by 1 day");
    expect(formatTimeToForget(-1.4)).toBe("Overdue by 1 day");
  });

  it("treats the moments around the crossing as now, not overdue by 1 minute", () => {
    expect(formatTimeToForget(0)).toBe("Fading now");
    expect(formatTimeToForget(-0.01)).toBe("Fading now");
    expect(formatTimeToForget(-2)).toBe("Overdue by 2 days");
    expect(formatTimeToForget(-400)).toBe("Overdue by 13 months");
    expect(formatTimeToForget(Number.NaN)).toBe("");
  });
});
