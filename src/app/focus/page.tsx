"use client";
import { FocusView } from "./_focus-view";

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

interface YTTrackResult {
  id: string;
  name: string;
  artist: string;
  image: string | null;
  embedUrl: string;
  webUrl: string;
}

// Emoji accents for the cinematic phase-complete screen. The tip TEXT comes
// from the shared pool in lib/micro-breaks.ts (bilingual at the source); this
// is only the decorative glyph, so it stays here rather than polluting that
// module's copy with presentation data.
const TIP_EMOJI = ["💧", "👀", "🌬️", "🙆", "✋", "🌿", "🚶", "💡"] as const;

// Fallback shown before the user's saved custom preset has been adopted.
// Must be byte-identical on server and client for the first (hydration)
// render — the value is read from localStorage after mount instead.
const DEFAULT_CUSTOM_CONFIG: PomoConfig = {
  workMin: 45,
  breakMin: 10,
  longBreakMin: 20,
  cyclesBeforeLongBreak: 4,
  autoAdvance: true,
};

export default function FocusModePage() {
  const t = useT();
  const router = useRouter();
  const lang = useAppStore((s) => s.lang);
  const focusTimerOpacity = useAppStore((s) => s.focusTimerOpacity);
  const setFocusTimerOpacity = useAppStore((s) => s.setFocusTimerOpacity);
  const isAr = lang === "ar";

  // Engines
  const pomo = usePomodoro();
  const stopwatch = useStopwatch();
  const spotify = useSpotify();

  // Mode & Scene
  const [mode, setMode] = useState<"pomodoro" | "stopwatch">("pomodoro");
  const [scene, setScene] = useState<FocusScene>("aurora");
  const [showSceneMenu, setShowSceneMenu] = useState(false);
  const [showSoundMenu, setShowSoundMenu] = useState(false);
  const [soundTab, setSoundTab] = useState<"ambient" | "youtube" | "mixer">("ambient");
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showCustomTimerModal, setShowCustomTimerModal] = useState(false);

  // Custom Pomodoro Config. Same rule as usePomodoro: SSR cannot read
  // localStorage, so reading it in the initializer made this chip label
  // disagree with the server HTML. Adopt the saved preset after mount.
  const [customConfig, setCustomConfig] = useState<PomoConfig>(DEFAULT_CUSTOM_CONFIG);
  const [tempCustomConfig, setTempCustomConfig] = useState<PomoConfig>(customConfig);

  useEffect(() => {
    const saved = loadCustomPreset();
    if (saved) startTransition(() => setCustomConfig(saved));
  }, []);

  // Live Wallpaper Cache & Download States
  const [cachedWallpapers, setCachedWallpapers] = useState<Record<string, boolean>>({});
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [cachedBlobUrls, setCachedBlobUrls] = useState<Record<string, string>>({});

  // Check wallpaper cache on mount. One batched update, and an abort flag so
  // a navigation mid-check can't set state on an unmounted page. (This was a
  // `forEach(async …)`: four concurrent callbacks racing four separate state
  // updates, with no way to cancel them.)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        LIVE_WALLPAPERS.map(async (w) => {
          const isCached = await isWallpaperCached(w.videoUrl);
          return {
            id: w.id,
            videoUrl: w.videoUrl,
            isCached,
            url: isCached ? await getCachedWallpaperUrl(w.videoUrl) : null,
          };
        })
      );
      if (cancelled) return;
      const flags: Record<string, boolean> = {};
      const urls: Record<string, string> = {};
      for (const e of entries) {
        flags[e.id] = e.isCached;
        if (e.url) urls[e.videoUrl] = e.url;
      }
      setCachedWallpapers(flags);
      setCachedBlobUrls(urls);
    })().catch(() => {
      /* cache probing is best-effort; the page still works without it */
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Metadata
  const [subjects, setSubjects] = useState<Awaited<ReturnType<typeof getSubjects>>>([]);
  const [tasks, setTasks] = useState<Awaited<ReturnType<typeof getTasks>>>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [goalText, setGoalText] = useState("");

  // Fullscreen state
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Ambient sound state
  const [activeSound, setActiveSound] = useState<SoundscapeName>(soundscape.currentName);
  const [volume, setVolume] = useState<number>(soundscape.volume);

  // YouTube Music search state
  const [ytQuery, setYtQuery] = useState("");
  const [ytResults, setYtResults] = useState<YTTrackResult[]>([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytSearched, setYtSearched] = useState(false);
  const ytDebounceRef = useRef<number | null>(null);

  // Zen mode auto-fade state
  const [isIdle, setIsIdle] = useState(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Feature state: intention gate, phase-complete screen, sound ducking ──
  // The intention drawer opens before the first pomodoro session so the
  // subject/task land on the session log instead of being reconstructed
  // afterwards from whatever free text was typed.
  const [showIntention, setShowIntention] = useState(false);
  // Set when a WORK block finishes, so the cinematic screen can offer
  // "Start Break" vs "+5m". Null whenever no such decision is pending.
  const [phaseDone, setPhaseDone] = useState<{ next: "break" | "long"; breakMin: number } | null>(null);
  const [tipIndex, setTipIndex] = useState(0);
  // Remember the user's chosen ambience level so ducking can be undone.
  const baseVolumeRef = useRef<number>(soundscape.volume);

  // Phase-boundary hook: ducks ambience into a break and raises the
  // cinematic screen when a work block completes. The engine already
  // dispatches `pomodoro-phase` on every boundary — we only listen.
  useEffect(() => {
    const onPhase = (e: Event) => {
      const next = (e as CustomEvent<{ phase: string }>).detail?.phase;
      if (next === "break" || next === "long") {
        // Duck: hold a low, steady ambience through the break instead of
        // cutting it. Restored when focus resumes.
        if (soundscape.currentName !== "Silence") soundscape.fadeToVolume(0.25, 1500);
        setPhaseDone((prev) => {
          if (prev) return prev; // one decision at a time
          setTipIndex((i) => i + 1);
          return {
            next,
            breakMin: next === "long" ? pomo.config.longBreakMin : pomo.config.breakMin,
          };
        });
      } else if (next === "work") {
        // Back to focus — bring ambience back to where the student left it.
        if (soundscape.currentName !== "Silence") soundscape.fadeToVolume(baseVolumeRef.current, 900);
        setPhaseDone(null);
      }
    };
    window.addEventListener("pomodoro-phase", onPhase);
    return () => window.removeEventListener("pomodoro-phase", onPhase);
  }, [pomo.config.breakMin, pomo.config.longBreakMin]);

  // Remember the ambient level whenever the student moves the volume slider,
  // so a later duck/unduck returns to their actual preference.
  useEffect(() => {
    baseVolumeRef.current = volume;
  }, [volume]);

  // Load subjects and tasks
  useEffect(() => {
    getSubjects().then(setSubjects).catch(() => setSubjects([]));
    getTasks().then((all) => setTasks(all.filter((x) => x.status !== "done"))).catch(() => setTasks([]));
  }, []);

  // Monitor idle state for zen mode.
  // Arm the 4s countdown without touching state — the only state change happens
  // inside the timeout, once the user really has been idle. Split from
  // resetIdleTimer so the subscription effect below can arm the timer on mount
  // and on run-state changes without pushing a redundant setIsIdle(false).
  const armIdleTimer = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);

    const isRunning = mode === "pomodoro" ? pomo.running && !pomo.paused : stopwatch.running && !stopwatch.paused;
    if (isRunning) {
      idleTimerRef.current = setTimeout(() => {
        setIsIdle(true);
      }, 4000);
    }
  }, [mode, pomo.running, pomo.paused, stopwatch.running, stopwatch.paused]);

  const resetIdleTimer = useCallback(() => {
    setIsIdle(false);
    armIdleTimer();
  }, [armIdleTimer]);

  useEffect(() => {
    const onActivity = () => resetIdleTimer();
    window.addEventListener("mousemove", onActivity);
    window.addEventListener("keydown", onActivity);
    window.addEventListener("touchstart", onActivity);
    armIdleTimer();

    return () => {
      window.removeEventListener("mousemove", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("touchstart", onActivity);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [resetIdleTimer, armIdleTimer]);

  // Stop all focus audio
  const stopAllAudio = useCallback(() => {
    soundscape.stop();
    setActiveSound("Silence");
    const sp = useSpotify.getState();
    if (sp.isPlaying) {
      mediaCommand(sp.url, "pause");
      sp.setPlaying(false);
    }
  }, []);

  // ── Session start, gated on an intention ──
  // Intercepts the play button and the Space shortcut. If the student
  // already told us what they're working on, start immediately; otherwise
  // raise the quick picker rather than starting a session we'd have to guess
  // the subject of later.
  const reallyStart = useCallback(() => {
    if (mode === "pomodoro") {
      pomo.setMeta({ title: goalText, subjectId: selectedSubjectId || null });
      pomo.start();
    } else {
      stopwatch.start({ subjectId: selectedSubjectId, taskId: selectedTaskId, title: goalText });
    }
  }, [mode, pomo, stopwatch, goalText, selectedSubjectId, selectedTaskId]);

  const requestStart = useCallback(() => {
    const hasIntention = goalText.trim() !== "" || selectedSubjectId !== "" || selectedTaskId !== "";
    if (hasIntention) {
      reallyStart();
      return;
    }
    setShowIntention(true);
  }, [reallyStart, goalText, selectedSubjectId, selectedTaskId]);

  // "Start Break" — take the break the engine already switched to. With
  // autoAdvance OFF the engine pauses at the boundary, so this resumes.
  const startBreakNow = useCallback(() => {
    setPhaseDone(null);
    if (pomo.paused) pomo.togglePause();
    if (soundscape.currentName !== "Silence") soundscape.fadeToVolume(baseVolumeRef.current, 900);
  }, [pomo]);

  // "+5m Keep Flowing" — the student is mid-thought and wants more runway.
  // Extends the phase in place (no config change) and dismisses the screen.
  const keepFlowing = useCallback(() => {
    pomo.extend(5);
    setPhaseDone(null);
    if (soundscape.currentName !== "Silence") soundscape.fadeToVolume(baseVolumeRef.current, 900);
  }, [pomo]);

// Preload authentic ambient sound buffers on mount; stop audio on unmount so sound never bleeds
  useEffect(() => {
    soundscape.preloadAll();
    return () => {
      stopAllAudio();
      // Release the wallpaper blobs this page was holding. Without this the
      // object URLs (50–71 MB each) survive until the document unloads.
      releaseCachedWallpaperUrls();
      if (ytDebounceRef.current) window.clearTimeout(ytDebounceRef.current);
    };
  }, [stopAllAudio]);

  // Clean exit handler
  const handleExit = useCallback(() => {
    stopAllAudio();
    router.push("/sessions");
  }, [stopAllAudio, router]);

  // Fullscreen toggle
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      if (activeTag === "input" || activeTag === "textarea" || activeTag === "select") {
        if (e.key === "Escape") {
          (document.activeElement as HTMLElement)?.blur();
        }
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        if (mode === "pomodoro") {
          if (!pomo.running) requestStart();
          else pomo.togglePause();
        } else {
          if (!stopwatch.running) requestStart();
          else stopwatch.togglePause();
        }
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "Escape") {
        if (showSceneMenu || showSoundMenu || showGoalModal || showShortcutsModal) {
          setShowSceneMenu(false);
          setShowSoundMenu(false);
          setShowGoalModal(false);
          setShowShortcutsModal(false);
        } else if (phaseDone) {
          // Escape means "I want to keep going", not "leave the page" — a
          // mis-click here would silently drop a running session.
          keepFlowing();
        } else if (showIntention) {
          setShowIntention(false);
              } else {
          handleExit();
        }
      } else if (e.key === "s" || e.key === "S") {
        if (mode === "pomodoro" && pomo.running) {
          pomo.skip();
        }
      } else if (e.key === "m" || e.key === "M") {
        if (spotify.url && spotify.isPlaying) {
          mediaCommand(spotify.url, "pause");
          spotify.setPlaying(false);
        } else if (activeSound !== "Silence") {
          soundscape.stop();
          setActiveSound("Silence");
        } else {
          soundscape.play("Rain");
          setActiveSound("Rain");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode, pomo, stopwatch, selectedSubjectId, selectedTaskId, goalText, toggleFullscreen, showSceneMenu, showSoundMenu, showGoalModal, showShortcutsModal, handleExit, activeSound, spotify, requestStart, phaseDone, keepFlowing, showIntention]);

  // Ambient sound play/stop handler
  const handleSelectSound = (name: SoundscapeName) => {
    // If YouTube music is playing, pause it when ambient sound starts
    if (name !== "Silence" && spotify.isPlaying) {
      mediaCommand(spotify.url, "pause");
      spotify.setPlaying(false);
    }
    setActiveSound(name);
    soundscape.play(name);
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    soundscape.setVolume(newVol);
  };

  // On-demand download wallpaper handler
  const handleDownloadWallpaper = useCallback(
    async (w: LiveWallpaperMeta) => {
      try {
        setDownloadProgress((prev) => ({ ...prev, [w.id]: 1 }));
        const objUrl = await downloadWallpaper(w.videoUrl, (pct) => {
          setDownloadProgress((prev) => ({ ...prev, [w.id]: pct }));
        });
        setCachedWallpapers((prev) => ({ ...prev, [w.id]: true }));
        setCachedBlobUrls((prev) => ({ ...prev, [w.videoUrl]: objUrl }));
        setDownloadProgress((prev) => ({ ...prev, [w.id]: 100 }));
        showToast(`${t(w.labelKey)}: ${t("focusMode.downloaded")}`, "success");
      } catch {
        setDownloadProgress((prev) => ({ ...prev, [w.id]: 0 }));
        showToast(isAr ? "تعذر تنزيل الخلفية، يرجى المحاولة لاحقاً" : "Failed to download wallpaper", "danger");
      }
    },
    [isAr, t]
  );

  // YouTube Music search handler
  const performYtSearch = useCallback((query: string) => {
    const q = query.trim();
    if (q.length < 2) {
      setYtResults([]);
      setYtSearched(false);
      setYtLoading(false);
      return;
    }
    setYtLoading(true);
    fetch(`/api/ytmusic/search?q=${encodeURIComponent(q)}`)
      .then((r) => r.json() as Promise<{ results?: YTTrackResult[] }>)
      .then((data) => {
        setYtResults(data.results || []);
        setYtSearched(true);
      })
      .catch(() => {
        setYtResults([]);
        setYtSearched(true);
      })
      .finally(() => {
        setYtLoading(false);
      });
  }, []);

  const handleYtInputChange = (val: string) => {
    setYtQuery(val);
    if (ytDebounceRef.current) window.clearTimeout(ytDebounceRef.current);
    if (val.trim().length >= 2) {
      ytDebounceRef.current = window.setTimeout(() => {
        performYtSearch(val);
      }, 400);
    } else {
      setYtResults([]);
      setYtSearched(false);
    }
  };

  const handleSelectYtTrack = (item: YTTrackResult) => {
    soundscape.stop();
    setActiveSound("Silence");
    spotify.setTrack(item.embedUrl, item.webUrl, item.name, item.image);
  };

  const toggleYtPlay = () => {
    const next = !spotify.isPlaying;
    mediaCommand(spotify.url, next ? "play" : "pause");
    spotify.setPlaying(next);
  };

  const handleYtVolume = (v: number) => {
    spotify.setVolume(v);
    mediaCommand(spotify.url, "volume", v);
  };

  const handleStopYt = () => {
    mediaCommand(spotify.url, "pause");
    spotify.clear();
  };

  // Stopwatch Stop & Log session to Dexie
  const handleStopwatchStop = async () => {
    const elapsed = stopwatch.stop();
    if (elapsed >= 60) {
      try {
        const durationMin = Math.max(1, Math.round(elapsed / 60));
        await createStudySession({
          title: stopwatch.title || goalText || t("focusMode.title"),
          subjectId: selectedSubjectId || undefined,
          topicId: stopwatch.topicId || undefined,
          durationMin,
          notes: goalText || stopwatch.title || undefined,
          activity: "other",
          completed: true,
          startedAt: stopwatch.startedAt ? new Date(stopwatch.startedAt) : new Date(Date.now() - elapsed * 1000),
          taskId: selectedTaskId || null,
        });
        showToast(t("focusMode.sessionLogged"), "success");
      } catch (err) {
        console.error("Failed to log focus session:", err);
      }
    }
  };

  // Pomodoro Stop & Log
  const handlePomodoroStop = async () => {
    const workSeconds = pomo.workSeconds;
    pomo.stop();
    if (workSeconds >= 60) {
      try {
        const durationMin = Math.max(1, Math.round(workSeconds / 60));
        await createStudySession({
          title: goalText || t("focusMode.title"),
          subjectId: selectedSubjectId || undefined,
          durationMin,
          notes: goalText || undefined,
          activity: "other",
          completed: true,
          startedAt: new Date(Date.now() - workSeconds * 1000),
          taskId: selectedTaskId || null,
        });
        showToast(t("focusMode.sessionLogged"), "success");
      } catch (err) {
        console.error("Failed to log pomodoro session:", err);
      }
    }
  };

  // Format time display
  const formattedTime = useMemo(() => {
    if (mode === "pomodoro") {
      const total = pomo.seconds;
      const m = Math.floor(total / 60);
      const s = total % 60;
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    } else {
      const total = stopwatch.seconds;
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      if (h > 0) {
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      }
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }
  }, [mode, pomo.seconds, stopwatch.seconds]);

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId);
  const isTimerRunning = mode === "pomodoro" ? pomo.running && !pomo.paused : stopwatch.running && !stopwatch.paused;

  // Tasks narrowed to the chosen subject, so the picker can't log a session
  // against a task from a different subject than the one selected.
  const visibleTasks = useMemo(
    () => tasks.filter((x) => !selectedSubjectId || x.subjectId === selectedSubjectId),
    [tasks, selectedSubjectId]
  );
  // Tip text comes from the shared offline pool in lib/micro-breaks.ts
  // (bilingual at the source). tipIndex makes the roll deterministic so a
  // re-render can't reshuffle the tip under the student mid-decision.
  const tipEmoji = TIP_EMOJI[tipIndex % TIP_EMOJI.length];
  const tipText = getRandomBreakTip(isAr ? "ar" : "en", () => (tipIndex % 97) / 97);

  return <FocusView ctx={{
    activeSound,
    activeSubject,
    cachedBlobUrls,
    cachedWallpapers,
    customConfig,
    downloadProgress,
    focusTimerOpacity,
    formattedTime,
    goalText,
    handleDownloadWallpaper,
    handleExit,
    handlePomodoroStop,
    handleSelectSound,
    handleSelectYtTrack,
    handleStopYt,
    handleStopwatchStop,
    handleVolumeChange,
    handleYtInputChange,
    handleYtVolume,
    isAr,
    isFullscreen,
    isIdle,
    isTimerRunning,
    keepFlowing,
    mode,
    phaseDone,
    pomo,
    reallyStart,
    requestStart,
    scene,
    selectedSubjectId,
    selectedTaskId,
    setActiveSound,
    setCustomConfig,
    setFocusTimerOpacity,
    setGoalText,
    setMode,
    setScene,
    setSelectedSubjectId,
    setSelectedTaskId,
    setShowCustomTimerModal,
    setShowGoalModal,
    setShowIntention,
    setShowSceneMenu,
    setShowShortcutsModal,
    setShowSoundMenu,
    setSoundTab,
    setTempCustomConfig,
    setYtQuery,
    setYtResults,
    setYtSearched,
    showCustomTimerModal,
    showGoalModal,
    showIntention,
    showSceneMenu,
    showShortcutsModal,
    showSoundMenu,
    soundTab,
    spotify,
    startBreakNow,
    stopwatch,
    subjects,
    t,
    tasks,
    tempCustomConfig,
    tipEmoji,
    tipText,
    toggleFullscreen,
    toggleYtPlay,
    visibleTasks,
    volume,
    ytLoading,
    ytQuery,
    ytResults,
    ytSearched,
  }} />;
}
