import { describe, expect, it } from "vitest";
import {
  REQUESTED_RETENTION,
  RETENTION_MAX,
  RETENTION_MIN,
  intervalFor,
  normalizeRetention,
  stepFsrs,
} from "@/lib/fsrs";

describe("normalizeRetention (Settings slider input)", () => {
  it("passes values inside the legal band through", () => {
    expect(normalizeRetention(0.9)).toBe(0.9);
    expect(normalizeRetention(0.8)).toBe(RETENTION_MIN);
    expect(normalizeRetention(0.95)).toBe(RETENTION_MAX);
    expect(normalizeRetention(0.85)).toBe(0.85);
  });

  it("clamps out-of-range values into the band", () => {
    expect(normalizeRetention(0.5)).toBe(RETENTION_MIN);
    expect(normalizeRetention(0.99)).toBe(RETENTION_MAX);
    expect(normalizeRetention(2)).toBe(RETENTION_MAX);
    expect(normalizeRetention(0)).toBe(RETENTION_MIN);
  });

  it("falls back to the default for corrupt input", () => {
    expect(normalizeRetention(NaN)).toBe(REQUESTED_RETENTION);
    expect(normalizeRetention(undefined)).toBe(REQUESTED_RETENTION);
    expect(normalizeRetention("abc" as unknown as number)).toBe(REQUESTED_RETENTION);
  });
});

describe("retention-aware intervals", () => {
  const state = { stability: 10, difficulty: 5, lapses: 0, lastReview: 0, reviewCount: 2 };

  it("lower target retention yields LONGER intervals", () => {
    const loose = stepFsrs(state, "good", 1000, 0.8);
    const tight = stepFsrs(state, "good", 1000, 0.95);
    expect(loose.intervalDays).toBeGreaterThan(tight.intervalDays);
  });

  it("the default step matches the default requested retention", () => {
    const s = stepFsrs(state, "good", 1000);
    expect(s.intervalDays).toBe(intervalFor(s.next.stability, REQUESTED_RETENTION));
  });

  it("stability math is independent of retention (only the interval scales)", () => {
    const a = stepFsrs(state, "good", 1000, 0.8);
    const b = stepFsrs(state, "good", 1000, 0.95);
    expect(a.next.stability).toBe(b.next.stability);
    expect(a.next.difficulty).toBe(b.next.difficulty);
  });

  it("a lapse always takes the short relearn step regardless of retention", () => {
    const s = stepFsrs(state, "again", 1000, 0.95);
    expect(s.intervalDays).toBeCloseTo(10 / 1440, 6);
  });
});
