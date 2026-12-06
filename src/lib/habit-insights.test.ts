import { describe, it, expect } from "vitest";
import {
  collectActiveDayKeys,
  dayKey,
  getPeakFocusHour,
  getPersonalBests,
  getSubjectDistribution,
  streaksFromDayKeys,
} from "./habit-insights";

const NOW = new Date(2026, 9, 1, 12, 0, 0); // Oct 1 2026, noon local
const daysAgo = (n: number, hour = 12) =>
  new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - n, hour, 0, 0);

describe("dayKey / streaksFromDayKeys", () => {
  it("formats local day keys as YYYY-MM-DD", () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(dayKey(new Date(2026, 11, 31))).toBe("2026-12-31");
  });

  it("returns zeros for an empty set", () => {
    expect(streaksFromDayKeys([], NOW)).toEqual({ current: 0, best: 0 });
  });

  it("keeps yesterday alive when today has no activity yet", () => {
    const keys = [daysAgo(1), daysAgo(2), daysAgo(3)].map(dayKey);
    expect(streaksFromDayKeys(keys, NOW).current).toBe(3);
  });

  it("counts today when today is active", () => {
    const keys = [NOW, daysAgo(1), daysAgo(2)].map(dayKey);
    expect(streaksFromDayKeys(keys, NOW).current).toBe(3);
  });

  it("stops the current streak at the first gap but keeps the best ever", () => {
    // An old 5-day run, then a gap, then 2 fresh days.
    const oldRun = Array.from({ length: 5 }, (_, i) => dayKey(daysAgo(30 + i)));
    const fresh = [dayKey(daysAgo(1)), dayKey(daysAgo(2))];
    const streaks = streaksFromDayKeys([...oldRun, ...fresh], NOW);
    expect(streaks.current).toBe(2);
    expect(streaks.best).toBe(5);
  });

  it("ignores malformed keys", () => {
    expect(streaksFromDayKeys(["not-a-day", ""], NOW)).toEqual({
      current: 0,
      best: 0,
    });
  });
});

describe("collectActiveDayKeys", () => {
  it("unions session days and review days without duplicates", () => {
    const sessions = [{ startedAt: daysAgo(1, 9) }, { startedAt: daysAgo(1, 22) }];
    const reviews = [{ reviewedAt: daysAgo(1, 10) }, { reviewedAt: daysAgo(2, 10) }];
    const keys = collectActiveDayKeys(sessions, reviews);
    expect(keys.size).toBe(2);
    expect(keys.has(dayKey(daysAgo(1)))).toBe(true);
    expect(keys.has(dayKey(daysAgo(2)))).toBe(true);
  });
});

describe("getPeakFocusHour", () => {
  it("returns null when there is no data", () => {
    expect(getPeakFocusHour([], [])).toBeNull();
  });

  it("finds the densest 2-hour window and its success rate", () => {
    const reviews = [
      { reviewedAt: new Date(2026, 9, 1, 4, 10), quality: 5 },
      { reviewedAt: new Date(2026, 9, 1, 4, 40), quality: 2 },
      { reviewedAt: new Date(2026, 9, 1, 5, 5), quality: 4 },
    ];
    const peak = getPeakFocusHour(reviews, []);
    expect(peak).not.toBeNull();
    expect(peak!.startHour).toBe(4);
    expect(peak!.endHour).toBe(6);
    expect(peak!.label).toBe("4:00 AM - 6:00 AM");
    expect(peak!.eventCount).toBe(3);
    expect(peak!.successRate).toBeCloseTo(2 / 3, 5);
  });

  it("counts completed sessions as events and uncompleted ones as failures", () => {
    const sessions = [
      { startedAt: new Date(2026, 9, 1, 14, 0), durationMin: 25, completed: true },
      { startedAt: new Date(2026, 9, 1, 14, 30), durationMin: 25, completed: false },
    ];
    const peak = getPeakFocusHour([], sessions);
    expect(peak!.startHour).toBe(14);
    expect(peak!.eventCount).toBe(2);
    expect(peak!.successRate).toBe(0.5);
  });

  it("wraps past midnight", () => {
    const reviews = [{ reviewedAt: new Date(2026, 9, 1, 23, 30), quality: 5 }];
    const peak = getPeakFocusHour(reviews, []);
    expect(peak!.startHour).toBe(23);
    expect(peak!.endHour).toBe(1);
    expect(peak!.label).toBe("11:00 PM - 1:00 AM");
  });

  it("treats a review with no quality (old row) as a success", () => {
    const reviews = [{ reviewedAt: new Date(2026, 9, 1, 4, 10), quality: null }];
    const peak = getPeakFocusHour(reviews, []);
    expect(peak!.successRate).toBe(1);
  });
});

describe("getSubjectDistribution", () => {
  const now = NOW;

  it("shares minutes per subject over the last 30 days only", () => {
    const sessions = [
      { subjectId: "a", startedAt: daysAgo(1), durationMin: 60 },
      { subjectId: "b", startedAt: daysAgo(2), durationMin: 30 },
      { subjectId: "a", startedAt: daysAgo(40), durationMin: 500 }, // outside window
      { subjectId: null, startedAt: daysAgo(3), durationMin: 10 },
      { subjectId: "c", startedAt: daysAgo(4), durationMin: 0 }, // ignored
    ];
    const shares = getSubjectDistribution(sessions, { now });
    expect(shares.map((s) => s.subjectId)).toEqual(["a", "b", "unknown"]);
    expect(shares[0].percent).toBe(60);
    expect(shares[1].percent).toBe(30);
    expect(shares[2].percent).toBe(10);
    expect(shares[0].minutes).toBe(60);
  });

  it("counts an uncompleted session's minutes (time was still spent)", () => {
    const shares = getSubjectDistribution(
      [{ subjectId: "a", startedAt: daysAgo(1), durationMin: 20, completed: false }],
      { now }
    );
    expect(shares[0].minutes).toBe(20);
  });

  it("returns an empty list with no sessions", () => {
    expect(getSubjectDistribution([], { now })).toEqual([]);
  });
});

describe("getPersonalBests", () => {
  it("returns zeros/nulls when there is no history", () => {
    expect(getPersonalBests([], [], NOW)).toEqual({
      longestFocusMin: 0,
      mostActiveDay: null,
      currentStreakDays: 0,
      bestStreakDays: 0,
    });
  });

  it("finds the longest single focus session", () => {
    const sessions = [
      { startedAt: daysAgo(1), durationMin: 25 },
      { startedAt: daysAgo(2), durationMin: 90 },
      { startedAt: daysAgo(3), durationMin: 45 },
    ];
    expect(getPersonalBests(sessions, [], NOW).longestFocusMin).toBe(90);
  });

  it("finds the day with the most reviews; ties go to the most recent", () => {
    const reviews = [
      ...Array.from({ length: 5 }, () => ({ reviewedAt: daysAgo(10, 9) })),
      ...Array.from({ length: 7 }, () => ({ reviewedAt: daysAgo(4, 9) })),
      ...Array.from({ length: 7 }, () => ({ reviewedAt: daysAgo(2, 21) })),
    ];
    const bests = getPersonalBests([], reviews, NOW);
    expect(bests.mostActiveDay).toEqual({
      date: dayKey(daysAgo(2)),
      count: 7,
    });
  });

  it("reports current vs best streak from sessions and reviews together", () => {
    // Fresh 3-day run ending yesterday...
    const fresh = [daysAgo(1), daysAgo(2), daysAgo(3)];
    // ...plus an older 6-day run that the gap between them broke.
    const old = Array.from({ length: 6 }, (_, i) => daysAgo(20 + i));
    const sessions = [...fresh, ...old].map((d) => ({
      startedAt: d,
      durationMin: 25,
    }));
    const bests = getPersonalBests(sessions, [], NOW);
    expect(bests.currentStreakDays).toBe(3);
    expect(bests.bestStreakDays).toBe(6);
  });
});
