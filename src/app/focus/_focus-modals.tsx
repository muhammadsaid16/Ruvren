// @ts-nocheck
"use client";



import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from "react";

import { useRouter } from "next/navigation";

import { motion, AnimatePresence } from "framer-motion";

import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  CloudRain,
  Coffee,
  Radio,
  Waves,
  Flame,
  Wind,
  Check,
  Palette,
  Target,
  Keyboard,
  X,
  Search,
  Music2,
  Loader2,
  Square,
  SlidersHorizontal,
  Download,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

import { useT } from "@/lib/i18n";

import { useAppStore } from "@/lib/store";

import { usePomodoro, BUILTIN_PRESETS, phaseSeconds, loadCustomPreset, saveCustomPreset, type PomoConfig } from "@/lib/pomodoro";

import { useStopwatch } from "@/lib/stopwatch";

import { soundscape, type SoundscapeName } from "@/lib/soundscape";

import { getRandomBreakTip } from "@/lib/micro-breaks";

import { getSubjects, getTasks, createStudySession } from "@/app/actions";

import { showToast } from "@/components/toast";

import { SoundMixerPanel } from "@/components/sound-mixer-panel";

import { useSpotify } from "@/lib/spotify-store";

import { mediaCommand } from "@/components/spotify-embed";

import {
  LIVE_WALLPAPERS,
  type LiveWallpaperMeta,
  isWallpaperCached,
  getCachedWallpaperUrl,
  downloadWallpaper,
  releaseCachedWallpaperUrls,
} from "@/lib/live-wallpaper-cache";

import {
  AuroraCanvas,
  LiveVideoBackground,
  RainWindowCanvas,
  type FocusScene,
} from "@/components/focus-backgrounds";

import { ModalPortal } from "@/components/modal-portal";

import { IntentionGate } from "@/components/intention-gate";

import type { TranslationKey } from "@/lib/i18n";

type FocusViewProps = { ctx: Record<string, any> };

export function FocusModals({ ctx }: FocusViewProps) {
  const { activeSound, activeSubject, cachedBlobUrls, cachedWallpapers, customConfig, downloadProgress, formattedTime, goalText, handleDownloadWallpaper, handleExit, handlePomodoroStop, handleSelectSound, handleSelectYtTrack, handleStopYt, handleStopwatchStop, handleVolumeChange, handleYtInputChange, handleYtVolume, isAr, isFullscreen, isIdle, isTimerRunning, keepFlowing, mode, phaseDone, pomo, reallyStart, requestStart, scene, selectedSubjectId, selectedTaskId, setActiveSound, setCustomConfig, setGoalText, setMode, setScene, setSelectedSubjectId, setSelectedTaskId, setShowCustomTimerModal, setShowGoalModal, setShowIntention, setShowSceneMenu, setShowShortcutsModal, setShowSoundMenu, setSoundTab, setTempCustomConfig, setYtQuery, setYtResults, setYtSearched, showCustomTimerModal, showGoalModal, showIntention, showSceneMenu, showShortcutsModal, showSoundMenu, soundTab, spotify, startBreakNow, stopwatch, subjects, t, tasks, tempCustomConfig, tipEmoji, tipText, toggleFullscreen, toggleYtPlay, visibleTasks, volume, ytLoading, ytQuery, ytResults, ytSearched } = ctx;
  return (
    <>
      <ModalPortal>
        <AnimatePresence>
          {phaseDone && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="fixed inset-0 z-[130] flex items-center justify-center bg-black/85 p-6 backdrop-blur-md"
            >
              <motion.div
                initial={{ opacity: 0, y: 30, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, scale: 0.98 }}
                transition={{ type: "spring", damping: 24, stiffness: 220, delay: 0.1 }}
                className="w-full max-w-lg text-center"
              >
                <motion.div
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", damping: 14, stiffness: 260, delay: 0.2 }}
                  className="text-6xl"
                  aria-hidden="true"
                >
                  {tipEmoji}
                </motion.div>

                <h2 className="mt-6 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {t("focusMode.blockComplete")}
                </h2>
                <p className="mt-2 text-sm text-white/60">{t("focusMode.blockCompleteAr")}</p>

                <p className="mt-6 text-base font-medium text-emerald-300">{tipText}</p>
                <p className="mt-1 text-xs text-white/40">{t("focusMode.breakTime", { min: phaseDone.breakMin })}</p>

                <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:justify-center">
                  <button
                    onClick={keepFlowing}
                    className="rounded-2xl border border-white/20 px-6 py-3 text-sm font-medium text-white/80 transition-all hover:bg-white/10 hover:text-white active:scale-95"
                  >
                    {t("focusMode.keepFlowing")}
                  </button>
                  <button
                    onClick={startBreakNow}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-7 py-3 text-sm font-bold text-black shadow-lg transition-all hover:bg-emerald-400 active:scale-95"
                  >
                    <Check size={16} />
                    {t("focusMode.startBreak")}
                  </button>
                </div>

                <p className="mt-5 font-mono text-[11px] text-white/25">
                  Esc — {t("focusMode.keepFlowing")}
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* ── Set Goal / Topic Modal ── */}
      <ModalPortal>
        <AnimatePresence>
          {showGoalModal && (
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md on-media"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowGoalModal(false);
              }}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="relative w-full max-w-md rounded-3xl border border-border-strong ring-1 ring-white/10 bg-surface-raised p-6 shadow-[0_25px_60px_rgba(0,0,0,0.85)] text-fg backdrop-blur-2xl"
              >
                <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
                  <h3 className="text-base font-bold text-fg">{t("focusMode.workingOn")}</h3>
                  <button onClick={() => setShowGoalModal(false)} className="text-muted-fg hover:text-fg transition-colors">
                    <X size={18} />
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-xs text-muted-fg font-medium block mb-1.5">{t("focus.whatWorkingOn")}</label>
                    <input
                      type="text"
                      value={goalText}
                      onChange={(e) => setGoalText(e.target.value)}
                      placeholder={t("focus.goalPlaceholder")}
                      className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-fg placeholder:text-muted-fg/70 focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-muted-fg font-medium block mb-1.5">{t("focusMode.selectSubject")}</label>
                    <select
                      value={selectedSubjectId}
                      onChange={(e) => setSelectedSubjectId(e.target.value)}
                      className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-fg focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400 focus:outline-none transition-all"
                    >
                      <option value="" className="bg-surface text-fg">
                        — {t("dash.all")} —
                      </option>
                      {subjects.map((sub) => (
                        <option key={sub.id} value={sub.id} className="bg-surface text-fg">
                          {sub.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {tasks.length > 0 && (
                    <div>
                      <label className="text-xs text-muted-fg font-medium block mb-1.5">Task</label>
                      <select
                        value={selectedTaskId}
                        onChange={(e) => {
                          setSelectedTaskId(e.target.value);
                          const tItem = tasks.find((x) => x.id === e.target.value);
                          if (tItem && !goalText) setGoalText(tItem.title);
                        }}
                        className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-fg focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400 focus:outline-none transition-all"
                      >
                        <option value="" className="bg-surface text-fg">
                          — None —
                        </option>
                        {tasks.map((task) => (
                          <option key={task.id} value={task.id} className="bg-surface text-fg">
                            {task.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      onClick={() => setShowGoalModal(false)}
                      className="rounded-xl px-5 py-2 text-xs font-semibold bg-emerald-500 text-black hover:bg-emerald-400 shadow-md hover:scale-105 active:scale-95 transition-all"
                    >
                      {t("nav.doneCustomizing")}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* ── Keyboard Shortcuts Modal ── */}
      <ModalPortal>
        <AnimatePresence>
          {showShortcutsModal && (
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md on-media"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowShortcutsModal(false);
              }}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="relative w-full max-w-sm rounded-3xl border border-border-strong ring-1 ring-white/10 bg-surface-raised p-6 shadow-[0_25px_60px_rgba(0,0,0,0.85)] text-fg backdrop-blur-2xl"
              >
                <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
                  <div className="flex items-center gap-2">
                    <Keyboard size={18} className="text-muted-fg" />
                    <h3 className="text-sm font-bold tracking-wide text-fg">
                      {isAr ? "اختصارات لوحة المفاتيح" : "Keyboard Shortcuts"}
                    </h3>
                  </div>
                  <button
                    onClick={() => setShowShortcutsModal(false)}
                    className="rounded-full p-1 text-muted-fg hover:bg-surface hover:text-fg transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between py-1.5 border-b border-border/80">
                    <span className="text-fg/90">{isAr ? "بدء / إيقاف مؤقت" : "Play / Pause"}</span>
                    <kbd className="rounded border border-border-strong bg-surface px-2 py-0.5 font-mono text-[11px] text-fg font-semibold">
                      Space
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/80">
                    <span className="text-fg/90">{isAr ? "ملء الشاشة" : "Toggle Fullscreen"}</span>
                    <kbd className="rounded border border-border-strong bg-surface px-2 py-0.5 font-mono text-[11px] text-fg font-semibold">
                      F
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/80">
                    <span className="text-fg/90">{isAr ? "تخطي المرحلة" : "Skip Phase"}</span>
                    <kbd className="rounded border border-border-strong bg-surface px-2 py-0.5 font-mono text-[11px] text-fg font-semibold">
                      S
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-border/80">
                    <span className="text-fg/90">{isAr ? "كتم / تشغيل الصوت" : "Mute / Ambient Sound"}</span>
                    <kbd className="rounded border border-border-strong bg-surface px-2 py-0.5 font-mono text-[11px] text-fg font-semibold">
                      M
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <span className="text-fg/90">{isAr ? "الخروج من وضع التركيز" : "Exit Focus Mode"}</span>
                    <kbd className="rounded border border-border-strong bg-surface px-2 py-0.5 font-mono text-[11px] text-fg font-semibold">
                      Esc
                    </kbd>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* ── Custom Timer Modal ── */}
      <ModalPortal>
        <AnimatePresence>
          {showCustomTimerModal && (
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md on-media"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowCustomTimerModal(false);
              }}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="relative w-full max-w-md rounded-3xl border border-border-strong ring-1 ring-white/10 bg-surface-raised p-6 shadow-[0_25px_60px_rgba(0,0,0,0.85)] text-fg backdrop-blur-2xl max-h-[90vh] overflow-y-auto"
              >
                <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal size={18} className="text-emerald-400" />
                    <h3 className="text-sm font-bold tracking-wide text-fg">
                      {t("focusMode.customTimer")}
                    </h3>
                  </div>
                  <button
                    onClick={() => setShowCustomTimerModal(false)}
                    className="rounded-full p-1 text-muted-fg hover:bg-surface hover:text-fg transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="space-y-4">
                  {/* Focus Duration */}
                  <div className="rounded-2xl border border-border bg-surface/60 p-3.5">
                    <div className="flex items-center justify-between text-xs font-semibold mb-2">
                      <span className="text-fg/90">{t("focusMode.workDuration")}</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, workMin: Math.max(1, c.workMin - 5) }))}
                          className="h-7 w-7 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          -
                        </button>
                        <span className="font-mono text-emerald-300 font-bold min-w-[3.5rem] text-center text-sm">
                          {tempCustomConfig.workMin} {t("focusMode.minutesUnit")}
                        </span>
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, workMin: Math.min(180, c.workMin + 5) }))}
                          className="h-7 w-7 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[15, 25, 30, 45, 50, 60, 90].map((m) => (
                        <button
                          key={m}
                          onClick={() => setTempCustomConfig((c) => ({ ...c, workMin: m }))}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-xs font-mono transition-all border",
                            tempCustomConfig.workMin === m
                              ? "border-emerald-400 bg-emerald-500/25 text-emerald-300 font-bold shadow-xs"
                              : "border-border bg-surface/80 text-muted-fg hover:bg-surface hover:text-fg"
                          )}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Short Break Duration */}
                  <div className="rounded-2xl border border-border bg-surface/60 p-3.5">
                    <div className="flex items-center justify-between text-xs font-semibold mb-2">
                      <span className="text-fg/90">{t("focusMode.shortBreakDuration")}</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, breakMin: Math.max(1, c.breakMin - 1) }))}
                          className="h-7 w-7 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          -
                        </button>
                        <span className="font-mono text-emerald-300 font-bold min-w-[3.5rem] text-center text-sm">
                          {tempCustomConfig.breakMin} {t("focusMode.minutesUnit")}
                        </span>
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, breakMin: Math.min(60, c.breakMin + 1) }))}
                          className="h-7 w-7 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[3, 5, 10, 15].map((m) => (
                        <button
                          key={m}
                          onClick={() => setTempCustomConfig((c) => ({ ...c, breakMin: m }))}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-xs font-mono transition-all border",
                            tempCustomConfig.breakMin === m
                              ? "border-emerald-400 bg-emerald-500/25 text-emerald-300 font-bold shadow-xs"
                              : "border-border bg-surface/80 text-muted-fg hover:bg-surface hover:text-fg"
                          )}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Long Break Duration */}
                  <div className="rounded-2xl border border-border bg-surface/60 p-3.5">
                    <div className="flex items-center justify-between text-xs font-semibold mb-2">
                      <span className="text-fg/90">{t("focusMode.longBreakDuration")}</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, longBreakMin: Math.max(0, c.longBreakMin - 5) }))}
                          className="h-7 w-7 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          -
                        </button>
                        <span className="font-mono text-emerald-300 font-bold min-w-[3.5rem] text-center text-sm">
                          {tempCustomConfig.longBreakMin} {t("focusMode.minutesUnit")}
                        </span>
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, longBreakMin: Math.min(90, c.longBreakMin + 5) }))}
                          className="h-7 w-7 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[0, 15, 20, 25, 30].map((m) => (
                        <button
                          key={m}
                          onClick={() => setTempCustomConfig((c) => ({ ...c, longBreakMin: m }))}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-xs font-mono transition-all border",
                            tempCustomConfig.longBreakMin === m
                              ? "border-emerald-400 bg-emerald-500/25 text-emerald-300 font-bold shadow-xs"
                              : "border-border bg-surface/80 text-muted-fg hover:bg-surface hover:text-fg"
                          )}
                        >
                          {m === 0 ? (isAr ? "تعطيل" : "Off") : `${m}m`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Long Break Interval & Auto Advance */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-border bg-surface/60 p-3">
                      <div className="text-[11px] text-muted-fg mb-1.5">{t("focusMode.longBreakInterval")}</div>
                      <div className="flex items-center justify-between">
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, cyclesBeforeLongBreak: Math.max(1, c.cyclesBeforeLongBreak - 1) }))}
                          className="h-6 w-6 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          -
                        </button>
                        <span className="font-mono text-xs text-fg font-bold">
                          {tempCustomConfig.cyclesBeforeLongBreak} {t("focusMode.sessionsUnit")}
                        </span>
                        <button
                          onClick={() => setTempCustomConfig((c) => ({ ...c, cyclesBeforeLongBreak: Math.min(12, c.cyclesBeforeLongBreak + 1) }))}
                          className="h-6 w-6 rounded-lg border border-border-strong bg-surface hover:bg-surface-hover text-fg flex items-center justify-center text-sm font-mono active:scale-95 transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-border bg-surface/60 p-3 flex items-center justify-between">
                      <div className="text-[11px] text-muted-fg pr-2">{t("focusMode.autoAdvance")}</div>
                      <input
                        type="checkbox"
                        checked={tempCustomConfig.autoAdvance}
                        onChange={(e) => setTempCustomConfig((c) => ({ ...c, autoAdvance: e.target.checked }))}
                        className="h-4 w-4 rounded accent-emerald-500 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="mt-6 flex items-center justify-end gap-2 pt-3 border-t border-border">
                  <button
                    onClick={() => setShowCustomTimerModal(false)}
                    className="px-4 py-2 text-xs text-muted-fg hover:text-fg rounded-xl hover:bg-surface transition-colors"
                  >
                    {isAr ? "إلغاء" : "Cancel"}
                  </button>
                  <button
                    onClick={() => {
                      saveCustomPreset(tempCustomConfig);
                      setCustomConfig(tempCustomConfig);
                      pomo.applyConfig(tempCustomConfig, true);
                      setShowCustomTimerModal(false);
                      showToast(isAr ? "تم حفظ وتطبيق المؤقت المخصص!" : "Custom timer applied!", "success");
                    }}
                    className="px-5 py-2 text-xs font-semibold rounded-xl bg-emerald-500 text-black hover:bg-emerald-400 transition-all hover:scale-105 active:scale-95 shadow-md"
                  >
                    {t("focusMode.saveAndApply")}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </>
  );
}


