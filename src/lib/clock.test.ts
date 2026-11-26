import { describe, it, expect, vi, afterEach } from "vitest";
import {
  CLOCK_TICK_MS,
  getClockSnapshot,
  getServerClockSnapshot,
  subscribeClock,
} from "./clock";

// The bug this file guards: the clock used to be a bare `() => Date.now()`
// passed to `useSyncExternalStore`. Its snapshot has to be *cached*, so a
// snapshot that moved on every call made React re-render forever and four
// routes (dashboard, /sessions, /goals, /stats) crashed into their error
// boundaries. Every assertion here is about that contract.
describe("shared wall clock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hands out a stable snapshot between ticks (the render-loop guard)", () => {
    vi.useFakeTimers();
    const unsubscribe = subscribeClock(() => {});

    const snapshot = getClockSnapshot();
    expect(typeof snapshot).toBe("number");
    expect(snapshot).toBeGreaterThan(0);

    // Calling it again — which React does after every commit — must not move.
    expect(getClockSnapshot()).toBe(snapshot);
    expect(getClockSnapshot()).toBe(snapshot);

    unsubscribe();
  });

  it("serves 0 on the server so hydration always matches", () => {
    expect(getServerClockSnapshot()).toBe(0);
  });

  it("advances once per tick and notifies subscribers exactly once", () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const unsubscribe = subscribeClock(onChange);
    const before = getClockSnapshot();

    vi.advanceTimersByTime(CLOCK_TICK_MS);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(getClockSnapshot()).toBeGreaterThan(before);

    vi.advanceTimersByTime(CLOCK_TICK_MS);
    expect(onChange).toHaveBeenCalledTimes(2);

    unsubscribe();
  });

  it("keeps ticking while any subscriber remains, and stops with the last", () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = subscribeClock(first);
    const unsubscribeSecond = subscribeClock(second);

    unsubscribeFirst();
    vi.advanceTimersByTime(CLOCK_TICK_MS);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();

    unsubscribeSecond();
    vi.advanceTimersByTime(CLOCK_TICK_MS * 3);
    expect(second).toHaveBeenCalledTimes(1); // no timer left running

    // A new subscriber after the timer stopped still gets a live value.
    const rejoin = vi.fn();
    const unsubscribeRejoin = subscribeClock(rejoin);
    expect(getClockSnapshot()).toBeGreaterThan(0);
    unsubscribeRejoin();
  });
});
