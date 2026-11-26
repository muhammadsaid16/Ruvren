import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BUILTIN_PRESETS,
  DEFAULT_POMO_CONFIG,
  deriveState,
  extendPomoPhase,
  getActivePomo,
  loadCustomPreset,
  loadLastConfig,
  saveLastConfig,
  pausePomoSession,
  resumePomoSession,
  setPomoMeta,
  skipPomoPhase,
  startPomoSession,
  stopPomoSession,
  syncPomoEngine,
  tickPomoEngineForTest,
} from "@/lib/pomodoro";

// The engine is wall-clock driven — fake timers make phase math instant.
const FAST: typeof DEFAULT_POMO_CONFIG = {
  workMin: 1,
  breakMin: 1,
  longBreakMin: 2,
  cyclesBeforeLongBreak: 2,
  autoAdvance: true,
};

// A realistic work block. Extending by 5 min only makes sense against a
// block longer than the extension — with FAST's 1-minute work phase, +5m
// overshoots the boundary entirely and correctly rolls into the next phase.
const LONG_WORK: typeof DEFAULT_POMO_CONFIG = {
  workMin: 25,
  breakMin: 5,
  longBreakMin: 15,
  cyclesBeforeLongBreak: 4,
  autoAdvance: true,
};

describe("global pomodoro engine (ghost-session fix)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    // Ensure no session carries between tests.
    vi.setSystemTime(new Date("2026-09-06T12:00:00Z"));
    if (getActivePomo()) stopPomoSession();
  });

  it("persists a running session to localStorage", () => {
    setPomoMeta({ title: "Calc", subjectId: "s1" });
    startPomoSession({ config: FAST });
    const stored = getActivePomo();
    expect(stored).not.toBeNull();
    expect(stored!.phase).toBe("work");
    expect(stored!.title).toBe("Calc");
    expect(stored!.subjectId).toBe("s1");
    expect(typeof stored!.startedAt).toBe("number");
  });

  it("fast-forwards a stale session across the phase boundary (tab was closed)", () => {
    startPomoSession({ config: FAST }); // work starts at T0
    const started = getActivePomo()!;
    // Simulate: no ticks for 90s (all tabs closed), now 70s into the break.
    vi.setSystemTime(new Date(started.startedAt + 90_000));
    const d = deriveState(started, Date.now());
    expect(d.phase).toBe("break");
    expect(d.cycles).toBe(1);
    expect(d.workSeconds).toBe(60);
    expect(d.seconds).toBe(30);
  });

  it("completes full cycles into the long break with autoAdvance", () => {
    startPomoSession({ config: FAST });
    const s = getActivePomo()!;
    // After work(60)+break(60)+work(60)+break(60) the 2nd cycle is done at
    // t=180 → LONG break (2 min) runs 180→300. At t=240: 60s left.
    vi.setSystemTime(new Date(s.startedAt + 240_000));
    const d = deriveState(s, Date.now());
    expect(d.phase).toBe("long");
    expect(d.cycles).toBe(2);
    expect(d.workSeconds).toBe(120);
    expect(d.seconds).toBe(60);
  });

  it("pause + resume preserves the remaining phase time", () => {
    startPomoSession({ config: FAST });
    vi.advanceTimersByTime(30_000); // 30s into the 60s work phase
    pausePomoSession();
    vi.advanceTimersByTime(600_000); // an hour of nothing
    expect(getActivePomo()!.paused).toBe(true);
    resumePomoSession();
    vi.advanceTimersByTime(10_000);
    const d = deriveState(getActivePomo()!, Date.now());
    expect(d.phase).toBe("work");
    expect(d.seconds).toBe(20); // 60 - 30 - 10
  });

  it("skip moves work -> break without counting the cycle", () => {
    startPomoSession({ config: FAST });
    skipPomoPhase();
    const d = deriveState(getActivePomo()!, Date.now());
    expect(d.phase).toBe("break");
    expect(d.cycles).toBe(0);
    skipPomoPhase();
    const d2 = deriveState(getActivePomo()!, Date.now());
    expect(d2.phase).toBe("work");
    expect(d2.cycles).toBe(0);
  });

  it("stop clears the persisted session and returns the true start", () => {
    setPomoMeta({ title: "Bio", subjectId: "s9" });
    startPomoSession({ config: FAST });
    const startedAt = getActivePomo()!.startedAt;
    vi.advanceTimersByTime(45_000);
    const snap = stopPomoSession()!;
    expect(snap.startedAt).toBe(startedAt);
    expect(snap.title).toBe("Bio");
    expect(snap.subjectId).toBe("s9");
    expect(getActivePomo()).toBeNull();
  });

  it("autoAdvance=false parks at a boundary crossed while closed; resume starts next phase", () => {
    const cfg = { ...FAST, autoAdvance: false };
    startPomoSession({ config: cfg });
    const s = getActivePomo()!;
    vi.setSystemTime(new Date(s.startedAt + 61_000)); // just past the boundary
    // deriveState reports the crossed boundary (new phase, 0s left).
    const d = deriveState(s, Date.now());
    expect(d.phase).toBe("break");
    expect(d.seconds).toBe(0);
    // Simulate: every tab closed (hard kill) — the in-memory engine dies but
    // the persisted document survives, still at its last-persisted state.
    const docRaw = localStorage.getItem("openstudy.pomodoro.active")!;
    stopPomoSession();
    localStorage.setItem("openstudy.pomodoro.active", docRaw);
    syncPomoEngine(); // what the first consumer mount does
    const re = getActivePomo()!;
    expect(re.paused).toBe(true); // parked at the boundary, resumable
    expect(re.phase).toBe("break");
    // Resume: the NEXT phase (break) starts at its FULL duration, never
    // negative and never stuck at 00:00.
    resumePomoSession();
    const after = deriveState(getActivePomo()!, Date.now());
    expect(after.phase).toBe("break");
    expect(after.seconds).toBe(60);
  });

  it("offers 25/5, 50/10 and 90/20 presets, each longer than the last", () => {
    expect(BUILTIN_PRESETS.map((p) => p.label)).toEqual(["25/5", "50/10", "90/20"]);
    for (const p of BUILTIN_PRESETS) {
      // Every preset must be renderable by name on the focus page.
      expect(p.nameKey).toMatch(/^focusMode\./);
      // A break is never longer than its work block, and none is zero.
      expect(p.breakMin).toBeGreaterThan(0);
      expect(p.workMin).toBeGreaterThanOrEqual(p.breakMin);
      expect(p.cyclesBeforeLongBreak).toBeGreaterThan(0);
    }
  });

  it("holds at the boundary and resumes a FULL break, not a dead 00:00", async () => {
    // The focus page's phase-complete screen relies on this: autoAdvance is
    // off, so the block parks and waits for "Start Break" / "+5m".
    const cfg = { ...LONG_WORK, autoAdvance: false };
    startPomoSession({ config: cfg });
    // Cross the work boundary and let the driver tick.
    vi.setSystemTime(new Date(Date.now() + 25 * 60_000 + 1500));
    tickPomoEngineForTest();

    const held = getActivePomo()!;
    expect(held.phase).toBe("break");
    expect(held.paused).toBe(true);
    // Primed with the next phase's FULL length. Parking at 0 would hand the
    // user a clock stuck on 00:00 that no amount of waiting would advance.
    expect(held.pausedRemaining).toBe(cfg.breakMin * 60);

    // "Start Break"
    resumePomoSession();
    expect(deriveState(getActivePomo()!, Date.now()).seconds).toBe(cfg.breakMin * 60);
    vi.setSystemTime(new Date(Date.now() + 5000));
    expect(deriveState(getActivePomo()!, Date.now()).seconds).toBe(cfg.breakMin * 60 - 5);
  });

  it("holds at a boundary crossed while every tab was closed", () => {
    // Same park, reached via a cold start instead of a live tick.
    const cfg = { ...LONG_WORK, autoAdvance: false };
    startPomoSession({ config: cfg });
    const doc = localStorage.getItem("openstudy.pomodoro.active")!;
    stopPomoSession();
    localStorage.setItem("openstudy.pomodoro.active", doc);
    vi.setSystemTime(new Date(Date.now() + 25 * 60_000 + 1500));
    syncPomoEngine();

    const re = getActivePomo()!;
    expect(re.phase).toBe("break");
    expect(re.paused).toBe(true);
    expect(re.pausedRemaining).toBe(cfg.breakMin * 60);
  });

  it("migrates a pre-existing autoAdvance:true config to the hold, exactly once", () => {
    const legacy = { ...LONG_WORK, autoAdvance: true };
    localStorage.setItem("openstudy.pomodoro.config", JSON.stringify(legacy));

    // First read flips it, so the break holds instead of running away.
    expect(loadLastConfig()!.autoAdvance).toBe(false);
    expect(JSON.parse(localStorage.getItem("openstudy.pomodoro.config")!).autoAdvance).toBe(false);

    // A later deliberate opt-in survives: the migration must not re-apply.
    saveLastConfig({ ...LONG_WORK, autoAdvance: true });
    expect(loadLastConfig()!.autoAdvance).toBe(true);
  });

  it("migrates a legacy custom preset too, even when the config path runs first", () => {
    localStorage.setItem("openstudy.pomodoro.config", JSON.stringify({ ...LONG_WORK, autoAdvance: true }));
    localStorage.setItem("openstudy.pomodoro.custom_preset", JSON.stringify({ ...LONG_WORK, autoAdvance: true }));

    loadLastConfig();
    // Reading the preset must show the hold even though the marker is spent.
    expect(loadCustomPreset()!.autoAdvance).toBe(false);
  });

  it("leaves an already-held config untouched", () => {
    localStorage.setItem("openstudy.pomodoro.config", JSON.stringify({ ...LONG_WORK, autoAdvance: false }));
    expect(loadLastConfig()!.autoAdvance).toBe(false);
  });

  it("extends the running phase by the requested minutes", () => {
    startPomoSession({ config: LONG_WORK }); // 25-minute work block
    vi.setSystemTime(new Date(Date.now() + 18 * 60_000));
    syncPomoEngine();
    expect(deriveState(getActivePomo()!, Date.now()).seconds).toBe(7 * 60);

    extendPomoPhase(5);
    // 7 minutes left + 5 minutes granted. Lengthens the phase — the 18
    // minutes already served are still credited.
    const d = deriveState(getActivePomo()!, Date.now());
    expect(d.seconds).toBe(12 * 60);
    expect(d.workSeconds).toBe(18 * 60);
  });

  it("clears the bonus when the extended phase ends", () => {
    startPomoSession({ config: LONG_WORK });
    extendPomoPhase(5);
    // Work block is now 30 min; at +31 we are 1 min into a 5-min break,
    // so 4 min remain — the +5m did NOT ride along into the break.
    vi.setSystemTime(new Date(Date.now() + 31 * 60_000));
    const d = deriveState(getActivePomo()!, Date.now());
    expect(d.phase).toBe("break");
    expect(d.seconds).toBe(4 * 60); // not 4 + 5
    expect(d.phaseBonusMs).toBe(0);
  });

  it("does not let '+5m' leak into the saved config or later phases", () => {
    startPomoSession({ config: LONG_WORK });
    extendPomoPhase(5);
    // The preset on disk is untouched — the extension is in-place only.
    expect(loadLastConfig()!.workMin).toBe(LONG_WORK.workMin);
    expect(getActivePomo()!.config.workMin).toBe(LONG_WORK.workMin);
  });

  it("extends the phase while paused, and survives the resume", () => {
    startPomoSession({ config: LONG_WORK });
    vi.setSystemTime(new Date(Date.now() + 20 * 60_000));
    syncPomoEngine();
    pausePomoSession();
    expect(deriveState(getActivePomo()!, Date.now()).seconds).toBe(5 * 60);

    extendPomoPhase(5);
    expect(deriveState(getActivePomo()!, Date.now()).seconds).toBe(10 * 60);

    resumePomoSession();
    vi.setSystemTime(new Date(Date.now() + 60_000));
    syncPomoEngine();
    // Still inside the extended runway, not back to the original 25-min block.
    expect(deriveState(getActivePomo()!, Date.now()).seconds).toBe(9 * 60);
  });

  it("ignores a non-positive extension and one with no session", () => {
    expect(() => extendPomoPhase(0)).not.toThrow();
    expect(getActivePomo()).toBeNull();
    startPomoSession({ config: FAST });
    const before = deriveState(getActivePomo()!, Date.now()).seconds;
    extendPomoPhase(-10);
    expect(deriveState(getActivePomo()!, Date.now()).seconds).toBe(before);
  });
});
