"use client";

import { useT } from "@/lib/i18n";

// ─── Focus Zone — the signature widget ─────────────────────────────
// Circular SVG Pomodoro with a breathing conic halo while running,
// phase chips (focus / break / long break), built-in + saved custom
// presets, and a task banner. Shares the usePomodoro engine with the
// /sessions page; logs via createStudySession.
import { useEffect, useRef, useState, startTransition } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Play, Pause, Square, SkipForward, Coffee, Brain, Headphones, Volume2, VolumeX, CloudRain, Radio, Waves, Flame, Wind, Maximize2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { createStudySession, getSubjects, getTopics, getPomoPresets, getDueCount, getTasks } from "@/app/actions";
import { showToast } from "@/components/toast";
import { usePomodoro, phaseSeconds, BUILTIN_PRESETS } from "@/lib/pomodoro";
import { soundscape, type SoundscapeName } from "@/lib/soundscape";
import { RemindMeControl } from "./remind-me-control";
import { showUndo } from "./undo-toast";
import type { PomoPresetRec } from "@/lib/db";
import type { TranslationKey } from "@/lib/i18n";

const COZY_SOUNDS: { id: SoundscapeName; icon: LucideIcon; key: TranslationKey }[] = [
  { id: "Rain", icon: CloudRain, key: "soundscape.Rain" },
  { id: "Café", icon: Coffee, key: "soundscape.Café" },
  { id: "White", icon: Radio, key: "soundscape.White" },
  { id: "Waves", icon: Waves, key: "soundscape.Waves" },
  { id: "Fire", icon: Flame, key: "soundscape.Fire" },
  { id: "Wind", icon: Wind, key: "soundscape.Wind" },
  { id: "Silence", icon: VolumeX, key: "soundscape.Silence" },
];

const PHASE_META = {
  work: {
    labelKey: "ui.focus",
    chip: "bg-primary-container/15 text-primary",
    from: "var(--color-accent)",
    to: "var(--color-flow)",
  },
  break: {
    labelKey: "ui.break",
    chip: "bg-flow/10 text-flow",
    from: "var(--color-flow)",
    to: "var(--color-grow)",
  },
  long: {
    labelKey: "ui.long_break",
    chip: "bg-secondary/10 text-secondary",
    from: "var(--color-grow)",
    to: "var(--color-accent)",
  },
} as const;

export function FocusZone() {
  const t = useT();
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [topics, setTopics] = useState<{ id: string; name: string }[]>([]);
  const [presets, setPresets] = useState<PomoPresetRec[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [subjectId, setSubjectId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [task, setTask] = useState("");
  // Open tasks, for the banner's suggestions — a session named after one of
  // these is that task's session (see stop()).
  const [openTasks, setOpenTasks] = useState<{ id: string; title: string }[]>([]);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [soundscapeName, setSoundscapeName] = useState<SoundscapeName>("Silence");
  const [soundVolume, setSoundVolume] = useState(80);

  const pomo = usePomodoro();
  const { workMin, breakMin, longBreakMin, cyclesBeforeLongBreak } = pomo.config;

  useEffect(() => {
    let cancelled = false;
    Promise.all([getSubjects(), getPomoPresets(), getDueCount(), getTasks()])
      .then(([s, p, d, tasks]) => {
        if (cancelled) return;
        setSubjects(s.map((x) => ({ id: x.id, name: x.name })));
        setPresets(p);
        setDueCount(d);
        setOpenTasks(tasks.filter((x) => x.status !== "done").map((x) => ({ id: x.id, title: x.title })));
      })
      .catch(() => { /* widget stays usable with empty lists on storage failure */ });
    // Stop ambient audio if this widget unmounts (route change)
    return () => { cancelled = true; soundscape.stop(); };
  }, []);

  // Adopt a session started on another route: mirror its task/subject into
  // the banner so it reads as one continuous session, not a reset widget.
  const adoptedRef = useRef(false);
  useEffect(() => {
    if (adoptedRef.current) return;
    adoptedRef.current = true;
    if (pomo.running || pomo.paused) {
      startTransition(() => {
        setTask((t) => t || pomo.title);
        setSubjectId((s) => s || (pomo.subjectId ?? ""));
      });
    }
  }, [pomo.running, pomo.paused, pomo.title, pomo.subjectId]);

  // Dynamically load topics when a subject is selected
  useEffect(() => {
    if (!subjectId) {
      startTransition(() => {
        setTopics([]);
        setTopicId("");
      });
      return;
    }
    let cancelled = false;
    getTopics(subjectId)
      .then((ts) => {
        if (cancelled) return;
        setTopics(ts.map((x) => ({ id: x.id, name: x.name })));
        setTopicId("");
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [subjectId]);

  const pickSoundscape = (name: SoundscapeName) => {
    setSoundscapeName(name);
    soundscape.play(name); // "Silence" stops the engine
  };

  const total = phaseSeconds(pomo.phase, pomo.config);
  const progress = total > 0 ? ((total - pomo.seconds) / total) * 100 : 0;

  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  };

  const start = () => {
    // Push the current task/subject into the GLOBAL session so logging works
    // no matter which route the session ends on.
    pomo.setMeta({ title: task.trim(), subjectId: subjectId || null });
    pomo.start();
  };

  const stop = () => {
    const snap = pomo.stop();
    if (snap.workSeconds >= 3) {
      const duration = Math.max(1, Math.round(snap.workSeconds / 60));
      const title =
        snap.title.trim() || `Focus — ${snap.cycles} cycle${snap.cycles === 1 ? "" : "s"}`;
      // A session named exactly after an open task IS that task's session, so
      // the task advances/closes on save (createStudySession owns that rule).
      const linked = openTasks.find((x) => x.title === title) ?? null;
      // Build a human-readable label for the post-session toast.
      const subjectName = subjects.find((s) => s.id === (snap.subjectId ?? subjectId))?.name;
      const topicName = topics.find((tp) => tp.id === topicId)?.name;
      const loggedTo = subjectName
        ? topicName ? `${subjectName} › ${topicName}` : subjectName
        : null;
      createStudySession({
        subjectId: snap.subjectId || subjectId || undefined,
        topicId: topicId || undefined,
        title,
        durationMin: duration,
        completed: true,
        // Stamp the true start so day-bucketing in weekly analytics/streaks
        // attributes a midnight-crossing session to the day it began.
        startedAt: new Date(snap.startedAt),
        taskId: linked?.id ?? null,
      }).then(() => {
        showToast(
          loggedTo
            ? `✓ ${duration}m logged to ${loggedTo}`
            : `✓ ${duration}m session saved`,
          "success"
        );
      }).catch(() => {
        // Silent loss of a completed focus session is the worst failure mode
        // (user blame-shifts to the app's reliability). Say it, once, with
        // a path to recovery — the data may still be retryable manually.
        showUndo({
          message: "Session completed — couldn't save",
          undo: () => {
            createStudySession({
              subjectId: snap.subjectId || subjectId || undefined,
              topicId: topicId || undefined,
              title,
              durationMin: duration,
              completed: true,
              startedAt: new Date(snap.startedAt),
              taskId: linked?.id ?? null,
            }).catch(() => {});
          },
          duration: 8000,
        });
      });
    } else {
      // Previously this was a silent no-op — now the user is told.
      showUndo({
        message: "Session too short — not logged",
        undo: () => {},
        duration: 2500,
      });
    }
  };

  const applyBuiltin = (cfg: (typeof BUILTIN_PRESETS)[number]) => {
    pomo.applyConfig(cfg, true);
    setActivePresetId(null);
  };

  const applySaved = (p: PomoPresetRec) => {
    pomo.applyConfig(p, true);
    setActivePresetId(p.id);
  };

  const meta = PHASE_META[pomo.phase];
  const size = 260;
  const stroke = 12;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] p-7 sm:p-8 shadow-lg">
      {/* Header row — timer name + compact soundscape (secondary control,
          audit §2: one primary action, everything else recedes) */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("dash.focusZone")}</p>
          <h2 className="text-xl font-bold tracking-tight text-white">{t("focus.pomodoro")}</h2>
        </div>
        <div className="flex items-center gap-2">
          {soundscapeName !== "Silence" ? (
            <span className="flex items-center gap-1.5 rounded-full border border-[#6366f1]/40 bg-[#6366f1]/20 px-3 py-1 text-xs font-bold text-[#818cf8] animate-pulse">
              <Headphones size={13} aria-hidden />
              <span>{t(`soundscape.${soundscapeName}`)}</span>
            </span>
          ) : (
            <button
              onClick={() => pickSoundscape("Rain")}
              className="flex items-center gap-1.5 rounded-full border border-[#1e293b] bg-[#0b0f17] px-3 py-1 text-xs font-semibold text-muted-fg transition-colors hover:text-white hover:border-[#6366f1]"
              title={t("focus.ambientSounds")}
              aria-label={t("focus.ambientSounds")}
            >
              <Headphones size={13} aria-hidden />
              <span>{t("focus.ambientSounds")}</span>
            </button>
          )}

          <Link
            href="/focus"
            aria-label={t("focusMode.button")}
            className="flex items-center gap-1.5 rounded-full border border-[#6366f1]/40 bg-[#6366f1]/15 px-3 py-1 text-xs font-bold text-[#818cf8] transition-all hover:bg-[#6366f1]/25 hover:scale-105 active:scale-95"
          >
            <Maximize2 size={12} className="text-[#818cf8]" />
            <span>{t("focusMode.button")}</span>
          </Link>
        </div>
      </div>

      {/* Timer ring */}
      <div className="relative mx-auto mb-6 w-fit">
        {pomo.active && <div className="focus-halo" aria-hidden />}
        <svg width={size} height={size} className="-rotate-90" role="img"
          aria-label={`Pomodoro ${t(meta.labelKey)} phase, ${fmt(pomo.seconds)} remaining`}>
          <defs>
            <linearGradient id="focus-ring" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1e293b" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="url(#focus-ring)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ - (circ * progress) / 100}
            style={{ transition: "stroke-dashoffset 0.9s linear" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="mb-1 flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/15 px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest text-[#818cf8]"
          >
            {pomo.phase === "work" ? <Brain size={11} aria-hidden /> : <Coffee size={11} aria-hidden />}
            {t(meta.labelKey)}
          </span>
          <span className="font-mono text-5xl font-bold tabular-nums tracking-tight text-white">
            {fmt(pomo.seconds)}
          </span>
          <span className="mt-1 font-mono text-[10px] font-bold uppercase tracking-widest text-muted-fg">
            {pomo.cycles} cycle{pomo.cycles === 1 ? "" : "s"} done
            {cyclesBeforeLongBreak > 0 && longBreakMin > 0 && pomo.phase === "work"
              ? ` · long in ${cyclesBeforeLongBreak - (pomo.cycles % cyclesBeforeLongBreak)}`
              : ""}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="mb-6 flex items-center justify-center gap-3">
        {!pomo.running ? (
          <button
            onClick={start}
            aria-label={t("ui.start_focus_session")}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-[#6366f1] text-white shadow-lg shadow-[#6366f1]/30 hover:bg-[#4f46e5] transition-transform hover:scale-105 active:scale-95"
          >
            <Play size={22} className="ml-0.5" />
          </button>
        ) : (
          <>
            <button
              onClick={pomo.togglePause}
              aria-label={pomo.paused ? t("dash.resume") : "Pause"}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-[#1e293b] bg-[#0b0f17] text-white transition-transform hover:scale-105 active:scale-95"
            >
              {pomo.paused ? <Play size={18} /> : <Pause size={18} />}
            </button>
            <button
              onClick={pomo.skip}
              aria-label={t("ui.skip_phase")}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-[#1e293b] bg-[#0b0f17] text-muted-fg transition-transform hover:scale-105 hover:text-white active:scale-95"
            >
              <SkipForward size={18} />
            </button>
            <button
              onClick={stop}
              aria-label={t("ui.stop_and_log_session")}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-red-500/40 bg-red-500/10 text-red-400 transition-transform hover:bg-red-500 hover:text-white active:scale-95"
            >
              <Square size={16} />
            </button>
          </>
        )}
      </div>

      {/* Cozy Ambient Soundscapes Bar */}
      <div className="mb-6 rounded-2xl border border-[#1e293b] bg-[#0b0f17] p-3.5 shadow-inner">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Headphones size={13} className={soundscapeName !== "Silence" ? "text-[#818cf8] animate-pulse" : "text-muted-fg"} />
            {t("focus.ambientSounds")}
          </span>
          {soundscapeName !== "Silence" && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-muted-fg font-mono">{soundVolume}%</span>
              <Volume2 size={13} className="text-muted-fg" />
              <input
                type="range"
                min="0"
                max="100"
                value={soundVolume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSoundVolume(val);
                  soundscape.setVolume(val / 100);
                }}
                className="h-1.5 w-16 cursor-pointer appearance-none rounded-lg bg-[#111827] accent-[#6366f1]"
                aria-label={t("focus.soundVolume")}
              />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {COZY_SOUNDS.map((s) => {
            const isPlaying = soundscapeName === s.id;
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                onClick={() => pickSoundscape(isPlaying && s.id !== "Silence" ? "Silence" : s.id)}
                className={cn(
                  "flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-medium transition-all active:scale-95",
                  isPlaying
                    ? "border border-[#6366f1] bg-[#6366f1] text-white font-bold shadow-xs"
                    : "border border-[#1e293b] bg-[#111827] text-muted-fg hover:border-[#6366f1]/50 hover:text-white"
                )}
                title={`${t(s.key)} — ${isPlaying ? "Playing" : "Click to play"}`}
              >
                <Icon size={12} className={isPlaying ? "text-white" : "text-muted-fg"} />
                <span>{t(s.key)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Secondary row: presets + remind-me share one line */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {BUILTIN_PRESETS.map((p) => {
          const isActive =
            workMin === p.workMin &&
            breakMin === p.breakMin &&
            longBreakMin === p.longBreakMin &&
            cyclesBeforeLongBreak === p.cyclesBeforeLongBreak;
          return (
            <button
              key={p.label}
              onClick={() => applyBuiltin(p)}
              disabled={pomo.running}
              aria-pressed={isActive}
              title={`${p.workMin} min focus / ${p.breakMin} min break — long break ${p.longBreakMin}m every ${p.cyclesBeforeLongBreak} cycles`}
              className={cn(
                "rounded-xl border px-3.5 py-1.5 font-mono text-xs font-bold tracking-wide transition-colors disabled:opacity-40",
                isActive
                  ? "border-[#6366f1] bg-[#6366f1]/20 text-[#818cf8]"
                  : "border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:text-white hover:border-[#6366f1]/50"
              )}
            >
              {p.label}
            </button>
          );
        })}
        {presets.map((p) => (
          <button
            key={p.id}
            onClick={() => applySaved(p)}
            disabled={pomo.running}
            aria-pressed={activePresetId === p.id}
            title={`${p.workMin}m focus / ${p.breakMin}m break${
              p.longBreakMin > 0 && p.cyclesBeforeLongBreak > 0
                ? ` / ${p.longBreakMin}m long every ${p.cyclesBeforeLongBreak}`
                : ""
            }`}
            className={cn(
              "rounded-xl border px-3.5 py-1.5 font-mono text-xs font-bold tracking-wide transition-colors disabled:opacity-40",
              activePresetId === p.id
                ? "border-[#6366f1] bg-[#6366f1]/20 text-[#818cf8]"
                : "border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:text-white hover:border-[#6366f1]/50"
            )}
          >
            {p.name}
          </button>
        ))}
        <span className="mx-1 hidden h-4 w-px bg-[#1e293b] sm:block" aria-hidden />
        <RemindMeControl dueCount={dueCount} />
      </div>

      {/* Current task banner + subject */}
      <motion.div
        layout
        className="mt-6 flex items-center gap-3 rounded-2xl border border-[#1e293b] bg-[#0b0f17] px-4 py-3 shadow-inner"
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-[#10b981] animate-pulse-dot" aria-hidden />
        <input
          value={task}
          onChange={(e) => setTask(e.target.value)}
          placeholder={t("focus.workingOn")}
          disabled={pomo.running}
          list="focus-open-tasks"
          className="w-full rounded-lg bg-transparent text-sm font-medium text-white placeholder:text-muted-fg/60 outline-none disabled:opacity-60"
        />
        <datalist id="focus-open-tasks">
          {openTasks.map((x) => (
            <option key={x.id} value={x.title} />
          ))}
        </datalist>
        {/* Suggest real open tasks — picking one by name links the session. */}
        <datalist id="focus-open-tasks">
          {openTasks.map((x) => (
            <option key={x.id} value={x.title} />
          ))}
        </datalist>
        {subjects.length > 0 && (
          <select
            aria-label={t("dash.subject")}
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            disabled={pomo.running}
            className="shrink-0 cursor-pointer rounded-full bg-transparent text-xs text-muted-fg outline-none disabled:opacity-60"
          >
            <option value="">{t("common.general")}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        {topics.length > 0 && (
          <>
            <span className="h-3 w-px shrink-0 bg-border" aria-hidden />
            <select
              aria-label="Topic"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              disabled={pomo.running}
              className="shrink-0 cursor-pointer rounded-full bg-transparent text-xs text-muted-fg outline-none disabled:opacity-60"
            >
              <option value="">{t("focus.allTopics")}</option>
              {topics.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {tp.name}
                </option>
              ))}
            </select>
          </>
        )}
      </motion.div>
    </div>
  );
}
