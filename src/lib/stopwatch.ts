"use client";

import { useCallback, useEffect, useState } from "react";
import { STORAGE_KEYS, hasLocalStorage } from "@/lib/storage-keys";

export interface StopwatchActive {
  startedAt: number;
  accumulatedMs: number;
  running: boolean;
  paused: boolean;
  subjectId?: string;
  topicId?: string;
  taskId?: string;
  title?: string;
  activity?: string;
}

const LS_KEY = STORAGE_KEYS.legacyStopwatchActive;
const EVENT_NAME = "openstudy:stopwatch:change";

export function loadStopwatchActive(): StopwatchActive | null {
  if (!hasLocalStorage()) return null;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed !== "object" || !parsed) return null;
    return {
      startedAt: Number(parsed.startedAt) || Date.now(),
      accumulatedMs: Math.max(0, Number(parsed.accumulatedMs) || 0),
      running: Boolean(parsed.running),
      paused: Boolean(parsed.paused),
      subjectId: parsed.subjectId || "",
      topicId: parsed.topicId || "",
      taskId: parsed.taskId || "",
      title: parsed.title || "",
      activity: parsed.activity || "",
    };
  } catch {
    return null;
  }
}

export function saveStopwatchActive(state: StopwatchActive | null) {
  if (!hasLocalStorage()) return;
  try {
    if (!state || (!state.running && state.accumulatedMs === 0)) {
      localStorage.removeItem(LS_KEY);
    } else {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    }
  } catch {
    // quota exceeded or private mode
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
}

export function calculateStopwatchSeconds(state: StopwatchActive | null, now = Date.now()): number {
  if (!state) return 0;
  if (!state.running) return Math.floor(state.accumulatedMs / 1000);
  if (state.paused) return Math.floor(state.accumulatedMs / 1000);
  const elapsed = Math.max(0, now - state.startedAt);
  return Math.floor((state.accumulatedMs + elapsed) / 1000);
}

export interface UseStopwatchReturn {
  running: boolean;
  paused: boolean;
  seconds: number;
  subjectId: string;
  topicId: string;
  taskId: string;
  title: string;
  activity: string;
  startedAt: number | null;
  start: (meta?: { subjectId?: string; topicId?: string; taskId?: string; title?: string; activity?: string }) => void;
  pause: () => void;
  resume: () => void;
  togglePause: () => void;
  reset: () => void;
  stop: () => number;
  setMeta: (meta: { subjectId?: string; topicId?: string; taskId?: string; title?: string; activity?: string }) => void;
}

export function useStopwatch(): UseStopwatchReturn {
  const [active, setActive] = useState<StopwatchActive | null>(() => loadStopwatchActive());
  // `seconds` is derived, never stored: it is a pure function of `active` and
  // the current time (see calculateStopwatchSeconds). Holding it in state made
  // every write site responsible for keeping it in sync, and the sync effect
  // below had to push it — a second source of truth for one derived number.
  // This is the tick that makes a running stopwatch advance.
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const seconds = calculateStopwatchSeconds(active, nowMs);

  // Sync state changes from storage or custom events
  useEffect(() => {
    const handleUpdate = () => {
      setActive(loadStopwatchActive());
      // Re-anchor the clock so a freshly loaded session reads its true elapsed
      // time immediately rather than up to a second late.
      setNowMs(Date.now());
    };

    window.addEventListener(EVENT_NAME, handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener(EVENT_NAME, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  // Live timer interval. Only an advancing clock is stored here; the displayed
  // value is recomputed from it on render.
  useEffect(() => {
    if (!active?.running || active?.paused) return;

    const timer = setInterval(() => setNowMs(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [active]);

  const start = useCallback(
    (meta?: { subjectId?: string; topicId?: string; taskId?: string; title?: string; activity?: string }) => {
      const now = Date.now();
      const next: StopwatchActive = {
        startedAt: now,
        accumulatedMs: 0,
        running: true,
        paused: false,
        subjectId: meta?.subjectId ?? active?.subjectId ?? "",
        topicId: meta?.topicId ?? active?.topicId ?? "",
        taskId: meta?.taskId ?? active?.taskId ?? "",
        title: meta?.title ?? active?.title ?? "",
        activity: meta?.activity ?? active?.activity ?? "",
      };
      saveStopwatchActive(next);
      setActive(next);
      setNowMs(now);
    },
    [active]
  );

  const pause = useCallback(() => {
    if (!active || !active.running || active.paused) return;
    const now = Date.now();
    const elapsed = Math.max(0, now - active.startedAt);
    const next: StopwatchActive = {
      ...active,
      accumulatedMs: active.accumulatedMs + elapsed,
      paused: true,
      startedAt: now,
    };
    saveStopwatchActive(next);
    setActive(next);
    setNowMs(now);
  }, [active]);

  const resume = useCallback(() => {
    if (!active || !active.running || !active.paused) return;
    const now = Date.now();
    const next: StopwatchActive = {
      ...active,
      paused: false,
      startedAt: now,
    };
    saveStopwatchActive(next);
    setActive(next);
    setNowMs(now);
  }, [active]);

  const togglePause = useCallback(() => {
    if (!active || !active.running) return;
    if (active.paused) resume();
    else pause();
  }, [active, pause, resume]);

  const reset = useCallback(() => {
    saveStopwatchActive(null);
    setActive(null);
  }, []);

  const stop = useCallback(() => {
    const finalSeconds = calculateStopwatchSeconds(active);
    saveStopwatchActive(null);
    setActive(null);
    return finalSeconds;
  }, [active]);

  const setMeta = useCallback(
    (meta: { subjectId?: string; topicId?: string; taskId?: string; title?: string; activity?: string }) => {
      if (!active) return;
      const next: StopwatchActive = {
        ...active,
        ...meta,
      };
      saveStopwatchActive(next);
      setActive(next);
    },
    [active]
  );

  return {
    running: Boolean(active?.running),
    paused: Boolean(active?.paused),
    seconds,
    subjectId: active?.subjectId || "",
    topicId: active?.topicId || "",
    taskId: active?.taskId || "",
    title: active?.title || "",
    activity: active?.activity || "",
    startedAt: active?.startedAt ?? null,
    start,
    pause,
    resume,
    togglePause,
    reset,
    stop,
    setMeta,
  };
}
