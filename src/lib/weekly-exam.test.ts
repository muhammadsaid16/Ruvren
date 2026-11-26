import { describe, expect, it } from "vitest";
import {
  currentRetention,
  diagnosticWeight,
  selectWeeklyExam,
  smoothedLapseRate,
  weeklyExamStatus,
  type ExamCandidate,
} from "./weekly-exam";

const NOW = Date.parse("2026-09-10T12:00:00Z");
const DAY = 86_400_000;

function card(over: Partial<ExamCandidate> & { cardId: string }): ExamCandidate {
  return {
    subjectId: "s1",
    bundleId: "b1",
    stability: 10,
    lastReview: NOW - DAY,
    lapses: 0,
    reviewCount: 5,
    ...over,
  };
}

describe("weekly exam sampler", () => {
  it("prefers decayed cards over healthy ones", () => {
    const healthy = card({ cardId: "healthy", stability: 400, lastReview: NOW - DAY });
    const decayed = card({ cardId: "decayed", stability: 1.2, lastReview: NOW - 9 * DAY });
    expect(currentRetention(decayed, NOW)).toBeLessThan(currentRetention(healthy, NOW));
    expect(diagnosticWeight(decayed, NOW).weight).toBeGreaterThan(
      diagnosticWeight(healthy, NOW).weight
    );
  });

  it("rewards lapses and oscillation, all else equal", () => {
    const base = card({ cardId: "base" });
    const lapsed = card({ cardId: "lapsed", lapses: 6, reviewCount: 12 });
    const wobbly = card({ cardId: "wobbly", flipRate: 0.8 });
    const w0 = diagnosticWeight(base, NOW).weight;
    expect(diagnosticWeight(lapsed, NOW).weight).toBeGreaterThan(w0);
    expect(diagnosticWeight(wobbly, NOW).weight).toBeGreaterThan(w0);
  });

  it("smooths the lapse rate toward 0.5 so a lone miss is not read as chronic", () => {
    // Raw rate for 1 lapse in 1 review is 1.0 — "always fails".
    // Laplace smoothing (k+1)/(n+2) pulls it well below that.
    expect(smoothedLapseRate(1, 1)).toBeLessThan(1);
    expect(smoothedLapseRate(1, 1)).toBeCloseTo(2 / 3, 5);
    // A genuinely lapsed card still scores high.
    expect(smoothedLapseRate(9, 12)).toBeGreaterThan(0.5);
    // A clean card stays low rather than being inflated by the prior.
    expect(smoothedLapseRate(0, 10)).toBeLessThan(0.15);
  });

  it("ignores cards with no FSRS state rather than ranking them as forgotten", () => {
    const never = card({ cardId: "never", stability: 0, lastReview: null });
    expect(currentRetention(never, NOW)).toBe(0);
    const picked = selectWeeklyExam([never], { now: NOW });
    expect(picked).toHaveLength(0);
  });

  it("holds a per-subject floor so a large deck cannot absorb the exam", () => {
    // One subject owns 200 cards; three others own 1 each.
    const cands: ExamCandidate[] = [];
    for (let i = 0; i < 200; i++) {
      cands.push(card({ cardId: `big-${i}`, subjectId: "big", stability: 1.1, lastReview: NOW - 9 * DAY }));
    }
    for (const s of ["a", "b", "c"]) {
      cands.push(card({ cardId: `small-${s}`, subjectId: s, stability: 1.1, lastReview: NOW - 9 * DAY }));
    }
    const picked = selectWeeklyExam(cands, { count: 12, now: NOW });
    const subjects = new Set(picked.map((p) => p.card.subjectId));
    expect(subjects.has("a")).toBe(true);
    expect(subjects.has("b")).toBe(true);
    expect(subjects.has("c")).toBe(true);
    expect(picked).toHaveLength(12);
  });

  it("is deterministic for a given seed", () => {
    const cands = Array.from({ length: 60 }, (_, i) =>
      card({ cardId: `c${i}`, subjectId: `s${i % 4}`, stability: 1 + (i % 7), lastReview: NOW - (i % 5) * DAY })
    );
    const a = selectWeeklyExam(cands, { seed: 42, now: NOW }).map((x) => x.card.cardId);
    const b = selectWeeklyExam(cands, { seed: 42, now: NOW }).map((x) => x.card.cardId);
    expect(a).toEqual(b);
  });

  it("never returns duplicates or more than requested", () => {
    const cands = Array.from({ length: 30 }, (_, i) => card({ cardId: `c${i}` }));
    const picked = selectWeeklyExam(cands, { count: 10, now: NOW });
    expect(new Set(picked.map((p) => p.card.cardId)).size).toBe(10);
    // Asking for more than exist returns everything, not fewer.
    expect(selectWeeklyExam(cands, { count: 999, now: NOW })).toHaveLength(30);
  });
});

describe("weekly exam trigger", () => {
  it("is due immediately for a student who has never taken one", () => {
    const s = weeklyExamStatus(null, NOW);
    expect(s.due).toBe(true);
    expect(s.daysSinceLast).toBe(Infinity);
  });

  it("is due once 7 days have elapsed, not before", () => {
    expect(weeklyExamStatus(NOW - 6.9 * DAY, NOW).due).toBe(false);
    expect(weeklyExamStatus(NOW - 7 * DAY, NOW).due).toBe(true);
    expect(weeklyExamStatus(NOW - 8 * DAY, NOW).due).toBe(true);
  });

  it("reports when the next exam is due", () => {
    const s = weeklyExamStatus(NOW - 2 * DAY, NOW);
    expect(s.due).toBe(false);
    expect(s.nextDueAt).toBe(NOW + 5 * DAY);
  });
});