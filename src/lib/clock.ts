"use client";

// ─── Shared wall clock for client components ─────────────────────
// Pages need "now" during render, but React 19's purity rules ban `Date.now()`
// in render (and SSR would bake the *server's* clock into the HTML), so the
// value comes from `useSyncExternalStore`.
//
// The first version of that shim handed `() => Date.now()` to React as the
// snapshot. `useSyncExternalStore` requires the snapshot to be **cached** — it
// re-reads it after every commit and re-renders whenever it differs — so a
// snapshot that advanced by a millisecond on each call re-rendered forever:
// "Maximum update depth exceeded" took out the dashboard, /sessions, /goals and
// /stats (each route fell into its error boundary). The snapshot below is a
// module-level number that only moves when the tick fires, which is what the
// hook's contract requires.

import { useSyncExternalStore } from "react";

/**
 * How often subscribers hear that the clock moved. Deliberately coarse: the
 * value drives day boundaries and "2 hours ago" labels, never a countdown — the
 * sessions stopwatch keeps its own 1s interval.
 */
export const CLOCK_TICK_MS = 60_000;

/** Snapshot value: 0 until a client subscribes. 0 is also the SSR value, so
 *  hydration always matches and components can render a "not ready" branch for
 *  it instead of a wrong 1970 date. */
let currentMs = 0;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

/** Stable snapshot — must return the *same* value until the clock actually
 *  ticks, or React loops. */
export function getClockSnapshot(): number {
  return currentMs;
}

/** Server snapshot: 0, which is what the pre-hydration HTML contains. */
export function getServerClockSnapshot(): number {
  return 0;
}

/** Start (once) the shared tick and register a listener. */
export function subscribeClock(onStoreChange: () => void): () => void {
  if (timer === null) {
    // First client subscriber: publish a real time. React sees the snapshot
    // change once after subscribing — a single, expected follow-up render.
    currentMs = Date.now();
    timer = setInterval(() => {
      currentMs = Date.now();
      listeners.forEach((listener) => listener());
    }, CLOCK_TICK_MS);
  }
  listeners.add(onStoreChange);

  return () => {
    listeners.delete(onStoreChange);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Wall clock in epoch ms — 0 on the server, live on the client. */
export function useNowMs(): number {
  return useSyncExternalStore(subscribeClock, getClockSnapshot, getServerClockSnapshot);
}
