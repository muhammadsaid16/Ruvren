import { describe, expect, it } from "vitest";
import {
  LEECH_LAPSE_THRESHOLD,
  LEECH_MAX_INTERVAL_DAYS,
  RELEARN_STEP_DAYS,
  SUBJECT_PRIOR_MIN_REVIEWS,
  intervalFor,
  nextDifficulty,
  sameDayGrowthFactor,
  stepFsrs,
  subjectDifficultyPrior,
  type FsrsCardState,
} from "./fsrs";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const T0 = Date.parse("2026-09-10T09:00:00Z");

function card(over: Partial<FsrsCardState> = {}): FsrsCardState {
  return {
    stability: 30,
    difficulty: 5,
    lapses: 0,
    lastReview: T0 - 30 * DAY, // a month ago: normal (not same-day) spacing
    reviewCount: 10,
    ...over,
  };
}

describe("fix 1 — same-day guard", () => {
  it("credits a same-day success with growth (previously exactly zero)", () => {
    const g = sameDayGrowthFactor(5, 30);
    expect(g).toBeGreaterThan(1);
  });

  it("never grants more than a real review would, and never more than 1.5x", () => {
    // With these weights a genuine review at low stability grows ~21x, so a
    // percentage credit would compound catastrophically under cramming. The
    // guard must be a ceiling, not a fraction.
    const g = sameDayGrowthFactor(5, 30);
    expect(g).toBeLessThanOrEqual(1.5);
    expect(g).toBeGreaterThan(1);
    // And it can never exceed the true growth for the same card.
    const realGrowth =
      1 +
      Math.exp(1.6474) * (11 - 5) * Math.pow(30, -0.1367); // FSRS_W[8]/[9]
    expect(g).toBeLessThanOrEqual(realGrowth);
  });

  it("holds stability flat on a same-day lapse instead of collapsing it", () => {
    const before = card({ stability: 30, lastReview: T0 - HOUR });
    const after = stepFsrs(before, "again", T0);
    expect(after.next.stability).toBe(before.stability);
    // Still counts as a miss, and still comes back the same session.
    expect(after.next.lapses).toBe(before.lapses + 1);
    expect(after.intervalDays).toBe(RELEARN_STEP_DAYS);
  });

  it("still collapses stability on a NORMAL (non-same-day) lapse", () => {
    // Guards against the same-day branch swallowing real lapses.
    const before = card({ stability: 30, lastReview: T0 - 30 * DAY });
    const after = stepFsrs(before, "again", T0);
    expect(after.next.stability).toBeLessThan(before.stability);
  });

  it("grows stability on a same-day success", () => {
    const before = card({ stability: 30, lastReview: T0 - HOUR });
    const after = stepFsrs(before, "good", T0);
    expect(after.next.stability).toBeGreaterThan(before.stability);
  });

  it("treats a review just past the 12h window as normal", () => {
    const before = card({ stability: 30, lastReview: T0 - 13 * HOUR });
    const after = stepFsrs(before, "again", T0);
    expect(after.next.stability).toBeLessThan(before.stability);
  });
});

describe("fix 2 — leech interval cap", () => {
  it("caps a leech at 7 days", () => {
    expect(intervalFor(400, 0.9, LEECH_LAPSE_THRESHOLD)).toBe(LEECH_MAX_INTERVAL_DAYS);
  });

  it("leaves a healthy card uncapped", () => {
    expect(intervalFor(400, 0.9, LEECH_LAPSE_THRESHOLD - 1)).toBeGreaterThan(
      LEECH_MAX_INTERVAL_DAYS
    );
  });

  it("never raises a short interval to the cap", () => {
    // A 1-day interval must stay 1 day; the cap only bounds from above.
    expect(intervalFor(0.2, 0.9, 99)).toBe(1);
  });

  it("applies through stepFsrs once a card crosses the lapse threshold", () => {
    const atThreshold = card({ stability: 400, lapses: LEECH_LAPSE_THRESHOLD - 1, lastReview: T0 - 30 * DAY });
    const after = stepFsrs(atThreshold, "again", T0);
    expect(after.next.lapses).toBe(LEECH_LAPSE_THRESHOLD);
    // The lapse itself schedules a relearn step…
    expect(after.intervalDays).toBe(RELEARN_STEP_DAYS);
    // …but the NEXT normal interval is capped.
    const nextGood = stepFsrs({ ...after.next, lastReview: T0 - 30 * DAY }, "good", T0);
    expect(nextGood.intervalDays).toBeLessThanOrEqual(LEECH_MAX_INTERVAL_DAYS);
  });
});

describe("fix 3 — per-subject difficulty prior", () => {
  it("is exactly zero below the evidence threshold (cold start unchanged)", () => {
    expect(subjectDifficultyPrior([])).toBe(0);
    expect(
      subjectDifficultyPrior(new Array(SUBJECT_PRIOR_MIN_REVIEWS - 1).fill(1))
    ).toBe(0);
  });

  it("reads a failing subject as harder (positive offset)", () => {
    expect(subjectDifficultyPrior(new Array(40).fill(1))).toBeGreaterThan(0);
  });

  it("reads an easy subject as easier (negative offset)", () => {
    expect(subjectDifficultyPrior(new Array(40).fill(4))).toBeLessThan(0);
  });

  it("is zero for an all-Good subject (the anchor itself)", () => {
    expect(subjectDifficultyPrior(new Array(40).fill(3))).toBeCloseTo(0, 10);
  });

  it("uses the median, so one bad session cannot drag the whole subject", () => {
    const mixed = [...new Array(38).fill(3), 1, 1];
    expect(subjectDifficultyPrior(mixed)).toBeCloseTo(0, 10);
  });

  it("leaves nextDifficulty bit-for-bit identical when the prior is 0", () => {
    for (const d of [1, 4, 7, 10]) {
      for (const g of ["again", "hard", "good", "easy"] as const) {
        expect(nextDifficulty(d, g, 0)).toBe(nextDifficulty(d, g));
      }
    }
  });

  it("shifts reversion toward harder when the prior is positive", () => {
    const neutral = nextDifficulty(6, "good", 0);
    const harder = nextDifficulty(6, "good", 2);
    expect(harder).toBeGreaterThan(neutral);
  });

  it("stays inside the 1..10 difficulty clamp", () => {
    for (const grade of [1, 2, 3, 4]) {
      for (const n of [25, 100]) {
        const prior = subjectDifficultyPrior(new Array(n).fill(grade));
        const d = nextDifficulty(5, "good", prior);
        expect(d).toBeGreaterThanOrEqual(1);
        expect(d).toBeLessThanOrEqual(10);
      }
    }
  });
});