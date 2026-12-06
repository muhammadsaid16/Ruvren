import { describe, expect, it } from "vitest";
import {
  cardRetention,
  projectRetention,
  summarizeRetention,
  type RetentionCard,
} from "@/lib/stats/retention-engine";

const DAY = 86_400_000;
const NOW = 1_700_000_000_000;

function card(over: Partial<RetentionCard> & { id: string }): RetentionCard {
  return { fsrsStability: 10, lastReview: NOW - 5 * DAY, reviewCount: 3, ...over };
}

describe("cardRetention (current recall probability)", () => {
  it("a card reviewed at its stability age sits at ~0.9", () => {
    const c = card({ id: "a", lastReview: NOW - 10 * DAY, fsrsStability: 10 });
    const r = cardRetention(c, NOW);
    expect(r.trackable).toBe(true);
    expect(r.r).toBeGreaterThan(0.89);
    expect(r.r).toBeLessThan(0.91);
  });

  it("older last review → lower recall", () => {
    const fresh = cardRetention(card({ id: "a", lastReview: NOW - DAY }), NOW);
    const stale = cardRetention(card({ id: "b", lastReview: NOW - 40 * DAY }), NOW);
    expect(fresh.r).toBeGreaterThan(stale.r);
  });

  it("never-reviewed / untracked cards are excluded, not zero-recall", () => {
    expect(cardRetention(card({ id: "c", fsrsStability: null }), NOW).trackable).toBe(false);
    expect(cardRetention(card({ id: "d", lastReview: null }), NOW).trackable).toBe(false);
    expect(cardRetention({ id: "e", reviewCount: 0, lastReview: null }, NOW).trackable).toBe(false);
  });
});

describe("summarizeRetention (health buckets)", () => {
  it("buckets by the 0.9 / 0.8 thresholds and averages trackable cards only", () => {
    const summary = summarizeRetention([
      { id: "a", r: 0.95, trackable: true },  // strong
      { id: "b", r: 0.85, trackable: true },  // dueSoon
      { id: "c", r: 0.60, trackable: true },  // atRisk
      { id: "d", r: 0, trackable: false },    // untracked — excluded
    ]);
    expect(summary.strong).toBe(1);
    expect(summary.dueSoon).toBe(1);
    expect(summary.atRisk).toBe(1);
    expect(summary.untracked).toBe(1);
    expect(summary.trackable).toBe(3);
    expect(summary.average).toBeCloseTo((0.95 + 0.85 + 0.6) / 3, 6);
  });

  it("an empty library is all zeros, not NaN", () => {
    const s = summarizeRetention([]);
    expect(s.average).toBe(0);
    expect(s.trackable).toBe(0);
  });
});

describe("projectRetention (30-day forgetting curve)", () => {
  it("starts at today's average and decays monotonically", () => {
    const cards = [
      card({ id: "a", fsrsStability: 5, lastReview: NOW - 2 * DAY }),
      card({ id: "b", fsrsStability: 20, lastReview: NOW - 4 * DAY }),
    ];
    const pts = projectRetention(cards, NOW, 30, 1);
    expect(pts).toHaveLength(31);
    expect(pts[0].day).toBe(0);
    expect(pts[30].day).toBe(30);
    for (let i = 1; i < pts.length; i++) {
      expect(pts[i].r).toBeLessThan(pts[i - 1].r);
    }
  });

  it("a perfectly stable library decays slower than a fragile one", () => {
    const strong = projectRetention([card({ id: "a", fsrsStability: 100, lastReview: NOW })], NOW, 30, 10);
    const fragile = projectRetention([card({ id: "b", fsrsStability: 1, lastReview: NOW })], NOW, 30, 10);
    expect(strong[strong.length - 1].r).toBeGreaterThan(fragile[fragile.length - 1].r);
  });

  it("returns empty for a library with nothing trackable", () => {
    expect(projectRetention([card({ id: "x", fsrsStability: null })], NOW)).toEqual([]);
  });
});
