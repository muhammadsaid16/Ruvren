// @ts-nocheck
"use client";
import { FocusModals } from "./_focus-modals";

type SceneOption = {
  id: FocusScene;
  labelKey: TranslationKey;
  type: "canvas" | "image";
};

const SCENE_OPTIONS: SceneOption[] = [
  { id: "aurora", labelKey: "focusMode.sceneAurora", type: "canvas" },
  { id: "rain", labelKey: "focusMode.sceneRain", type: "canvas" },
  { id: "wallpaper", labelKey: "focusMode.sceneWallpaper", type: "image" },
];

const AMBIENT_PRESETS = [
  { id: "Rain", labelKey: "soundscape.Rain", icon: CloudRain },
  { id: "Café", labelKey: "soundscape.Café", icon: Coffee },
  { id: "White", labelKey: "soundscape.White", icon: Radio },
  { id: "Waves", labelKey: "soundscape.Waves", icon: Waves },
  { id: "Fire", labelKey: "soundscape.Fire", icon: Flame },
  { id: "Wind", labelKey: "soundscape.Wind", icon: Wind },
  { id: "Silence", labelKey: "soundscape.Silence", icon: VolumeX },
] as const;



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

import {
  FOCUS_TIMER_OPACITY_DEFAULT,
  FOCUS_TIMER_OPACITY_MAX,
  FOCUS_TIMER_OPACITY_MIN,
} from "@/lib/ui-opacity";

type FocusViewProps = { ctx: Record<string, any> };

export function FocusView({ ctx }: FocusViewProps) {
  const { activeSound, activeSubject, cachedBlobUrls, cachedWallpapers, customConfig, downloadProgress, focusTimerOpacity, formattedTime, goalText, handleDownloadWallpaper, handleExit, handlePomodoroStop, handleSelectSound, handleSelectYtTrack, handleStopYt, handleStopwatchStop, handleVolumeChange, handleYtInputChange, handleYtVolume, isAr, isFullscreen, isIdle, isTimerRunning, keepFlowing, mode, phaseDone, pomo, reallyStart, requestStart, scene, selectedSubjectId, selectedTaskId, setActiveSound, setCustomConfig, setFocusTimerOpacity, setGoalText, setMode, setScene, setSelectedSubjectId, setSelectedTaskId, setShowCustomTimerModal, setShowGoalModal, setShowIntention, setShowSceneMenu, setShowShortcutsModal, setShowSoundMenu, setSoundTab, setTempCustomConfig, setYtQuery, setYtResults, setYtSearched, showCustomTimerModal, showGoalModal, showIntention, showSceneMenu, showShortcutsModal, showSoundMenu, soundTab, spotify, startBreakNow, stopwatch, subjects, t, tasks, tempCustomConfig, tipEmoji, tipText, toggleFullscreen, toggleYtPlay, visibleTasks, volume, ytLoading, ytQuery, ytResults, ytSearched } = ctx;
  const cardOpacity = typeof focusTimerOpacity === "number" ? focusTimerOpacity : FOCUS_TIMER_OPACITY_DEFAULT;
  const blurPx = cardOpacity <= 0 ? 0 : Math.min(40, Math.round((cardOpacity / 0.4) * 24));
  const borderAlpha = Math.min(0.24, cardOpacity * 0.5);
  const ringAlpha = Math.min(0.12, cardOpacity * 0.25);
  const shadowAlpha = Math.min(0.75, cardOpacity * 1.4);
  return  (
    <div className="fixed inset-0 z-[100] h-screen w-screen overflow-hidden bg-black text-white font-sans select-none on-media">
      {/* ── Background Live Canvas / Video Scene Layer ── */}
      <div className="absolute inset-0 z-0">
        {scene === "aurora" && <AuroraCanvas />}
        {scene === "rain" && <RainWindowCanvas />}
        {(scene === "hill-sea" || scene === "falling-blossom" || scene === "twilight-beach" || scene === "underwater-gallery") && (
          <LiveVideoBackground scene={scene} cachedBlobUrls={cachedBlobUrls} />
        )}
        {scene === "wallpaper" && (
          <div
            className="h-full w-full bg-cover bg-center transition-all duration-1000"
            style={{ backgroundImage: `url('/bgs/study.jpg')` }}
          />
        )}

        {/* Cinematic Vignette Overlay — softened & neutralized across all themes */}
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-500"
          style={{
            background:
              "linear-gradient(to top, rgba(0, 0, 0, 0.32) 0%, rgba(0, 0, 0, 0.04) 50%, rgba(0, 0, 0, 0.22) 100%)",
          }}
        />
      </div>

      {/* ── Top Navigation Bar ── */}
      <header
        className={cn(
          "absolute top-0 inset-x-0 z-20 flex items-center justify-between px-6 py-5 transition-opacity duration-500",
          isIdle ? "opacity-0 pointer-events-none" : "opacity-100"
        )}
      >
        {/* Back Button */}
        <button
          onClick={handleExit}
          aria-label={t("focusMode.backToHub")}
          className="flex items-center gap-2 rounded-2xl border border-white/15 bg-black/40 px-4 py-2 text-sm text-white/90 backdrop-blur-xl transition-all hover:bg-black/60 hover:text-white hover:scale-105 active:scale-95"
        >
          <ArrowLeft size={16} className={cn("transition-transform", isAr && "rotate-180")} />
          <span>{t("focusMode.backToHub")}</span>
          <kbd className="hidden sm:inline-block rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/60">
            Esc
          </kbd>
        </button>

        {/* Center: Goal / Task Pill */}
        <button
          onClick={() => setShowGoalModal(true)}
          className="flex max-w-xs sm:max-w-md items-center gap-2 truncate rounded-2xl border border-white/15 bg-black/40 px-4 py-2 text-xs text-white/90 backdrop-blur-xl transition-all hover:bg-black/60 hover:scale-105 active:scale-95"
        >
          <Target size={14} className="shrink-0 text-emerald-400" />
          <span className="truncate">
            {goalText || (activeSubject ? activeSubject.name : t("focusMode.setGoal"))}
          </span>
        </button>

        {/* Right Tools Controls */}
        <div className="flex items-center gap-2">
          {/* Scenes Picker Button */}
          <button
            onClick={() => {
              setShowSceneMenu(!showSceneMenu);
              setShowSoundMenu(false);
            }}
            aria-label={t("focusMode.scenes")}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-black/40 text-white/90 backdrop-blur-xl transition-all hover:bg-black/60 hover:scale-105 active:scale-95"
          >
            <Palette size={18} />
          </button>

          {/* Sound & Music Controls Button */}
          <button
            onClick={() => {
              setShowSoundMenu(!showSoundMenu);
              setShowSceneMenu(false);
            }}
            aria-label={t("focusMode.ambientMixer")}
            className="relative flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-black/40 text-white/90 backdrop-blur-xl transition-all hover:bg-black/60 hover:scale-105 active:scale-95"
          >
            {spotify.isPlaying ? <Music2 size={18} className="text-emerald-400" /> : <Volume2 size={18} />}
            {(activeSound !== "Silence" || spotify.isPlaying) && (
              <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-emerald-400 border-2 border-black" />
            )}
          </button>

          {/* Shortcuts Info */}
          <button
            onClick={() => setShowShortcutsModal(true)}
            aria-label={t("focus.keyboardShortcuts")}
            className="hidden sm:flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-black/40 text-white/90 backdrop-blur-xl transition-all hover:bg-black/60 hover:scale-105 active:scale-95"
          >
            <Keyboard size={18} />
          </button>

          {/* Fullscreen Button */}
          <button
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? t("focusMode.exitFullscreen") : t("focusMode.fullscreen")}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/15 bg-black/40 text-white/90 backdrop-blur-xl transition-all hover:bg-black/60 hover:scale-105 active:scale-95"
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </header>

      {/* Backdrop overlay for menus */}
      {(showSceneMenu || showSoundMenu) && (
        <div
          className="fixed inset-0 z-20 bg-black/20"
          onClick={() => {
            setShowSceneMenu(false);
            setShowSoundMenu(false);
          }}
        />
      )}

      {/* ── Scene Selector Popup Drawer ── */}
      <AnimatePresence>
        {showSceneMenu && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="absolute top-20 right-6 z-30 w-80 sm:w-96 rounded-3xl border border-white/20 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-2xl text-white max-h-[85vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
              <span className="text-xs font-bold text-white uppercase tracking-wider">{t("focusMode.scenes")}</span>
              <button onClick={() => setShowSceneMenu(false)} className="text-white/60 hover:text-white">
                <X size={16} />
              </button>
            </div>

            {/* Timer Card Opacity */}
            <div className="mb-4 rounded-2xl border border-white/10 bg-white/5 p-3">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                <span>{t("focusMode.timerOpacity")}</span>
                <div className="flex items-center gap-2">
                  {Math.abs(cardOpacity - FOCUS_TIMER_OPACITY_DEFAULT) > 0.001 && (
                    <button
                      type="button"
                      onClick={() => setFocusTimerOpacity(FOCUS_TIMER_OPACITY_DEFAULT)}
                      className="rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/80 hover:bg-white/20 hover:text-white transition-colors"
                    >
                      {t("focusMode.resetOpacity")}
                    </button>
                  )}
                  <span className="font-mono text-emerald-300 tabular-nums">
                    {Math.round(cardOpacity * 100)}%
                  </span>
                </div>
              </div>
              <p className="mt-1 text-[10px] text-white/50 leading-relaxed">
                {t("focusMode.timerOpacityHint")}
              </p>
              <input
                type="range"
                min={FOCUS_TIMER_OPACITY_MIN}
                max={FOCUS_TIMER_OPACITY_MAX}
                step={0.05}
                value={cardOpacity}
                onChange={(e) => setFocusTimerOpacity(parseFloat(e.target.value))}
                aria-label={t("focusMode.timerOpacity")}
                className="mt-2.5 w-full accent-emerald-400 bg-white/20 rounded-lg h-1.5 cursor-pointer"
              />
            </div>

            {/* Ready Scenes */}
            <div className="space-y-1 mb-4">
              <div className="text-[11px] font-semibold text-white/50 uppercase tracking-wider px-1 mb-1.5">
                {isAr ? "المشاهد المدمجة" : "Built-in Atmosphere"}
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {SCENE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => {
                      setScene(opt.id);
                      setShowSceneMenu(false);
                    }}
                    className={cn(
                      "flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-all text-left",
                      scene === opt.id
                        ? "bg-white/20 text-white border border-white/30"
                        : "text-white/70 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    <span>{t(opt.labelKey)}</span>
                    {scene === opt.id && <Check size={14} className="text-emerald-400" />}
                  </button>
                ))}
              </div>
            </div>

            {/* 4K Live Wallpapers (Optional to download) */}
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">
                  {t("focusMode.liveWallpapersHeader")}
                </span>
              </div>
              <p className="text-[10px] text-white/50 px-1 leading-relaxed">
                {t("focusMode.optionalDownloadNotice")}
              </p>

              <div className="space-y-2">
                {LIVE_WALLPAPERS.map((wp) => {
                  const isCached = !!cachedWallpapers[wp.id];
                  const progress = downloadProgress[wp.id] || 0;
                  const isDownloading = progress > 0 && progress < 100;
                  const isSelected = scene === wp.id;

                  return (
                    <div
                      key={wp.id}
                      className={cn(
                        "relative flex items-center gap-3 p-2.5 rounded-2xl border transition-all",
                        isSelected
                          ? "border-emerald-400/80 bg-emerald-500/15"
                          : "border-white/10 bg-white/5 hover:bg-white/10"
                      )}
                    >
                      {/* Thumbnail Poster */}
                      <div
                        onClick={() => {
                          setScene(wp.id as FocusScene);
                          setShowSceneMenu(false);
                        }}
                        className="relative h-14 w-20 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-white/15 bg-black"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={wp.poster} alt={t(wp.labelKey)} className="h-full w-full object-cover" />
                        {isSelected && (
                          <div className="absolute inset-0 bg-emerald-500/20 flex items-center justify-center">
                            <Check size={16} className="text-white drop-shadow" />
                          </div>
                        )}
                      </div>

                      {/* Info & Size Badge */}
                      <div
                        className="flex-1 min-w-0 cursor-pointer"
                        onClick={() => {
                          setScene(wp.id as FocusScene);
                          setShowSceneMenu(false);
                        }}
                      >
                        <div className="text-xs font-semibold text-white truncate mb-1">
                          {t(wp.labelKey)}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-medium border border-white/20 bg-white/10 text-white/90">
                            {wp.sizeMb} MB
                          </span>
                          {isCached ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-medium">
                              <Check size={11} />
                              <span>{t("focusMode.downloaded")}</span>
                            </span>
                          ) : isDownloading ? (
                            <span className="text-[10px] text-emerald-300 font-mono">
                              {progress}%
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Download / Select Action */}
                      <div className="shrink-0 flex items-center gap-1">
                        {isCached ? (
                          <button
                            onClick={() => {
                              setScene(wp.id as FocusScene);
                              setShowSceneMenu(false);
                            }}
                            className={cn(
                              "px-2.5 py-1 text-xs font-medium rounded-xl border transition-all",
                              isSelected
                                ? "border-emerald-400 bg-emerald-500 text-black font-semibold"
                                : "border-white/20 bg-white/10 text-white hover:bg-white/20"
                            )}
                          >
                            {isSelected ? (isAr ? "مفعّل" : "Active") : (isAr ? "اختيار" : "Select")}
                          </button>
                        ) : isDownloading ? (
                          <div className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            <Loader2 size={13} className="animate-spin" />
                            <span className="font-mono text-[11px]">{progress}%</span>
                          </div>
                        ) : (
                          <button
                            onClick={() => handleDownloadWallpaper(wp)}
                            className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-xl border border-emerald-400/40 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 transition-all hover:scale-105 active:scale-95"
                          >
                            <Download size={13} />
                            <span>{t("focusMode.downloadWallpaper")}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Sounds & YouTube Music Popup Drawer ── */}
      <AnimatePresence>
        {showSoundMenu && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="absolute top-20 right-6 sm:right-16 z-30 w-84 sm:w-96 rounded-3xl border border-white/20 bg-zinc-950/95 p-5 shadow-2xl backdrop-blur-2xl max-h-[85vh] overflow-y-auto"
          >
            {/* Header & Tabs */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <div className="flex flex-wrap items-center gap-1 bg-white/10 p-1 rounded-xl">
                <button
                  onClick={() => setSoundTab("ambient")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-semibold transition-all",
                    soundTab === "ambient" ? "bg-white text-black shadow-sm" : "text-white/70 hover:text-white"
                  )}
                >
                  {t("focusMode.tabAmbient")}
                </button>
                <button
                  onClick={() => setSoundTab("youtube")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-semibold transition-all flex items-center gap-1",
                    soundTab === "youtube" ? "bg-white text-black shadow-sm" : "text-white/70 hover:text-white"
                  )}
                >
                  <Music2 size={12} />
                  <span>{t("focusMode.tabYoutube")}</span>
                </button>
                <button
                  onClick={() => setSoundTab("mixer")}
                  className={cn(
                    "flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold transition-all",
                    soundTab === "mixer" ? "bg-white text-black shadow-sm" : "text-white/70 hover:text-white"
                  )}
                >
                  <SlidersHorizontal size={12} />
                  <span>{t("focusMode.tabMixer")}</span>
                </button>
              </div>
              <button onClick={() => setShowSoundMenu(false)} className="text-white/60 hover:text-white">
                <X size={16} />
              </button>
            </div>

            {/* TAB 1: AMBIENT SOUNDS */}
            {soundTab === "ambient" && (
              <>
                <div className="grid grid-cols-2 gap-2 mb-4">
                  {AMBIENT_PRESETS.map((preset) => {
                    const active = activeSound === preset.id;
                    const Icon = preset.icon;
                    return (
                      <button
                        key={preset.id}
                        onClick={() => handleSelectSound(preset.id)}
                        className={cn(
                          "flex items-center gap-2 rounded-2xl px-3 py-2.5 text-xs font-medium transition-all border",
                          active
                            ? "border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-sm"
                            : "border-white/10 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
                        )}
                      >
                        <Icon size={14} className={active ? "text-emerald-400" : "text-white/60"} />
                        <span className="truncate">{t(preset.labelKey)}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Volume Slider */}
                <div className="pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs text-white/70 mb-2">
                    <span className="flex items-center gap-1.5">
                      {volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      <span>{t("focus.soundVolume")}</span>
                    </span>
                    <span className="font-mono">{Math.round(volume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={volume}
                    onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                    className="w-full accent-emerald-400 bg-white/20 rounded-lg h-1.5 cursor-pointer"
                  />
                </div>
              </>
            )}

            {/* TAB 3: MULTI-TRACK MIXER */}
            {soundTab === "mixer" && (
              <SoundMixerPanel
                onTakeover={() => {
                  // The mixer engine has already silenced the solo
                  // soundscape; sync this page's own indicators the same
                  // way the ambient picker does when it takes over.
                  setActiveSound("Silence");
                  if (spotify.isPlaying) {
                    mediaCommand(spotify.url, "pause");
                    spotify.setPlaying(false);
                  }
                }}
              />
            )}

            {/* TAB 2: YOUTUBE MUSIC SEARCH */}
            {soundTab === "youtube" && (
              <div className="space-y-3">
                {/* Search Bar */}
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-3 text-white/40" />
                  <input
                    type="text"
                    value={ytQuery}
                    onChange={(e) => handleYtInputChange(e.target.value)}
                    placeholder={t("focusMode.ytSearchPlaceholder")}
                    className="w-full rounded-xl border border-white/20 bg-black/40 pl-9 pr-8 py-2 text-xs text-white placeholder-white/40 focus:border-emerald-400 focus:outline-none"
                  />
                  {ytQuery && (
                    <button
                      onClick={() => {
                        setYtQuery("");
                        setYtResults([]);
                        setYtSearched(false);
                      }}
                      className="absolute right-2.5 top-2.5 text-white/40 hover:text-white"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Search Results / Loading */}
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                  {ytLoading && (
                    <div className="flex items-center justify-center py-6 text-white/50 text-xs gap-2">
                      <Loader2 size={16} className="animate-spin text-emerald-400" />
                      <span>Loading...</span>
                    </div>
                  )}

                  {!ytLoading && ytSearched && ytResults.length === 0 && (
                    <div className="py-6 text-center text-xs text-white/40">
                      {t("focusMode.ytNoResults")}
                    </div>
                  )}

                  {!ytLoading &&
                    ytResults.map((item) => {
                      const isCurrent = spotify.url === item.embedUrl;
                      return (
                        <button
                          key={item.id}
                          onClick={() => handleSelectYtTrack(item)}
                          className={cn(
                            "w-full flex items-center justify-between gap-2 rounded-xl p-2 text-left text-xs transition-all border",
                            isCurrent
                              ? "border-emerald-400 bg-emerald-500/20 text-white"
                              : "border-white/5 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white"
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.image ? (
                              // eslint-disable-next-line @next/next/no-img-element -- album art is a runtime blob:/data: URL from the Spotify embed; next/image cannot optimise or proxy it.
                              <img
                                src={item.image}
                                alt={item.name}
                                className="h-8 w-8 rounded-lg object-cover shrink-0"
                              />
                            ) : (
                              <div className="h-8 w-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                                <Music2 size={14} className="text-white/60" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-white">{item.name}</p>
                              <p className="truncate text-[10px] text-white/50">{item.artist}</p>
                            </div>
                          </div>
                          <div className="shrink-0">
                            {isCurrent && spotify.isPlaying ? (
                              <div className="h-6 w-6 rounded-full bg-emerald-500/30 flex items-center justify-center text-emerald-400">
                                <Pause size={12} />
                              </div>
                            ) : (
                              <div className="h-6 w-6 rounded-full bg-white/10 flex items-center justify-center text-white/70">
                                <Play size={12} className="ml-0.5" />
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                </div>

                {/* Now Playing Mini Deck in Drawer */}
                {spotify.url && (
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <div className="min-w-0 flex items-center gap-2">
                        <Music2 size={14} className="text-emerald-400 shrink-0" />
                        <span className="truncate text-white font-medium">{spotify.title || "YouTube Music"}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={toggleYtPlay}
                          className="h-7 w-7 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95"
                        >
                          {spotify.isPlaying ? <Pause size={12} /> : <Play size={12} className="ml-0.5" />}
                        </button>
                        <button
                          onClick={handleStopYt}
                          className="h-7 w-7 rounded-full bg-white/10 text-white/70 flex items-center justify-center hover:bg-white/20"
                        >
                          <Square size={12} />
                        </button>
                      </div>
                    </div>
                    {/* Volume Slider */}
                    <div className="flex items-center gap-2 text-xs text-white/70">
                      <Volume2 size={12} className="shrink-0" />
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={spotify.volume}
                        onChange={(e) => handleYtVolume(parseFloat(e.target.value))}
                        className="w-full accent-emerald-400 bg-white/20 rounded-lg h-1.5 cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Main Timer Display Section ── */}
      <main className="relative z-10 flex h-full w-full flex-col items-center justify-center px-4">
        {/* Liquid Glass Clock Card */}
        <div className="relative w-full max-w-xl">
        {/* Soft Ambient Field behind card */}
        <div className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center overflow-hidden" aria-hidden="true">
          <motion.div
            animate={{
              scale: [1, 1.08, 1],
              opacity: [0.3, 0.45, 0.3],
            }}
            transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
            className="h-80 w-80 sm:h-96 sm:w-96 rounded-full bg-emerald-500/10 blur-[64px]"
          />
        </div>

        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          style={{
            backgroundColor: `rgba(0, 0, 0, ${cardOpacity})`,
            borderColor: `rgba(255, 255, 255, ${borderAlpha.toFixed(3)})`,
            boxShadow:
              cardOpacity > 0
                ? `0 32px 80px rgba(0, 0, 0, ${shadowAlpha.toFixed(2)}), 0 0 0 1px rgba(255, 255, 255, ${ringAlpha.toFixed(3)})`
                : "none",
            backdropFilter: blurPx > 0 ? `blur(${blurPx}px)` : "none",
            WebkitBackdropFilter: blurPx > 0 ? `blur(${blurPx}px)` : "none",
          }}
          className="relative flex w-full max-w-xl flex-col items-center justify-center overflow-hidden rounded-[36px] border px-8 py-8 sm:px-12 sm:py-10 transition-[background-color,border-color,box-shadow] duration-200"
        >
          {/* Top specular highlight rim */}
          <div
            className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent transition-opacity duration-200"
            style={{ opacity: Math.min(1, cardOpacity / 0.25) }}
            aria-hidden="true"
          />

          {/* Mode Switcher Pill */}
          <div className="mb-4 flex items-center rounded-full border border-white/20 bg-black/50 p-1 backdrop-blur-xl">
            <button
              onClick={() => setMode("pomodoro")}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
                mode === "pomodoro"
                  ? "bg-white/20 text-white shadow-sm ring-1 ring-white/30 backdrop-blur-md"
                  : "text-white/60 hover:text-white"
              )}
            >
              <span>{t("focusMode.pomodoro")}</span>
            </button>
            <button
              onClick={() => setMode("stopwatch")}
              className={cn(
                "flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all",
                mode === "stopwatch"
                  ? "bg-white/20 text-white shadow-sm ring-1 ring-white/30 backdrop-blur-md"
                  : "text-white/60 hover:text-white"
              )}
            >
              <span>{t("focusMode.stopwatch")}</span>
            </button>
          </div>

          {/* Phase / Status Badge */}
          <div className="mb-3">
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold tracking-wide text-emerald-300">
              {mode === "pomodoro" ? t(`focus.${pomo.phase}`) : t("focusMode.flowSession")}
            </span>
          </div>

          {/* Circular Progress Ring around Digital Clock */}
          {(() => {
            const totalPhaseSec = mode === "pomodoro" ? phaseSeconds(pomo.phase, pomo.config) : 0;
            const ringRadius = 118;
            const ringCircumference = 2 * Math.PI * ringRadius;
            const ringProgress =
              mode === "pomodoro"
                ? totalPhaseSec > 0
                  ? Math.max(0, Math.min(1, pomo.seconds / totalPhaseSec))
                  : 0
                : stopwatch.running
                  ? 1
                  : 0;
            return (
              <div className="relative my-2 flex items-center justify-center">
                <svg
                  viewBox="0 0 260 260"
                  className="h-56 w-56 sm:h-[268px] sm:w-[268px] -rotate-90"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="focus-mode-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="100%" stopColor="#10b981" />
                    </linearGradient>
                  </defs>
                  {/* Base Glass Track */}
                  <circle
                    cx="130"
                    cy="130"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.1)"
                    strokeWidth="6"
                  />
                  {/* Countdown / Active Arc */}
                  {mode === "pomodoro" ? (
                    <motion.circle
                      cx="130"
                      cy="130"
                      r={ringRadius}
                      fill="none"
                      stroke="url(#focus-mode-ring-grad)"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      initial={false}
                      animate={{ strokeDashoffset: ringCircumference * (1 - ringProgress) }}
                      transition={{ duration: 0.35, ease: "linear" }}
                      style={{ filter: "drop-shadow(0 0 10px rgba(52, 211, 153, 0.4))" }}
                    />
                  ) : (
                    <circle
                      cx="130"
                      cy="130"
                      r={ringRadius}
                      fill="none"
                      stroke={stopwatch.running ? "rgba(52, 211, 153, 0.45)" : "rgba(255, 255, 255, 0.14)"}
                      strokeWidth="6"
                      className="transition-colors duration-300"
                    />
                  )}
                </svg>

                {/* Big Aesthetic Monospace Digital Clock */}
                <div className="absolute inset-0 flex items-center justify-center px-5">
                  <div
                    className={cn(
                      "font-mono font-extrabold tracking-tighter tabular-nums text-white drop-shadow-[0_8px_24px_rgba(0,0,0,0.6)]",
                      formattedTime.length > 5
                        ? "text-3xl sm:text-4xl"
                        : "text-5xl sm:text-6xl"
                    )}
                  >
                    {formattedTime}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Controls Dock */}
          <div className="mt-3 flex flex-col items-center gap-3.5">
            {/* Primary row: symmetrical 3-slot grid keeps Play/Pause strictly centered */}
            <div className="grid grid-cols-[3rem_auto_3rem] items-center justify-center gap-4">
              <div className="h-12 w-12" aria-hidden="true" />

              {/* Main Play/Pause Button */}
              <button
                onClick={() => {
                  if (mode === "pomodoro") {
                    if (!pomo.running) requestStart();
                    else pomo.togglePause();
                  } else {
                    if (!stopwatch.running) requestStart();
                    else stopwatch.togglePause();
                  }
                }}
                aria-label={
                  isTimerRunning
                    ? (mode === "pomodoro" ? t("focus.pause") : "Pause")
                    : (mode === "pomodoro" ? t("focus.start") : t("focus.startStopwatch"))
                }
                className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-black shadow-[0_12px_32px_rgba(16,185,129,0.35)] ring-2 ring-emerald-400/40 transition-all hover:scale-105 hover:bg-emerald-400 active:scale-95"
              >
                {isTimerRunning ? <Pause size={24} /> : <Play size={24} className="ml-0.5" />}
              </button>

              {/* Skip / Reset Button */}
              <div className="flex h-12 w-12 items-center justify-center">
                {mode === "pomodoro" && pomo.running && (
                  <button
                    onClick={() => pomo.skip()}
                    aria-label={t("focus.skip")}
                    title={t("focus.skip")}
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-all hover:bg-white/20 hover:scale-105 active:scale-95"
                  >
                    <RotateCcw size={18} />
                  </button>
                )}

                {mode === "stopwatch" && stopwatch.running && (
                  <button
                    onClick={() => stopwatch.reset()}
                    aria-label={t("focus.reset")}
                    title={t("focus.reset")}
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-all hover:bg-white/20 hover:scale-105 active:scale-95"
                  >
                    <RotateCcw size={18} />
                  </button>
                )}
              </div>
            </div>

            {/* Secondary Save & Log Session Pill */}
            {mode === "stopwatch" && (stopwatch.running || stopwatch.seconds > 0) && (
              <button
                onClick={handleStopwatchStop}
                aria-label={t("focusMode.saveSession")}
                className="flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-4 py-1.5 text-xs font-bold text-emerald-300 transition-all hover:bg-emerald-500/30 hover:scale-105 active:scale-95"
              >
                <Square size={13} />
                <span>{t("focusMode.saveSession")}</span>
              </button>
            )}

            {mode === "pomodoro" && (pomo.running || pomo.workSeconds > 0) && (
              <button
                onClick={handlePomodoroStop}
                aria-label={t("focusMode.saveSession")}
                className="flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/20 px-4 py-1.5 text-xs font-bold text-emerald-300 transition-all hover:bg-emerald-500/30 hover:scale-105 active:scale-95"
              >
                <Square size={13} />
                <span>{t("focusMode.saveSession")}</span>
              </button>
            )}
          </div>

          {/* Pomodoro Builtin Presets & Custom Timer */}
          {mode === "pomodoro" && !pomo.running && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {BUILTIN_PRESETS.map((p) => {
                const active = pomo.config.workMin === p.workMin && pomo.config.breakMin === p.breakMin;
                return (
                  <button
                    key={p.label}
                    onClick={() => pomo.applyConfig({ workMin: p.workMin, breakMin: p.breakMin, longBreakMin: p.longBreakMin }, true)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-mono transition-all border",
                      active
                        ? "border-emerald-400 bg-emerald-500/25 text-emerald-300"
                        : "border-white/15 bg-white/5 text-white/70 hover:bg-white/15 hover:text-white"
                    )}
                  >
                    {p.label}
                    <span className="ms-1.5 text-[10px] opacity-70">{t(p.nameKey)}</span>
                  </button>
                );
              })}

              {/* Custom Preset Chip */}
              <button
                onClick={() =>
                  pomo.applyConfig(
                    {
                      workMin: customConfig.workMin,
                      breakMin: customConfig.breakMin,
                      longBreakMin: customConfig.longBreakMin,
                      cyclesBeforeLongBreak: customConfig.cyclesBeforeLongBreak,
                      autoAdvance: customConfig.autoAdvance,
                    },
                    true
                  )
                }
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-mono transition-all border",
                  pomo.config.workMin === customConfig.workMin && pomo.config.breakMin === customConfig.breakMin
                    ? "border-emerald-400 bg-emerald-500/25 text-emerald-300"
                    : "border-white/15 bg-white/5 text-white/70 hover:bg-white/15 hover:text-white"
                )}
              >
                {customConfig.workMin}/{customConfig.breakMin} ({t("focusMode.custom")})
              </button>

              {/* Customize Trigger */}
              <button
                onClick={() => {
                  setTempCustomConfig(customConfig);
                  setShowCustomTimerModal(true);
                }}
                aria-label={t("focusMode.customTimer")}
                title={t("focusMode.customTimer")}
                className="flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border border-white/15 bg-white/5 text-white/80 hover:bg-white/15 hover:text-white transition-all hover:scale-105 active:scale-95"
              >
                <SlidersHorizontal size={12} className="text-emerald-400" />
                <span>{t("focusMode.customTimer")}</span>
              </button>
            </div>
          )}
          </motion.div>
        </div>
      </main>

      {/* ── Bottom Ambient & Audio Dock ── */}
      <footer
        className={cn(
          "absolute bottom-0 inset-x-0 z-20 flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 transition-opacity duration-500",
          isIdle ? "opacity-0 pointer-events-none" : "opacity-100"
        )}
      >
        {/* Active Audio Chip: YouTube Music OR Ambient Sound */}
        {spotify.url && spotify.isPlaying ? (
          <div className="flex items-center gap-2 rounded-full border border-emerald-400/30 bg-black/60 px-4 py-2 text-xs text-white backdrop-blur-xl shadow-lg">
            <Music2 size={14} className="text-emerald-400 shrink-0" />
            <span className="truncate max-w-[150px] sm:max-w-xs">{spotify.title || "YouTube Music"}</span>
            <div className="flex items-center gap-1.5 ml-1">
              <button
                onClick={toggleYtPlay}
                aria-label={t("focus.pause")}
                className="h-6 w-6 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 active:scale-95"
              >
                <Pause size={10} />
              </button>
              <button
                onClick={handleStopYt}
                aria-label={t("focus.stop")}
                className="h-6 w-6 rounded-full bg-white/15 text-white/80 flex items-center justify-center hover:bg-white/25"
              >
                <Square size={10} />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/50 px-4 py-2 text-xs text-white/80 backdrop-blur-xl">
            <button
              onClick={() => setShowSoundMenu(true)}
              className="flex items-center gap-1.5 hover:text-white transition-colors"
            >
              {activeSound === "Silence" ? <VolumeX size={14} /> : <Volume2 size={14} className="text-emerald-400" />}
              <span>{t("focusMode.ambientMixer")}: {t(`soundscape.${activeSound}`)}</span>
            </button>
            {activeSound !== "Silence" && (
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                className="w-16 accent-emerald-400 bg-white/20 rounded h-1 cursor-pointer ml-1"
                aria-label={t("focus.soundVolume")}
              />
            )}
          </div>
        )}

        {/* Shortcuts Hint */}
        <div className="text-center text-[11px] text-white/40 font-mono">
          <span>{t("focusMode.shortcuts")}</span>
        </div>
      </footer>

      {/* ── Start-Session Intention (feature 1) ── */}
      <IntentionGate
        show={showIntention}
        onClose={() => setShowIntention(false)}
        onStart={reallyStart}
        subjects={subjects}
        visibleTasks={visibleTasks}
        selectedSubjectId={selectedSubjectId}
        onSelectSubject={setSelectedSubjectId}
        selectedTaskId={selectedTaskId}
        onSelectTask={setSelectedTaskId}
        goalText={goalText}
        onGoalTextChange={setGoalText}
      />
      {/* ── Cinematic Phase-Complete Screen (feature 4) ── */}
<FocusModals ctx={ctx} />
    </div>);
}
