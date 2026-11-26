"use client";
import { STORAGE_KEYS, hasLocalStorage } from "@/lib/storage-keys";

// ─── Global Pomodoro engine — shared by /sessions and the dashboard FocusZone ───
//
// A running session is a WALL-CLOCK document persisted to localStorage
// (openstudy.pomodoro.active), owned by a module-level driver — NOT by any
// React component. This is the ghost-session fix: navigating away, reloading,
// or even closing the tab no longer destroys an in-flight session. Every tab
// that mounts a consumer resumes the same session; a stale tick (tab slept
// or closed) is fast-forwarded analytically from the stored timestamps.
//
// Full technique: work → short break, with an optional LONG break every N
// cycles. Last-used config persists separately so the setup survives restarts.

import { useCallback, useEffect, useState, startTransition } from "react";
import { setDexieSetting, removeDexieSetting } from "@/lib/dexie-storage";
import { useAppStore } from "@/lib/store";
import type { TranslationKey } from "@/lib/i18n";

export type PomoPhase = "work" | "break" | "long";

export interface PomoConfig {
  workMin: number;
  breakMin: number;
  longBreakMin: number; // 0 = long break disabled
  cyclesBeforeLongBreak: number; // 0 = long break disabled
  autoAdvance: boolean; // false → pause at each phase boundary
}

export const DEFAULT_POMO_CONFIG: PomoConfig = {
  workMin: 25,
  breakMin: 5,
  longBreakMin: 15,
  cyclesBeforeLongBreak: 4,
  // Off by default so a finished block PARKS at the boundary and waits for the
  // student to choose ("Start Break" / "+5m Keep Flowing") on the focus
  // page's phase-complete screen. With this on, the break silently starts and
  // the decision screen arrives on top of a clock already running down.
  autoAdvance: false,
};

export const BUILTIN_PRESETS: (PomoConfig & { label: string; nameKey: TranslationKey })[] = [
  { label: "25/5", nameKey: "focusMode.presetClassic", workMin: 25, breakMin: 5, longBreakMin: 15, cyclesBeforeLongBreak: 4, autoAdvance: false },
  { label: "50/10", nameKey: "focusMode.presetDeepWork", workMin: 50, breakMin: 10, longBreakMin: 20, cyclesBeforeLongBreak: 3, autoAdvance: false },
  { label: "90/20", nameKey: "focusMode.presetExamCram", workMin: 90, breakMin: 20, longBreakMin: 30, cyclesBeforeLongBreak: 2, autoAdvance: false },
];

const LS_CONFIG = STORAGE_KEYS.legacyPomodoroConfig;
const LS_ACTIVE = STORAGE_KEYS.legacyPomodoroActive;

export function clampConfig(c: Partial<PomoConfig>): PomoConfig {
  const d = { ...DEFAULT_POMO_CONFIG, ...c };
  return {
    workMin: Math.min(180, Math.max(1, Math.round(d.workMin) || 1)),
    breakMin: Math.min(60, Math.max(1, Math.round(d.breakMin) || 1)),
    longBreakMin: Math.min(90, Math.max(0, Math.round(d.longBreakMin) || 0)),
    cyclesBeforeLongBreak: Math.min(12, Math.max(0, Math.round(d.cyclesBeforeLongBreak) || 0)),
    autoAdvance: !!d.autoAdvance,
  };
}

/** Marks that the one-time autoAdvance flip has already run.
 *  Without it the fallback would re-apply on every load, and a student who
 *  deliberately re-enables auto-advance could never keep it. */
const LS_HOLD_MIGRATED = "openstudy.pomodoro.hold_migrated_v1";

/** One-time migration: configs saved before the phase-hold shipped carry
 *  autoAdvance: true, which would silently keep running their breaks in the
 *  background. Flip both the active config and the saved custom preset.
 *
 *  Both are handled in one pass and the marker is written last, so whichever
 *  loader happens to run first still migrates the other. After that the stored
 *  values are left alone, so a student who deliberately re-enables
 *  auto-advance keeps it. */
function migrateAutoAdvanceToHold(c: PomoConfig): PomoConfig {
  if (!hasLocalStorage()) return c;
  try {
    if (localStorage.getItem(LS_HOLD_MIGRATED)) return c;
    const next = c.autoAdvance ? { ...c, autoAdvance: false } : c;
    if (c.autoAdvance) {
      localStorage.setItem(LS_CONFIG, JSON.stringify(next));
      setDexieSetting(LS_CONFIG, next).catch(() => {});
    }
    try {
      const rawPreset = localStorage.getItem(LS_CUSTOM_PRESET);
      if (rawPreset) {
        const preset = clampConfig(JSON.parse(rawPreset) as Partial<PomoConfig>);
        if (preset.autoAdvance) {
          const held = { ...preset, autoAdvance: false };
          localStorage.setItem(LS_CUSTOM_PRESET, JSON.stringify(held));
          setDexieSetting(LS_CUSTOM_PRESET, held).catch(() => {});
        }
      }
    } catch {
      /* a corrupt custom preset must not block the config migration */
    }
    localStorage.setItem(LS_HOLD_MIGRATED, "1");
    return next;
  } catch {
    return c;
  }
}

export function loadLastConfig(): PomoConfig | null {
  try {
    if (!hasLocalStorage()) return null;
    const raw = localStorage.getItem(LS_CONFIG);
    if (!raw) return null;
    return migrateAutoAdvanceToHold(clampConfig({ ...DEFAULT_POMO_CONFIG, ...(JSON.parse(raw) as Partial<PomoConfig>) }));
  } catch {
    return null;
  }
}

export function saveLastConfig(c: PomoConfig): void {
  try {
    if (hasLocalStorage()) {
      localStorage.setItem(LS_CONFIG, JSON.stringify(c));
    }
    setDexieSetting(LS_CONFIG, c).catch(() => {});
  } catch {
    /* storage unavailable */
  }
}

export const LS_CUSTOM_PRESET = "openstudy.pomodoro.custom_preset";

export function loadCustomPreset(): PomoConfig | null {
  try {
    if (!hasLocalStorage()) return null;
    const raw = localStorage.getItem(LS_CUSTOM_PRESET);
    if (!raw) return null;
    return clampConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCustomPreset(c: PomoConfig): void {
  try {
    if (hasLocalStorage()) {
      localStorage.setItem(LS_CUSTOM_PRESET, JSON.stringify(c));
    }
  } catch {
    /* storage unavailable */
  }
}

export function phaseSeconds(phase: PomoPhase, c: PomoConfig): number {
  const min = phase === "work" ? c.workMin : phase === "break" ? c.breakMin : Math.max(1, c.longBreakMin);
  return min * 60;
}

// ─── Phase chime (honors the chime preference) ────────────────────────────────
export function isChimeEnabled(): boolean {
  try {
    if (!hasLocalStorage()) return true;
    const raw = localStorage.getItem(STORAGE_KEYS.studyPrefs);
    if (!raw) return true;
    const p = JSON.parse(raw) as { chimeEnabled?: boolean };
    return p.chimeEnabled !== false;
  } catch {
    return true;
  }
}

export function beep(): void {
  if (!isChimeEnabled()) return;
  try {
    const Ctx =
      typeof window !== "undefined" &&
      (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    if (!Ctx) return;
    const ctx = new Ctx();
    // Soft two-tone instead of a single harsh 880Hz ping.
    const seq: [number, number][] = [[660, 0], [880, 0.18]];
    for (const [freq, offset] of seq) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g);
      g.connect(ctx.destination);
      o.type = "sine";
      o.frequency.value = freq;
      const t0 = ctx.currentTime + offset;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
      o.start(t0);
      o.stop(t0 + 0.55);
    }
    setTimeout(() => ctx.close().catch(() => {}), 900);
  } catch {
    /* audio unavailable */
  }
}

// ─── Active session document ──────────────────────────────────────────────────
export interface ActivePomo {
  startedAt: number; // epoch ms — true session start (for logging/startedAt)
  phaseStartAt: number; // epoch ms — when the CURRENT phase began
  phase: PomoPhase;
  phaseWorkSeconds: number; // workSeconds at the start of the current phase
  workSeconds: number; // accumulated focus seconds this run
  cycles: number; // completed focus cycles this run
  config: PomoConfig; // frozen at start — mid-run config edits can't reshape phases
  title: string;
  subjectId: string | null;
  paused: boolean;
  pausedRemaining: number; // seconds left in the current phase when paused
  lastTickAt: number;
  /** Extra ms granted to the CURRENT phase by `extendPomoPhase` ("+5m Keep
   *  Flowing"). Added to this phase's length only, then cleared on every
   *  phase transition.
   *
   *  This exists instead of rewinding `phaseStartAt` because the phase
   *  boundary is `phaseStartAt + length`: pushing the start backwards would
   *  move the boundary backwards too, SHORTENING the phase, and would also
   *  reduce the work time credited for it. A separate bonus adds runway
   *  without lying about either. Optional so sessions persisted before this
   *  field existed still load (treated as 0). */
  phaseBonusMs?: number;
}

export interface PomoSnapshot {
  workSeconds: number;
  cycles: number;
  startedAt: number;
  title: string;
  subjectId: string | null;
}

export function getActivePomo(): ActivePomo | null {
  try {
    if (!hasLocalStorage()) return null;
    const raw = localStorage.getItem(LS_ACTIVE);
    if (!raw) return null;
    const s = JSON.parse(raw) as ActivePomo;
    if (typeof s.startedAt !== "number" || typeof s.phaseStartAt !== "number") return null;
    return s;
  } catch {
    return null;
  }
}

function persistActive(s: ActivePomo | null): void {
  try {
    if (hasLocalStorage()) {
      if (s) localStorage.setItem(LS_ACTIVE, JSON.stringify(s));
      else localStorage.removeItem(LS_ACTIVE);
    }
    if (s) setDexieSetting(LS_ACTIVE, s).catch(() => {});
    else removeDexieSetting(LS_ACTIVE).catch(() => {});
  } catch {
    /* storage unavailable */
  }
}

function nextPhaseAfter(phase: PomoPhase, cycles: number, c: PomoConfig): PomoPhase {
  if (phase !== "work") return "work";
  const longDue = c.cyclesBeforeLongBreak > 0 && c.longBreakMin > 0 && cycles % c.cyclesBeforeLongBreak === 0;
  return longDue ? "long" : "break";
}

function getPhaseDurationMs(phase: PomoPhase, config: PomoConfig, bonusMs: number): number {
  return phaseSeconds(phase, config) * 1000 + bonusMs;
}

function calculatePhaseSnapshot(
  phase: PomoPhase,
  phaseStartAt: number,
  boundary: number,
  now: number,
  phaseWorkSeconds: number,
  workSeconds: number,
  cycles: number,
  phaseBonusMs: number
) {
  const elapsed = Math.max(0, now - phaseStartAt);
  const seconds = Math.max(0, Math.ceil((boundary - now) / 1000));
  const work = phase === "work" ? phaseWorkSeconds + Math.floor(elapsed / 1000) : workSeconds;
  return { phase, seconds, workSeconds: work, cycles, phaseStartAt, phaseWorkSeconds, phaseBonusMs };
}

// Derive the display state of a session at a given wall-clock instant.
// Pure — safe to run against historical timestamps (tests, fast-forward).
export function deriveState(s: ActivePomo, now: number): { phase: PomoPhase; seconds: number; workSeconds: number; cycles: number; phaseStartAt: number; phaseWorkSeconds: number; phaseBonusMs: number } {
  let { phase, phaseStartAt, phaseWorkSeconds, workSeconds, cycles } = s;
  // A "+5m" bonus applies to the phase it was granted on, only.
  let phaseBonusMs = s.phaseBonusMs ?? 0;
  if (s.paused) {
    return { phase, seconds: Math.max(0, s.pausedRemaining), workSeconds, cycles, phaseStartAt, phaseWorkSeconds, phaseBonusMs };
  }
  // Advance whole completed phases in one jump each (bounded: one iteration
  // per phase boundary crossed, phases are ≥60s). When autoAdvance is OFF a
  // crossed boundary is reported (seconds 0, new phase) and the caller pauses.
  for (let guard = 0; guard < 500; guard++) {
    const phaseLenMs = getPhaseDurationMs(phase, s.config, phaseBonusMs);
    const boundary = phaseStartAt + phaseLenMs;
    if (now < boundary) {
      return calculatePhaseSnapshot(
        phase,
        phaseStartAt,
        boundary,
        now,
        phaseWorkSeconds,
        workSeconds,
        cycles,
        phaseBonusMs
      );
    }
    // Phase completed at `boundary` — carry the overshoot into the next phase.
    // "autoAdvance OFF → hold at the boundary" branch returns a NEW phase, so
    // the bonus is spent there too.
    if (phase === "work") {
      workSeconds = phaseWorkSeconds + phaseSeconds("work", s.config);
      cycles += 1;
      if (!s.config.autoAdvance) {
        return { phase: nextPhaseAfter(phase, cycles, s.config), seconds: 0, workSeconds, cycles, phaseStartAt: boundary, phaseWorkSeconds: workSeconds, phaseBonusMs: 0 };
      }
    }
    phase = nextPhaseAfter(phase, cycles, s.config);
    phaseWorkSeconds = workSeconds;
    phaseStartAt = boundary;
    // The bonus was for the phase that just ended — it must not carry over.
    phaseBonusMs = 0;
    // If the next phase boundary was already passed too, the loop continues.
  }
  // Degenerate guard (should be unreachable for sane configs).
  return { phase, seconds: 0, workSeconds, cycles, phaseStartAt, phaseWorkSeconds, phaseBonusMs };
}

// Apply the derived state back into the session document (mutating + returns).
function commitDerived(s: ActivePomo, d: ReturnType<typeof deriveState>): ActivePomo {
  s.phase = d.phase;
  s.phaseStartAt = d.phaseStartAt;
  s.phaseWorkSeconds = d.phaseWorkSeconds;
  s.workSeconds = d.workSeconds;
  s.cycles = d.cycles;
  s.phaseBonusMs = d.phaseBonusMs;
  s.lastTickAt = Date.now();
  return s;
}

// ─── Driver (module-level; survives any unmount) ─────────────────────────────
let active: ActivePomo | null = null;
const listeners = new Set<() => void>();
let driver: ReturnType<typeof setInterval> | null = null;
let driverTick = 0;
// Metadata set before a session exists (UI fields are editable while
// idle) — applied on the next start instead of being dropped.
let pendingMeta: { title?: string; subjectId?: string | null } = {};

function emit() {
  listeners.forEach((l) => l());
}

let defaultDocumentTitle = "";

function setDocumentTitle(d: ReturnType<typeof deriveState> | null): void {
  if (typeof document === "undefined") return;
  if (!defaultDocumentTitle && document.title && !document.title.startsWith("(") && !document.title.includes("FOCUS") && !document.title.includes("BREAK")) {
    defaultDocumentTitle = document.title;
  }
  const fallbackTitle = defaultDocumentTitle || "Ruvren — Your Knowledge OS | Spaced Repetition & Study Hub";

  if (!active || active.paused || !d) {
    document.title = fallbackTitle;
    return;
  }
  const m = Math.floor(d.seconds / 60).toString().padStart(2, "0");
  const sec = (d.seconds % 60).toString().padStart(2, "0");

  let isArabic = false;
  try {
    isArabic = useAppStore.getState().lang === "ar";
  } catch {
    /* fallback to English */
  }

  let label = "";
  if (isArabic) {
    label = d.phase === "work" ? "جلسة تركيز" : d.phase === "break" ? "استراحة قصيرة" : "استراحة طويلة";
  } else {
    label = d.phase === "work" ? "Focus Session" : d.phase === "break" ? "Break" : "Long Break";
  }

  document.title = `(${m}:${sec}) ${label} — Ruvren`;
}

function onPhaseBoundary(newPhase: PomoPhase): void {
  try {
    beep();
  } catch { /* ignore */ }
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      const title = newPhase === "work" ? "Focus time" : "Break over — next phase";
      const body =
        newPhase === "work"
          ? `New focus cycle starting (${active?.config.workMin} min).`
          : active?.config
            ? `Time for a ${active.config.breakMin}-min ${newPhase === "long" ? "long " : ""}break.`
            : "Take a short break.";
      new Notification(`Ruvren — ${title}`, { body });
    } catch { /* notifications unavailable */ }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("pomodoro-phase", { detail: { phase: newPhase } }));
  }
}

function tickOnce(): void {
  if (!active) return;
  const now = Date.now();
  // Multi-tab guard: if another tab ticked within the last 800ms it owns the clock.
  if (now - active.lastTickAt < 800) return;
  const before = active.phase;
  const d = deriveState(active, now);
  // A boundary crossed when the derived phase differs from the committed one.
  // (Checking d.seconds === 0 would MISS the exact-boundary tick, where the
  // derived state already reports the NEW phase at full duration.)
  if (!active.paused && d.phase !== before) {
    onPhaseBoundary(d.phase);
    // autoAdvance OFF → hold at the boundary until the user starts the next
    // phase, instead of silently running a 0-second phase.
    if (!active.config.autoAdvance) {
      active.paused = true;
      // Load the NEXT phase's full duration, not 0. Pausing with 0 left
      // hands the user a dead clock: resuming would rewind the phase start
      // by its whole length, leaving a break that reads 00:00 forever.
      // This is what the focus page's "Start Break" resumes into.
      active.pausedRemaining = phaseSeconds(d.phase, active.config);
    }
  }
  commitDerived(active, d);
  persistActive(active);
  setDocumentTitle(d);
  emit();
}

/** Run one driver tick now. Exported for tests: the 1-second driver interval is
 *  armed once per module instance, so a test file that installs fake timers
 *  can't rely on `advanceTimersByTime` to reach a phase boundary. */
export function tickPomoEngineForTest(): void {
  tickOnce();
}

function ensureDriver(): void {
  if (driver !== null) return;
  driver = setInterval(() => {
    tickOnce();
    driverTick += 1;
    // Drop the driver when idle + nobody listening (a new consumer re-arms it).
    if (driverTick % 60 === 0 && !active && listeners.size === 0) stopDriver();
  }, 1000);
}

function stopDriver(): void {
  if (driver !== null) {
    clearInterval(driver);
    driver = null;
  }
}

// ─── Session control ──────────────────────────────────────────────────────────
export function startPomoSession(opts: { config?: PomoConfig; title?: string; subjectId?: string | null }): void {
  const cfg = clampConfig(opts?.config ?? loadLastConfig() ?? DEFAULT_POMO_CONFIG);
  saveLastConfig(cfg);
  const now = Date.now();
  const s: ActivePomo = {
    startedAt: now,
    phaseStartAt: now,
    phase: "work",
    phaseBonusMs: 0,
    phaseWorkSeconds: 0,
    workSeconds: 0,
    cycles: 0,
    config: cfg,
    // Carry metadata across a restart from a UI that already holds it —
    // including meta set while idle (pendingMeta, see setPomoMeta).
    title: opts?.title ?? active?.title ?? pendingMeta.title ?? "",
    subjectId:
      opts?.subjectId !== undefined
        ? opts.subjectId
        : active?.subjectId ?? pendingMeta.subjectId ?? null,
    paused: false,
    pausedRemaining: 0,
    lastTickAt: now,
  };
  active = s;
  pendingMeta = {}; // consumed
  persistActive(s);
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    try {
      void Notification.requestPermission();
    } catch { /* ignore */ }
  }
  setDocumentTitle(deriveState(s, now));
  ensureDriver();
  emit();
}

export function stopPomoSession(): PomoSnapshot | null {
  if (!active) return null;
  const d = deriveState(active, Date.now());
  const snap: PomoSnapshot = { workSeconds: d.workSeconds, cycles: d.cycles, startedAt: active.startedAt, title: active.title, subjectId: active.subjectId };
  active = null;
  persistActive(null);
  setDocumentTitle(null);
  ensureDriver(); // stays armed briefly so a same-tab restart is instant
  emit();
  return snap;
}

export function setPomoMeta(meta: { title?: string; subjectId?: string | null }): void {
  if (active) {
    if (typeof meta.title === "string") active.title = meta.title;
    if (meta.subjectId !== undefined) active.subjectId = meta.subjectId;
    persistActive(active);
    emit();
  } else {
    if (typeof meta.title === "string") pendingMeta.title = meta.title;
    if (meta.subjectId !== undefined) pendingMeta.subjectId = meta.subjectId;
  }
}

export function pausePomoSession(): void {
  if (!active || active.paused) return;
  const d = deriveState(active, Date.now());
  active.paused = true;
  active.pausedRemaining = d.seconds;
  persistActive(active);
  ensureDriver();
  emit();
}

export function resumePomoSession(): void {
  if (!active || !active.paused) return;
  // The bonus (if any) is part of the phase length, so it counts here too.
  const phaseLenMs = phaseSeconds(active.phase, active.config) * 1000 + (active.phaseBonusMs ?? 0);
  // Rewind the phase start so the remaining seconds count down correctly.
  active.phaseStartAt = Date.now() - Math.max(0, phaseLenMs - active.pausedRemaining * 1000);
  active.paused = false;
  active.pausedRemaining = 0;
  persistActive(active);
  ensureDriver();
  emit();
}

/** Add `minutes` to the phase currently in progress, without touching the
 *  saved config. Used by the focus page's "+5m Keep Flowing" action: the
 *  student is mid-thought at a boundary and wants more runway, but this must
 *  NOT permanently change their preset.
 *
 *  Implemented by nudging `phaseStartAt` backwards, because the phase length
 *  is derived from `config` on every tick — so a config bump would leak into
 *  every later phase. Working while paused is supported (the pause holds
 *  `pausedRemaining`, which we grow directly).
 */
export function extendPomoPhase(minutes: number): void {
  if (!active || !(minutes > 0)) return;
  const extraMs = Math.round(minutes * 60 * 1000);
  // Grants runway by lengthening the phase, never by rewinding its start:
  // the boundary is `phaseStartAt + length`, so moving the start backwards
  // would move the boundary backwards too (net shorter, not longer) and
  // would under-credit the focus time already served in this phase.
  active.phaseBonusMs = (active.phaseBonusMs ?? 0) + extraMs;
  // A paused phase counts down from `pausedRemaining` and ignores the
  // bonus, so credit it there as well — otherwise "+5m" while paused
  // would appear to do nothing.
  if (active.paused) active.pausedRemaining += extraMs / 1000;
  persistActive(active);
  emit();
}

export function skipPomoPhase(): void {
  if (!active || active.paused) return;
  const now = Date.now();
  const d = deriveState(active, now);
  if (active.phase === "work") {
    // Skipping a work phase does NOT count a completed cycle → short break.
    active.workSeconds = d.workSeconds;
    active.phaseWorkSeconds = d.workSeconds;
    active.phase = "break";
  } else {
    active.phase = "work";
    active.phaseWorkSeconds = active.workSeconds;
  }
  active.phaseStartAt = now;
  persistActive(active);
  ensureDriver();
  emit();
}

// Adopt a persisted session (called when a consumer mounts, or when a tab
// regains focus). Fast-forwards any time lost while all tabs were closed.
// A live in-memory session always wins (multi-tab: the ticking tab owns it).
export function syncPomoEngine(): void {
  if (active) return;
  const s = getActivePomo();
  if (!s) return;
  active = s;
  const d = deriveState(s, Date.now());
  // A boundary crossed while every tab was closed AND autoAdvance is off:
  // the document is parked at the boundary. Keep it paused so the UI shows a
  // resumable hold, primed with the next phase's full duration (see the same
  // case in tickOnce).
  if (!s.paused && d.seconds === 0 && !s.config.autoAdvance) {
    active.paused = true;
    active.pausedRemaining = phaseSeconds(d.phase, active.config);
  }
  commitDerived(active, d);
  persistActive(active);
  setDocumentTitle(d);
  ensureDriver();
}

// ─── React hook — same handle shape the components already use ───────────────
export interface PomodoroHandle {
  phase: PomoPhase;
  seconds: number;
  running: boolean;
  paused: boolean;
  active: boolean;
  cycles: number;
  workSeconds: number;
  config: PomoConfig;
  title: string;
  subjectId: string | null;
  startedAt: number;
  applyConfig: (partial: Partial<PomoConfig>, resetPhase?: boolean) => void;
  setMeta: (meta: { title?: string; subjectId?: string | null }) => void;
  start: () => void;
  togglePause: () => void;
  skip: () => void;
  extend: (minutes: number) => void;
  stop: () => PomoSnapshot;
}

export function usePomodoro(): PomodoroHandle {
  // Default only. The user's saved config lives in localStorage, which SSR
  // cannot read, so loading it in the useState initializer made the first
  // client render disagree with the server HTML (25:00 default vs 30:00
  // saved) and React discarded the tree with a hydration mismatch. Adopt it
  // after mount instead — same shape useProTier uses.
  const [fallbackConfig, setFallbackConfig] = useState<PomoConfig>(DEFAULT_POMO_CONFIG);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const saved = loadLastConfig();
    if (saved) startTransition(() => setFallbackConfig(saved));
  }, []);

  useEffect(() => {
    syncPomoEngine();
    ensureDriver();
    const bump = () => {
      setNow(Date.now());
    };
    listeners.add(bump);
    // rAF defers first bump past the effect's sync phase (react-hooks).
    const raf = requestAnimationFrame(bump);
    return () => {
      cancelAnimationFrame(raf);
      listeners.delete(bump);
    };
  }, []);

  // Derived view of the current session (recomputed on each emit).
  const s = active;
  const cfg = s?.config ?? fallbackConfig;
  const currentNow = now || s?.lastTickAt || s?.startedAt || 0;
  const d = s && currentNow ? deriveState(s, currentNow) : null;
  const running = !!s && !s.paused;

  const applyConfig = useCallback((partial: Partial<PomoConfig>, resetPhase = false) => {
    const next = clampConfig({ ...(loadLastConfig() ?? DEFAULT_POMO_CONFIG), ...partial });
    setFallbackConfig(next);
    saveLastConfig(next);
    if (active) {
      active.config = next;
      if (resetPhase) {
        active.phaseStartAt = Date.now();
        active.pausedRemaining = 0;
      }
      persistActive(active);
    }
    emit();
  }, []);

  const start = useCallback(() => {
    startPomoSession({
      config: loadLastConfig() ?? fallbackConfig,
      title: active?.title ?? "",
      subjectId: active?.subjectId ?? null,
    });
  }, [fallbackConfig]);

  const setMeta = useCallback((meta: { title?: string; subjectId?: string | null }) => {
    setPomoMeta(meta);
  }, []);

  const togglePause = useCallback(() => {
    if (!active) return;
    if (active.paused) resumePomoSession();
    else pausePomoSession();
  }, []);

  const skip = useCallback(() => {
    skipPomoPhase();
  }, []);

  const extend = useCallback((minutes: number) => {
    extendPomoPhase(minutes);
  }, []);

  const stop = useCallback((): PomoSnapshot => {
    const snap = stopPomoSession() ?? { workSeconds: 0, cycles: 0, startedAt: Date.now(), title: "", subjectId: null };
    setFallbackConfig(loadLastConfig() ?? DEFAULT_POMO_CONFIG);
    return snap;
  }, []);

  return {
    phase: d?.phase ?? "work",
    seconds: d?.seconds ?? phaseSeconds("work", cfg),
    running,
    paused: !!s && s.paused,
    active: !!s && !s.paused,
    cycles: d?.cycles ?? 0,
    workSeconds: d?.workSeconds ?? 0,
    config: cfg,
    title: s?.title ?? "",
    subjectId: s?.subjectId ?? null,
    startedAt: s?.startedAt ?? now,
    applyConfig,
    setMeta,
    start,
    togglePause,
    skip,
    extend,
    stop,
  };
}

