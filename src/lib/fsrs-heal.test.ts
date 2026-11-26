import { describe, expect, it } from "vitest";
import { FSRS_W, gradeFromQuality, initialDifficulty, stepFsrs } from "@/lib/fsrs";
import { allGoodStability, healCard, honestMinDifficulty, replayHonestState } from "@/lib/fsrs-heal";

const DAY = 86_400_000;
const NOW = 1_700_000_000_000;

/**
 * Simulate the OLD buggy schedule: the exp-formula D0 crushed difficulty to
 * the 1.0 clamp and mean-reversion anchored at that clamp kept it pinned
 * there, so growth ran at (11 − ~1) ≈ 10 instead of the honest (11 − D).
 */
function simulateBuggy(qualities: (0 | 3 | 4 | 5)[]) {
  let state = { stability: 0, difficulty: 1.0, lapses: 0, lastReview: null as number | null, reviewCount: 0 };
  let now = NOW;
  const intervals: number[] = [];
  for (let i = 0; i < qualities.length; i++) {
    const q = qualities[i];
    const grade = gradeFromQuality(q);
    const first = state.lastReview === null;
    const elapsed = first ? 0 : Math.max((now - state.lastReview!) / DAY, 0);
    const r = first ? 1 : Math.pow(1 + (19 / 81) * (elapsed / state.stability), -0.5);
    let stability: number;
    if (first) {
      stability = FSRS_W[grade === "again" ? 0 : grade === "hard" ? 1 : grade === "good" ? 2 : 3];
    } else if (grade === "again") {
      stability = Math.min(state.stability, FSRS_W[11] * Math.pow(state.difficulty, -FSRS_W[12]) * (Math.pow(state.stability + 1, FSRS_W[13]) - 1) * Math.exp(FSRS_W[14] * (1 - r)));
    } else {
      const growth =
        1 +
        Math.exp(FSRS_W[8]) *
          (11 - state.difficulty) *
          Math.pow(state.stability, -FSRS_W[9]) *
          (Math.exp(FSRS_W[10] * (1 - r)) - 1) *
          (grade === "hard" ? FSRS_W[15] : grade === "easy" ? FSRS_W[16] : 1);
      stability = state.stability * growth;
    }
    // The bug's mean reversion anchored at the clamp: difficulty stays ~1.
    state = { stability, difficulty: 1.0, lapses: grade === "again" ? state.lapses + 1 : state.lapses, lastReview: now, reviewCount: i + 1 };
    const interval = Math.max(1, Math.ceil((stability / (19 / 81)) * (Math.pow(0.9, -2) - 1)));
    intervals.push(interval);
    now += interval * DAY;
  }
  return { finalStability: state.stability, finalDifficulty: state.difficulty, finalInterval: intervals[intervals.length - 1] ?? 0, reviewCount: qualities.length, lastReview: now - (intervals[intervals.length - 1] ?? 0) * DAY + 0 * DAY, intervals };
}

describe("replayHonestState (exact reconstruction)", () => {
  it("matches what reviewFlashcardWithLog writes today", () => {
    const logs = [
      { quality: 4, reviewedAt: NOW },
      { quality: 4, reviewedAt: NOW + 4 * DAY },
      { quality: 3, reviewedAt: NOW + 4 * DAY + 9 * DAY },
    ];
    let s = { stability: 0, difficulty: 5, lapses: 0, lastReview: null as number | null, reviewCount: 0 };
    for (const l of logs) {
      s = stepFsrs(s, gradeFromQuality(l.quality), l.reviewedAt).next;
    }
    const replayed = replayHonestState(logs);
    expect(replayed.stability).toBeCloseTo(s.stability, 6);
    expect(replayed.difficulty).toBeCloseTo(s.difficulty, 6);
    expect(replayed.reviewCount).toBe(3);
  });

  it("handles a lapse in the history", () => {
    const replayed = replayHonestState([
      { quality: 4, reviewedAt: NOW },
      { quality: 0, reviewedAt: NOW + 5 * DAY },
    ]);
    expect(replayed.lapses).toBe(1);
    expect(replayed.stability).toBeLessThan(FSRS_W[2]);
  });
});

describe("honestMinDifficulty (the bug's fingerprint)", () => {
  it("the honest all-Easy floor starts at D0(easy) and descends", () => {
    expect(honestMinDifficulty(1)).toBeCloseTo(initialDifficulty("easy"), 6);
    expect(honestMinDifficulty(2)).toBeLessThan(honestMinDifficulty(1));
    expect(honestMinDifficulty(3)).toBeLessThan(honestMinDifficulty(2));
  });

  it("the buggy state (difficulty ≈ 1) sits far below the honest floor early", () => {
    expect(1.0).toBeLessThan(honestMinDifficulty(1) - 0.05);
    expect(1.0).toBeLessThan(honestMinDifficulty(3) - 0.05);
  });

  it("from 4+ reviews on, honest all-Easy also reaches the clamp (signature void)", () => {
    expect(honestMinDifficulty(6)).toBeLessThan(1.05);
  });
});

describe("allGoodStability (no-logs re-cap estimate)", () => {
  it("grows with review count, compounding from the Good initial stability", () => {
    const g2 = allGoodStability(2);
    const g3 = allGoodStability(3);
    expect(g2).toBeCloseTo(14.8, 1); // w2 then one on-schedule Good step
    expect(g3).toBeGreaterThan(g2);
    // Sane magnitudes for the early-review window where the fallback applies.
    expect(g2).toBeLessThan(20);
    expect(g3).toBeLessThan(60);
  });
});

describe("healCard (inflate-damage migration)", () => {
  it("leaves a card whose stability matches its replayed history untouched", () => {
    const logs = [
      { quality: 4, reviewedAt: NOW },
      { quality: 4, reviewedAt: NOW + 4 * DAY },
    ];
    const honest = replayHonestState(logs);
    const card = {
      id: "c1",
      fsrsStability: honest.stability,
      fsrsDifficulty: honest.difficulty,
      reviewCount: 2,
      lastReview: NOW + 4 * DAY,
      intervalDays: 12,
    };
    expect(healCard(card, logs)).toBeNull();
  });

  it("tolerates small drift (±2%) so honest cards don't churn", () => {
    const logs = [{ quality: 4, reviewedAt: NOW }];
    const honest = replayHonestState(logs);
    const card = { id: "c2", fsrsStability: honest.stability * 1.01, reviewCount: 1, lastReview: NOW, intervalDays: 12 };
    expect(healCard(card, logs)).toBeNull();
  });

  it("leaves cards without FSRS state untouched", () => {
    expect(healCard({ id: "c3", fsrsStability: null, reviewCount: 4, lastReview: NOW, intervalDays: 9 }, [])).toBeNull();
  });

  it("heals a card inflated by the bug, using its real logs (exact repair)", () => {
    const buggy = simulateBuggy([4, 4, 4]);
    const logs = [
      { quality: 4, reviewedAt: NOW },
      { quality: 4, reviewedAt: NOW + DAY },
      { quality: 4, reviewedAt: NOW + 2 * DAY },
    ];
    const card = {
      id: "c4",
      fsrsStability: buggy.finalStability,
      fsrsDifficulty: buggy.finalDifficulty,
      reviewCount: 3,
      lastReview: NOW + 2 * DAY,
      intervalDays: buggy.finalInterval,
    };
    const h = healCard(card, logs);
    expect(h).not.toBeNull();
    const honest = replayHonestState(logs);
    expect(h!.fsrsStability).toBeCloseTo(honest.stability, 6);
    expect(h!.fsrsStability).toBeLessThan(card.fsrsStability);
    expect(h!.intervalDays).toBeLessThan(card.intervalDays);
    expect(h!.nextReviewMs).toBe(NOW + 2 * DAY + h!.intervalDays * DAY);
  });

  it("no logs + bug signature (difficulty pinned at the clamp) → re-capped", () => {
    const card = {
      id: "c5",
      fsrsStability: 365,
      fsrsDifficulty: 1.0, // impossible honestly within 2 reviews
      reviewCount: 2,
      lastReview: NOW - DAY,
      intervalDays: 365,
    };
    const h = healCard(card, [])!;
    expect(h.fsrsStability).toBeCloseTo(allGoodStability(2), 6);
    expect(h.fsrsStability).toBeLessThan(20);
    expect(h.intervalDays).toBeLessThan(25);
  });

  it("no logs + honest difficulty within the signature window → untouched", () => {
    const card = {
      id: "c6",
      fsrsStability: 365,
      fsrsDifficulty: initialDifficulty("easy"), // exactly D0(easy) after 1 review — legal
      reviewCount: 1,
      lastReview: NOW,
      intervalDays: 365,
    };
    expect(healCard(card, [])).toBeNull();
  });

  it("no logs + bug signature past review 3 → untouched (signature void there)", () => {
    const card = {
      id: "c7",
      fsrsStability: 365,
      fsrsDifficulty: 1.0, // ambiguous: honest all-Easy also clamps by review 6
      reviewCount: 6,
      lastReview: NOW - DAY,
      intervalDays: 365,
    };
    expect(healCard(card, [])).toBeNull();
  });

  it("never heals upward (a manually-reset card is not damage)", () => {
    const logs = [
      { quality: 4, reviewedAt: NOW },
      { quality: 4, reviewedAt: NOW + 14 * DAY },
    ];
    const honest = replayHonestState(logs);
    const card = { id: "c7", fsrsStability: 3, fsrsDifficulty: honest.difficulty, reviewCount: 2, lastReview: NOW + 14 * DAY, intervalDays: 3 };
    expect(healCard(card, logs)).toBeNull();
  });
});
