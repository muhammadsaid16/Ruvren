import { describe, it, expect } from "vitest";
import { isDueCard, byDueDateAsc, filterDueCards, nextAfterRating } from "@/lib/review-queue";

const NOW = new Date("2026-09-07T12:00:00Z").getTime();
const card = (nextReview: string | Date | number) => ({ nextReview });

describe("isDueCard", () => {
  it("treats past and exactly-now reviews as due", () => {
    expect(isDueCard(card("2026-09-01T00:00:00Z"), NOW)).toBe(true);
    expect(isDueCard(card(NOW), NOW)).toBe(true);
  });

  it("treats future reviews (+30d regression case) as not due", () => {
    expect(isDueCard(card("2026-10-07T12:00:00Z"), NOW)).toBe(false);
    expect(isDueCard(card(NOW + 1), NOW)).toBe(false);
  });

  it("accepts Date and epoch-ms shapes", () => {
    expect(isDueCard(card(new Date(NOW - 1000)), NOW)).toBe(true);
    expect(isDueCard(card(NOW + 1000), NOW)).toBe(false);
  });

  it("treats null, undefined, 0, and invalid dates as not due", () => {
    expect(isDueCard(card(null as unknown as string), NOW)).toBe(false);
    expect(isDueCard(card(undefined as unknown as string), NOW)).toBe(false);
    expect(isDueCard(card(0), NOW)).toBe(false);
    expect(isDueCard(card("invalid-date"), NOW)).toBe(false);
  });
});

describe("filterDueCards", () => {
  it("drops non-due cards and sorts most-overdue-first", () => {
    const dueLate = card("2026-09-06T12:00:00Z");
    const dueEarly = card("2026-09-01T12:00:00Z");
    const future = card("2026-10-07T12:00:00Z");
    // input in newest-first (management) order, like getBundleCards
    const out = filterDueCards([future, dueLate, dueEarly], NOW);
    expect(out).toEqual([dueEarly, dueLate]);
  });

  it("returns [] for an empty or all-future queue", () => {
    expect(filterDueCards([], NOW)).toEqual([]);
    expect(filterDueCards([card("2027-01-01T00:00:00Z")], NOW)).toEqual([]);
  });
});

describe("byDueDateAsc", () => {
  it("orders earliest nextReview first", () => {
    const a = card("2026-09-05T00:00:00Z");
    const b = card("2026-09-02T00:00:00Z");
    expect([a, b].sort(byDueDateAsc)).toEqual([b, a]);
  });
});

describe("nextAfterRating", () => {
  const base = {
    servingFromLearningQueue: false,
    correct: true,
    reviewIndex: 0,
    reviewQueueLength: 3,
    learningQueueLength: 0,
  };

  it("steps forward while main-queue cards remain", () => {
    expect(nextAfterRating({ ...base, reviewIndex: 0 })).toEqual({ kind: "advance", reviewIndex: 1 });
    expect(nextAfterRating({ ...base, reviewIndex: 1 })).toEqual({ kind: "advance", reviewIndex: 2 });
  });

  it("finishes the run on a correct last card with nothing to relearn", () => {
    expect(nextAfterRating({ ...base, reviewIndex: 2 })).toEqual({ kind: "finish", reviewIndex: 0 });
  });

  it("hands off to relearning when the last card was wrong", () => {
    expect(nextAfterRating({ ...base, reviewIndex: 2, correct: false })).toEqual({ kind: "handoff", reviewIndex: 0 });
  });

  it("hands off on a correct last card while a relearn pass is already waiting", () => {
    expect(nextAfterRating({ ...base, reviewIndex: 2, learningQueueLength: 2 })).toEqual({ kind: "handoff", reviewIndex: 0 });
  });

  it("requeues a wrong relearning card and drops a correct one", () => {
    const relearn = { ...base, servingFromLearningQueue: true, reviewQueueLength: 0 };
    expect(nextAfterRating({ ...relearn, correct: false })).toEqual({ kind: "requeue", reviewIndex: null });
    expect(nextAfterRating({ ...relearn, correct: true })).toEqual({ kind: "relearn-done", reviewIndex: null });
  });

  it("does not advance the main queue while serving from the relearning queue", () => {
    const relearn = { ...base, servingFromLearningQueue: true, correct: true, reviewIndex: 1, reviewQueueLength: 3 };
    expect(nextAfterRating(relearn).reviewIndex).toBeNull();
  });

  it("finishes immediately on a single correct card", () => {
    expect(nextAfterRating({ ...base, reviewQueueLength: 1, reviewIndex: 0 })).toEqual({ kind: "finish", reviewIndex: 0 });
  });
});
