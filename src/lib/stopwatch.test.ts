import { describe, it, expect, beforeEach } from "vitest";
import { calculateStopwatchSeconds, loadStopwatchActive, saveStopwatchActive, type StopwatchActive } from "./stopwatch";

describe("Stopwatch Engine", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("calculates seconds accurately from wall-clock timestamps", () => {
    const baseTime = 1000000;
    const state: StopwatchActive = {
      startedAt: baseTime,
      accumulatedMs: 5000,
      running: true,
      paused: false,
    };

    // 10 seconds later
    const seconds = calculateStopwatchSeconds(state, baseTime + 10000);
    expect(seconds).toBe(15);
  });

  it("freezes elapsed time when paused", () => {
    const baseTime = 1000000;
    const state: StopwatchActive = {
      startedAt: baseTime,
      accumulatedMs: 12000,
      running: true,
      paused: true,
    };

    // 20 seconds later, elapsed time should still reflect accumulatedMs only
    const seconds = calculateStopwatchSeconds(state, baseTime + 20000);
    expect(seconds).toBe(12);
  });

  it("returns 0 when state is null", () => {
    expect(calculateStopwatchSeconds(null)).toBe(0);
  });

  it("persists and loads state cleanly from localStorage", () => {
    const state: StopwatchActive = {
      startedAt: Date.now(),
      accumulatedMs: 4000,
      running: true,
      paused: false,
      title: "Physics Review",
      subjectId: "sub-123",
    };

    saveStopwatchActive(state);
    const loaded = loadStopwatchActive();
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe("Physics Review");
    expect(loaded?.subjectId).toBe("sub-123");
    expect(loaded?.running).toBe(true);

    saveStopwatchActive(null);
    expect(loadStopwatchActive()).toBeNull();
  });
});
