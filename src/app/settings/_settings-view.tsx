// @ts-nocheck
"use client";
import { useState, useRef, useEffect, useCallback } from "react";

import Link from "next/link";

import { useT } from "@/lib/i18n";

import { InstallAppButton } from "@/components/install-app-button";

import { useAppStore } from "@/lib/store";

import { THEMES } from "@/lib/themes";

import {
  UI_OPACITY_MAX,
  UI_OPACITY_MIN,
  FOCUS_TIMER_OPACITY_DEFAULT,
  FOCUS_TIMER_OPACITY_MAX,
  FOCUS_TIMER_OPACITY_MIN,
} from "@/lib/ui-opacity";

import { LIVE_WALLPAPERS, STATIC_WALLPAPERS } from "@/components/wallpaper-host";

import { Button } from "@/components/ui";

import { cn } from "@/lib/utils";

import { exportAllData, importAllData } from "@/app/actions";

import { SyncPanel } from "@/components/sync-panel";

import { db, uid, deleteWithTombstones, type WallpaperRec } from "@/lib/db";

import { showToast } from "@/components/toast";

import { Download, Upload, Check, AlertTriangle, Sparkles, Trash2, ImageIcon, SlidersHorizontal, Lock, RotateCcw, Info, ShieldCheck, Scale, ChevronRight, Smartphone, Bell } from "lucide-react";

import { NAV_TAB_GROUPS, isNavTabVisible, getMinimalistHiddenTabs } from "@/lib/navigation-tabs";

import { useLiveData } from "@/lib/use-live-data";
import { CURATED_GRADIENTS, LEGAL_LINKS, Toggle, UploadTile } from "./page";

import { loadSampleData } from "@/lib/sample-data";

import { BYOKSettingsCard } from "@/components/byok-settings-card";

import { ProfileEditorCard } from "@/components/profile-editor-card";

import {
  areReviewNotificationsEnabled,
  setReviewNotificationsEnabled,
  getNotificationPermission,
  requestNotificationPermission,
  sendLocalNotification,
} from "@/lib/notifications";

type SettingsViewProps = { ctx: Record<string, any> };

export function SettingsView({ ctx }: SettingsViewProps) {
  const { confirmDeleteUpload, deleteUploadId, exportStatus, fileInputRef, focusTimerOpacity, handleExport, handleLoadSample, handleSendTestNotification, handleToggleNotifications, handleWallpaperFiles, hiddenTabs, importMessage, importStatus, isAr, lang, libraryEmpty, notifPermission, pendingFile, reducedMotion, resetTabsVisibility, reviewNotifEnabled, runImport, sampleLoading, setDeleteUploadId, setFocusTimerOpacity, setHiddenTabs, setImportStatus, setLang, setPendingFile, setReducedMotion, setTargetRetention, setTheme, setUiOpacity, setWallpaper, setWallpaperBlur, setWallpaperGradientConfig, setWallpaperOpacity, setWallpaperRotation, stageImport, subjectCount, t, targetRetention, theme, toggleTabVisibility, uiOpacity, uploads, wallpaperBlur, wallpaperGradientAngle, wallpaperGradientColor1, wallpaperGradientColor2, wallpaperGradientColor3, wallpaperGradientMode, wallpaperId, wallpaperInputRef, wallpaperOpacity, wallpaperRotation, wallpaperType } = ctx;
  const timerOpacityValue = typeof focusTimerOpacity === "number" ? focusTimerOpacity : FOCUS_TIMER_OPACITY_DEFAULT;
  return  (
    <div className="page-gutter mx-auto max-w-5xl space-y-8 pb-16">
      <div className="mb-8 rounded-2xl border border-border bg-surface p-5 md:p-6 shadow-sm">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-primary">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          {t("nav.system")}
        </span>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-fg md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.settings")}</h1>
        <p className="mt-1.5 text-sm text-muted-fg">{t("page.settings.subtitle")}</p>
      </div>

      {/* Student Profile & User ID Card */}
      <ProfileEditorCard />

      {/* Appearance — spec §8: theme picker stays (product identity) but
          lives under a clear section heading with Interface prefs. */}
      <section className="mb-12">
        <h2 className="mb-1 text-lg font-bold tracking-tight text-fg">{t("settings.appearance")}</h2>
        {/* Language (UI + direction): English LTR / العربية RTL */}
        <div className="mb-6 mt-3 rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-muted-fg">{t("settings.language")}</p>
          <div className="inline-flex rounded-full border border-border bg-muted/60 p-1 shadow-inner" role="group" aria-label={t("settings.language")}>
            <button
              onClick={() => setLang("en")}
              aria-pressed={lang === "en"}
              className={`relative flex-1 rounded-full px-5 py-2 text-xs font-bold transition-all ${lang === "en" ? "bg-primary text-on-primary-container shadow-xs" : "text-muted-fg hover:text-fg"}`}
            >{t("settings.english")}</button>
            <button
              onClick={() => setLang("ar")}
              aria-pressed={lang === "ar"}
              className={`relative flex-1 rounded-full px-5 py-2 text-xs font-bold transition-all ${lang === "ar" ? "bg-primary text-on-primary-container shadow-xs" : "text-muted-fg hover:text-fg"}`}
            >
              العربية
            </button>
          </div>
          <p className="mt-2.5 text-xs text-muted-fg">{t("settings.arabicHint")}</p>
          <div className="mt-3.5">
            <InstallAppButton />
          </div>
        </div>
        <p className="mb-4 text-xs text-muted-fg">{t("settings.themeHint")}</p>
        <div className="grid grid-cols-2 gap-4 max-w-md">
          {THEMES.map((th) => {
            const active = theme === th.id;
            return (
              <button
                key={th.id}
                onClick={() => setTheme(th.id)}
                aria-pressed={active}
                aria-label={`Use ${th.nameKey ? t(th.nameKey) : th.name} theme`}
                className={cn(
                  "group flex flex-col gap-3 rounded-2xl border p-3 transition-all",
                  active ? "border-primary ring-2 ring-primary ring-offset-1 ring-offset-bg" : "border-border hover:border-primary"
                )}
                style={{ background: th.bg }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="h-8 w-8 rounded-full border"
                    style={{ background: th.accent, borderColor: th.fg }}
                  />
                  {active && (
                    <Check
                      className="h-4 w-4 shrink-0"
                      strokeWidth={3}
                      aria-hidden
                      style={{ color: th.fg }}
                    />
                  )}
                </div>
                <span
                  className="text-xs font-bold uppercase tracking-widest"
                  style={{ color: th.fg }}
                >
                  {th.nameKey ? t(th.nameKey) : th.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Wallpapers (Optional: Live, Static, Gradient, Custom) */}
      <section className="mb-12">
        <div className="mb-4">
          <h2 className="text-lg font-bold tracking-tight text-fg">{t("settings.wallpapers")}</h2>
          <p className="mt-1 text-xs text-muted-fg">{t("settings.wallpapersHint")}</p>
        </div>

        <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-sm">
          {/* Wallpaper Type Switcher */}
          <div className="flex flex-wrap gap-2">
            {[
              { type: "none" as const, label: t("settings.wpNone") },
              { type: "live" as const, label: t("settings.wpLive") },
              { type: "static" as const, label: t("settings.wpStatic") },
              { type: "gradient" as const, label: t("settings.wpGradient") },
              { type: "custom" as const, label: t("settings.wpCustom") },
              { type: "upload" as const, label: t("settings.wpUpload") },
            ].map((tab) => {
              const active = wallpaperType === tab.type;
              return (
                <button
                  key={tab.type}
                  onClick={() => setWallpaper(tab.type, tab.type === "live" ? "knowledge-flow" : tab.type === "static" ? "bg-01" : tab.type === "gradient" ? "ruvren-flow" : wallpaperId)}
                  className={cn(
                    "rounded-xl px-4 py-2 text-xs font-bold transition-all",
                    active
                      ? "bg-primary text-on-primary-container shadow-xs"
                      : "border border-border bg-muted/60 text-muted-fg hover:border-primary/50 hover:text-fg"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Live Wallpapers — locally drawn canvas presets, no network */}
          {wallpaperType === "live" && (
            <div className="space-y-5">
              {/* Canvas Presets */}
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpCanvasAnimations")}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {LIVE_WALLPAPERS.map((wp) => {
                    const active = wallpaperId === wp.id;
                    return (
                      <button
                        key={wp.id}
                        onClick={() => setWallpaper("live", wp.id)}
                        className={cn(
                          "flex flex-col gap-2 rounded-xl border p-3 text-start transition-all",
                          active ? "border-primary bg-primary-container/15 ring-2 ring-primary" : "border-border bg-bg hover:border-primary"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <Sparkles size={16} className={active ? "text-primary" : "text-muted-fg"} />
                          {active && <Check size={14} className="text-primary" />}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-fg">{t.dynamic(`wallpaper.${wp.id}.name`) || wp.name}</p>
                          <p className="text-[10px] text-muted-fg">{t.dynamic(`wallpaper.${wp.id}.desc`) || wp.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Bundled backgrounds — local files in /public/bgs, no network call */}
          {wallpaperType === "static" && (
            <div className="space-y-4">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                {t("settings.wpBackgroundsCount", { n: STATIC_WALLPAPERS.length }) || `${STATIC_WALLPAPERS.length} Backgrounds`}
              </p>
              <div className="max-h-[60vh] overflow-y-auto pr-1">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {STATIC_WALLPAPERS.map((item) => {
                    const active = wallpaperId === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setWallpaper("static", item.id)}
                        className={cn(
                          "group relative h-28 overflow-hidden rounded-xl border text-start transition-all",
                          active ? "border-primary ring-2 ring-primary" : "border-border hover:border-primary"
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.src} alt="" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-80" />
                        <span className="absolute bottom-1.5 left-2 max-w-[85%] truncate text-[10px] font-bold text-white drop-shadow">{item.name}</span>
                        {active && (
                          <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary-container text-on-primary-container shadow">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Gradient Wallpapers — Curated presets + Custom Gradient builder */}
          {wallpaperType === "gradient" && (
            <div className="space-y-6">
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpGradientPresets")}</p>
                <div className="grid grid-cols-2 gap-4 max-w-md">
                  {CURATED_GRADIENTS.map((g) => {
                    const active = wallpaperId === g.id;
                    const stops = [g.color1, g.color3, g.color2].filter(Boolean).join(", ");
                    const bgStyle = g.mode === "radial"
                      ? `radial-gradient(circle, ${stops})`
                      : g.mode === "conic"
                      ? `conic-gradient(from ${g.angle}deg, ${stops})`
                      : `linear-gradient(${g.angle}deg, ${stops})`;
                    return (
                      <button
                        key={g.id}
                        onClick={() => {
                          setWallpaper("gradient", g.id);
                          setWallpaperGradientConfig({ mode: g.mode, color1: g.color1, color2: g.color2, color3: g.color3, angle: g.angle });
                        }}
                        className={cn(
                          "group flex h-24 flex-col justify-between overflow-hidden rounded-xl border p-3 text-start transition-all",
                          active ? "border-primary ring-2 ring-primary" : "border-border hover:border-primary"
                        )}
                        style={{ background: bgStyle }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="rounded bg-black/40 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white backdrop-blur">{g.mode}</span>
                          {/* The preview paints a FIXED dark gradient, so this ink is
                              literally white — text-white maps to --color-fg and went
                              dark-on-dark on the light themes. */}
                          {active && <Check size={14} className="text-[#FFFFFF] drop-shadow" />}
                        </div>
                        <span className="text-xs font-bold text-[#FFFFFF] drop-shadow">{t.dynamic(`gradient.${g.id}`) || g.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Gradient Generator */}
              <div className="space-y-4 rounded-xl border border-border bg-muted/40 p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpGradientCustom")}</p>
                
                {/* Gradient Mode Selector */}
                <div>
                  <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpGradientMode")}</label>
                  <div className="flex flex-wrap gap-2">
                    {(["linear", "radial", "conic"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setWallpaperGradientConfig({ mode: m })}
                        className={cn(
                          "rounded-lg px-3.5 py-1.5 text-xs font-bold capitalize transition-all",
                          wallpaperGradientMode === m ? "bg-primary text-on-primary-container shadow-xs" : "border border-border bg-surface text-muted-fg hover:text-fg"
                        )}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Inputs */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpGradientColor1")}</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={wallpaperGradientColor1}
                        onChange={(e) => setWallpaperGradientConfig({ color1: e.target.value })}
                        className="h-9 w-12 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
                      />
                      <input
                        type="text"
                        value={wallpaperGradientColor1}
                        onChange={(e) => setWallpaperGradientConfig({ color1: e.target.value })}
                        className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-xs uppercase text-fg focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpGradientColor2")}</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={wallpaperGradientColor2}
                        onChange={(e) => setWallpaperGradientConfig({ color2: e.target.value })}
                        className="h-9 w-12 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
                      />
                      <input
                        type="text"
                        value={wallpaperGradientColor2}
                        onChange={(e) => setWallpaperGradientConfig({ color2: e.target.value })}
                        className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-xs uppercase text-fg focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpGradientColor3")}</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={wallpaperGradientColor3 || "#000000"}
                        onChange={(e) => setWallpaperGradientConfig({ color3: e.target.value })}
                        className="h-9 w-12 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
                      />
                      <input
                        type="text"
                        value={wallpaperGradientColor3}
                        onChange={(e) => setWallpaperGradientConfig({ color3: e.target.value })}
                        placeholder="Optional"
                        className="h-9 w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-xs uppercase text-fg focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Angle Slider */}
                {wallpaperGradientMode !== "radial" && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold text-fg">
                      <span>{t("settings.wpGradientAngle")}</span>
                      <span>{wallpaperGradientAngle}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={wallpaperGradientAngle}
                      onChange={(e) => setWallpaperGradientConfig({ angle: parseInt(e.target.value, 10) })}
                      className="h-1.5 w-full accent-[var(--color-accent)]"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Uploaded Wallpapers — stored locally in IndexedDB */}
          {wallpaperType === "upload" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("settings.wpUploadGrid")}</p>
                <Button variant="primary" onClick={() => wallpaperInputRef.current?.click()}>
                  <Upload size={14} /> {t("settings.wpUploadAdd")}
                </Button>
              </div>

              {uploads.length === 0 ? (
                <button
                  onClick={() => wallpaperInputRef.current?.click()}
                  className="flex h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border text-muted-fg transition-colors hover:border-primary hover:text-fg"
                >
                  <ImageIcon size={22} />
                  <span className="text-xs font-bold">{t("settings.wpUploadEmpty")}</span>
                  <span className="text-[10px]">{t("settings.wpUploadEmptyHint")}</span>
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <button
                    onClick={() => wallpaperInputRef.current?.click()}
                    className="flex h-28 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border text-muted-fg transition-colors hover:border-primary hover:text-fg"
                  >
                    <Upload size={16} />
                    <span className="text-[10px] font-bold">{t("settings.wpUploadAdd")}</span>
                  </button>
                  {uploads.map((rec) => (
                    <UploadTile
                      key={rec.id}
                      rec={rec}
                      active={wallpaperId === rec.id}
                      onSelect={() => setWallpaper("upload", rec.id)}
                      onDelete={() => setDeleteUploadId(rec.id)}
                    />
                  ))}
                </div>
              )}

              {deleteUploadId && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3">
                  <span className="text-xs font-semibold text-danger">{t("settings.wpUploadDeleteConfirm")}</span>
                  <div className="flex shrink-0 gap-2">
                    <Button variant="ghost" onClick={() => setDeleteUploadId(null)}>{t("common.cancel")}</Button>
                    <Button variant="danger" onClick={() => confirmDeleteUpload(deleteUploadId)}>{t("common.delete")}</Button>
                  </div>
                </div>
              )}

              <input
                ref={wallpaperInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                multiple
                className="hidden"
                onChange={(e) => handleWallpaperFiles(e.target.files)}
              />
            </div>
          )}

          {/* Custom URL Input */}
          {wallpaperType === "custom" && (
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">
                {isAr ? "رابط مخصص لصورة أو فيديو الخلفية" : "Custom Wallpaper Image or Video URL"}
              </label>
              <input
                type="url"
                value={wallpaperId}
                onChange={(e) => setWallpaper("custom", e.target.value)}
                placeholder={isAr ? "الصق رابط صورة أو GIF أو فيديو (مثال: https://...)" : "Paste image/GIF/video URL (e.g. https://...)"}
                className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-xs text-fg placeholder:text-muted-fg focus:border-primary focus:outline-none"
              />
            </div>
          )}

          {/* Adjustments: Opacity & Blur Sliders */}
          {wallpaperType !== "none" && (
            <div className="space-y-4 border-t border-border pt-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-fg">
                    <span>{t("settings.wpOpacity")}</span>
                    <span>{Math.round(wallpaperOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={wallpaperOpacity}
                    onChange={(e) => setWallpaperOpacity(parseFloat(e.target.value))}
                    className="h-1.5 w-full accent-[var(--color-accent)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-fg">
                    <span>{t("settings.wpBlur")}</span>
                    <span>{wallpaperBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={wallpaperBlur}
                    onChange={(e) => setWallpaperBlur(parseInt(e.target.value, 10))}
                    className="h-1.5 w-full accent-[var(--color-accent)]"
                  />
                </div>
              </div>

              {/* Rotation — quarter turns only; the layer swaps w/h so the
                  turned image still covers the screen. Hidden for "live": the
                  canvases fill their frame themselves and turning them would
                  just clip corners for no visual gain. */}
              {wallpaperType !== "live" && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-fg">
                    <span>{t("settings.wpRotation")}</span>
                    <span>{wallpaperRotation}°</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[0, 90, 180, 270].map((deg) => {
                      const active = wallpaperRotation === deg;
                      return (
                        <button
                          key={deg}
                          onClick={() => setWallpaperRotation(deg)}
                          aria-pressed={active}
                          className={cn(
                            "h-8 rounded-lg border text-xs font-bold transition-colors",
                            active
                              ? "border-primary bg-primary text-on-primary-container"
                              : "border-border bg-muted/60 text-muted-fg hover:border-primary hover:text-fg"
                          )}
                        >
                          {deg}°
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Study Settings — the FSRS scheduler's user-facing knobs */}
      <section className="mt-12 max-w-2xl space-y-3">
        <h2 className="mb-4 text-lg font-bold tracking-tight text-fg">{t("settings.study.title")}</h2>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <div className="flex justify-between text-xs font-semibold text-fg">
            <span>{t("settings.study.retention")}</span>
            <span className="font-mono">{Math.round(targetRetention * 100)}%</span>
          </div>
          <p className="mt-1 text-xs text-muted-fg">{t("settings.study.retentionHint")}</p>
          <input
            type="range"
            min={0.8}
            max={0.95}
            step={0.01}
            value={targetRetention}
            onChange={(e) => setTargetRetention(parseFloat(e.target.value))}
            aria-label={t("settings.study.retention")}
            className="mt-3 h-1.5 w-full accent-[var(--color-accent)]"
          />
          <div className="mt-2 flex justify-between text-[10px] uppercase tracking-widest text-muted-fg/70">
            <span>{t("settings.study.retentionLow")}</span>
            <span>{t("settings.study.retentionHigh")}</span>
          </div>
        </div>
      </section>

      {/* Interface — preferences under Appearance per spec IA */}
      <section className="max-w-2xl space-y-3">
        <h2 className="mb-4 text-lg font-bold tracking-tight text-fg">{t("settings.interface")}</h2>
        {/* Interface opacity — how far the app's surfaces step back for the
            wallpaper. Not gated on wallpaperType: it is a general appearance
            preference, and hiding it until a wallpaper exists would make it
            undiscoverable. */}
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <div className="flex justify-between text-xs font-semibold text-fg">
            <span>{t("settings.uiOpacity")}</span>
            <span>{Math.round(uiOpacity * 100)}%</span>
          </div>
          <p className="mt-1 text-xs text-muted-fg">{t("settings.uiOpacityHint")}</p>
          <input
            type="range"
            min={UI_OPACITY_MIN}
            max={UI_OPACITY_MAX}
            step={0.05}
            value={uiOpacity}
            onChange={(e) => setUiOpacity(parseFloat(e.target.value))}
            aria-label={t("settings.uiOpacity")}
            className="mt-3 h-1.5 w-full accent-[var(--color-accent)]"
          />
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-fg">
            <span>{t("settings.focusTimerOpacity")}</span>
            <div className="flex items-center gap-2">
              {Math.abs(timerOpacityValue - FOCUS_TIMER_OPACITY_DEFAULT) > 0.001 && (
                <button
                  type="button"
                  onClick={() => setFocusTimerOpacity(FOCUS_TIMER_OPACITY_DEFAULT)}
                  className="rounded-md border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-fg hover:text-fg transition-colors"
                >
                  {t("focusMode.resetOpacity")}
                </button>
              )}
              <span>{Math.round(timerOpacityValue * 100)}%</span>
            </div>
          </div>
          <p className="mt-1 text-xs text-muted-fg">{t("settings.focusTimerOpacityHint")}</p>
          <input
            type="range"
            min={FOCUS_TIMER_OPACITY_MIN}
            max={FOCUS_TIMER_OPACITY_MAX}
            step={0.05}
            value={timerOpacityValue}
            onChange={(e) => setFocusTimerOpacity(parseFloat(e.target.value))}
            aria-label={t("settings.focusTimerOpacity")}
            className="mt-3 h-1.5 w-full accent-[var(--color-accent)]"
          />
        </div>
        <Toggle
          label={t("settings.reducedMotion")}
          description={t("settings.reducedMotionHint")}
          checked={reducedMotion}
          onChange={setReducedMotion}
        />
      </section>

      {/* Notifications & Reminders */}
      <section className="mt-12 max-w-2xl space-y-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-fg flex items-center gap-2">
            <Bell size={18} className="text-primary" />
            <span>{lang === "ar" ? "الإشعارات ومواعيد المراجعة" : "Notifications & Reminders"}</span>
          </h2>
          <p className="mt-1 text-xs text-muted-fg">
            {lang === "ar"
              ? "استقبال تنبيهات سطح المكتب والمتصفح الفورية عند حلول موعد المراجعة للبطاقات أو اقتراب الامتحانات"
              : "Deliver instant desktop and browser notifications with sound alerts when study reviews or exams are due"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold tracking-tight text-fg">
                {lang === "ar" ? "إشعارات مواعيد المراجعة والاستذكار" : "Review & Study Reminders"}
              </p>
              <p className="mt-1 text-xs text-muted-fg">
                {lang === "ar"
                  ? "يطلب إذن المتصفح تلقائياً عند التشغيل لتنبيهك فور استحقاق مراجعة أي بطاقات أو مهام"
                  : "Prompts for browser notification permission to alert you when flashcards or tasks are due"}
              </p>
            </div>
            <button
              role="switch"
              aria-checked={reviewNotifEnabled}
              onClick={() => handleToggleNotifications(!reviewNotifEnabled)}
              className={cn(
                "relative h-6 w-11 shrink-0 rounded-full border transition-colors",
                reviewNotifEnabled ? "border-primary bg-primary" : "border-border bg-muted"
              )}
            >
              <span
                className={cn(
                  "absolute top-0.5 h-4 w-4 rounded-full transition-all bg-white shadow-sm",
                  reviewNotifEnabled ? "start-[22px]" : "start-0.5"
                )}
              />
            </button>
          </div>

          {/* Dynamic Status / Action Banner */}
          {notifPermission === "granted" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/10 p-3">
              <div className="flex items-center gap-2 text-xs font-medium text-success">
                <Check size={15} />
                <span>
                  {lang === "ar"
                    ? "الإشعارات مفعلة ومصرح بها في المتصفح"
                    : "Notifications are active and permitted in this browser"}
                </span>
              </div>
              <Button
                variant="secondary"
                onClick={handleSendTestNotification}
                className="py-1 px-3 text-xs flex items-center gap-1.5"
              >
                <Bell size={13} />
                <span>{lang === "ar" ? "إرسال إشعار تجريبي" : "Send Test Notification"}</span>
              </Button>
            </div>
          )}

          {notifPermission === "default" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 p-3">
              <span className="text-xs text-primary font-medium">
                {lang === "ar"
                  ? "اضغط لتفعيل الإشعارات ومنح الإذن في المتصفح"
                  : "Click to grant notification permission in your browser"}
              </span>
              <Button
                variant="primary"
                onClick={() => handleToggleNotifications(true)}
                className="py-1 px-3 text-xs flex items-center gap-1.5"
              >
                <Bell size={13} />
                <span>{lang === "ar" ? "منح الإذن وتفعيل" : "Grant & Enable"}</span>
              </Button>
            </div>
          )}

          {notifPermission === "denied" && (
            <div className="rounded-xl border border-danger/30 bg-danger/10 p-3.5 space-y-1 text-xs text-danger">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle size={15} />
                <span>
                  {lang === "ar"
                    ? "الإشعارات محظورة في إعدادات هذا المتصفح"
                    : "Notifications are blocked in your browser settings"}
                </span>
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {lang === "ar"
                  ? "لتشغيلها: اضغط على أيقونة الإعدادات أو القفل (🔒) بجوار رابط الموقع في شريط عنوان المتصفح، ثم اختر 'سماح' (Allow) للإشعارات."
                  : "To unblock: Click the tune or lock (🔒) icon next to the URL in your browser address bar and set Notifications to 'Allow'."}
              </p>
            </div>
          )}

          {notifPermission === "unsupported" && (
            <div className="rounded-xl border border-muted bg-surface/50 p-3 text-xs text-muted-fg">
              {lang === "ar"
                ? "هذا المتصفح لا يدعم واجهة إشعارات الويب."
                : "This browser does not support Web Notifications."}
            </div>
          )}
        </div>
      </section>

      {/* AI BYOK (Bring Your Own Key) Settings */}
      <section id="ai" className="mt-12 max-w-2xl scroll-mt-20">
        <BYOKSettingsCard />
      </section>

      {/* Navigation & Tabs Customization */}
      <section className="mt-12 max-w-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-fg flex items-center gap-2">
              <SlidersHorizontal size={18} className="text-primary" />
              <span>{t("nav.customizeTabs")}</span>
            </h2>
            <p className="mt-1 text-xs text-muted-fg">{t("nav.customizeTabsSubtitle")}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => resetTabsVisibility()}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:bg-muted"
            >
              <RotateCcw size={12} />
              <span>{t("nav.resetTabs")}</span>
            </button>
            <button
              onClick={() => setHiddenTabs(getMinimalistHiddenTabs())}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-fg transition-colors hover:bg-muted"
            >
              <Sparkles size={12} className="text-amber-500" />
              <span>{t("nav.minimalPreset")}</span>
            </button>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-sm">
          {NAV_TAB_GROUPS.map((group) => (
            <div key={group.headingKey} className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-fg/70">
                {t(group.headingKey)}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {group.items.map((tab) => {
                  const Icon = tab.icon;
                  const isLocked = Boolean(tab.locked);
                  const isVisible = isNavTabVisible(tab.id, hiddenTabs);

                  return (
                    <div
                      key={tab.id}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-all shadow-xs",
                        isVisible
                          ? "border-border bg-surface hover:border-primary/40"
                          : "border-border/80 bg-muted/30 hover:border-border"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors shadow-xs",
                            isVisible
                              ? "border-primary/30 bg-primary/10 text-primary"
                              : "border-border bg-surface text-muted-fg"
                          )}
                        >
                          <Icon size={17} />
                        </div>
                        <div className="min-w-0">
                          <span className={cn(
                            "block text-xs font-bold truncate transition-colors",
                            isVisible ? "text-fg" : "text-fg/80"
                          )}>
                            {t(tab.labelKey)}
                          </span>
                          <span className="block text-[11px] text-muted-fg truncate mt-0.5">
                            {t(tab.descKey)}
                          </span>
                        </div>
                      </div>

                      {isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 border border-primary/20 px-2 py-0.5 text-[10px] font-bold text-primary shrink-0">
                          <Lock size={10} />
                          {t("nav.tabLocked")}
                        </span>
                      ) : (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isVisible}
                          aria-label={`${t(tab.labelKey)}: ${isVisible ? t("nav.hideTab") : t("nav.showTab")}`}
                          onClick={() => toggleTabVisibility(tab.id)}
                          className={cn(
                            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary/20",
                            isVisible
                              ? "bg-primary"
                              : "bg-muted-fg/25 dark:bg-muted-fg/20 hover:bg-muted-fg/35 border border-border/50"
                          )}
                        >
                          <span
                            className={cn(
                              "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out",
                              isVisible ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0 rtl:translate-x-0"
                            )}
                          />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Data — spec §8: clear, calm, destructive-safe */}
      <section className="mt-12 max-w-2xl space-y-4">
        <h2 className="mb-4 text-lg font-bold tracking-tight text-fg">{t("settings.data")}</h2>
        <div className="space-y-3">
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold tracking-tight text-fg">{t("settings.exportData")}</p>
                <p className="mt-1 text-xs text-muted-fg">{t("settings.exportDataHint")}</p>
              </div>
              <Button size="sm" onClick={handleExport} disabled={exportStatus === "exporting"}>
                <Download size={14} />
                {exportStatus === "exporting" ? t("settings.exporting") : t("settings.exportDataBtn")}
              </Button>
            </div>
          </div>
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold tracking-tight text-fg">{t("settings.importBackup")}</p>
                <p className="mt-1 text-xs text-muted-fg">{t("settings.importBackupHint")}</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={importStatus === "importing"}>
                <Upload size={14} />
                {importStatus === "importing" ? t("settings.importing") : t("settings.importDataBtn")}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) stageImport(file);
                  e.target.value = "";
                }}
              />
            </div>
            {importStatus === "confirm" && pendingFile && (
              <div
                role="alertdialog"
                aria-label="Confirm import"
                className="mt-3 border border-warning/40 bg-tertiary/10 p-4 rounded-xl"
              >
                <p className="text-sm font-bold tracking-tight text-fg">{t("settings.importConfirm")}</p>
                <p className="mt-1 text-xs text-muted-fg">
                  {t("settings.importConfirmHint")} {pendingFile.name}
                </p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="danger" onClick={runImport}>
                    <Upload size={14} />
                    {t("settings.importBackup")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setImportStatus("idle");
                      setPendingFile(null);
                    }}
                  >
                    {t("common.cancel")}
                  </Button>
                </div>
              </div>
            )}
            {importStatus === "success" && (
              <div className="mt-3 flex items-center gap-2 border border-success/40 bg-success/10 p-3 text-xs font-bold uppercase tracking-widest text-success rounded-xl">
                <Check size={14} /> {importMessage}
              </div>
            )}
            {importStatus === "error" && (
              <div className="mt-3 flex items-center gap-2 border border-danger/40 bg-danger/10 p-3 text-xs font-bold uppercase tracking-widest text-danger rounded-xl">
                <AlertTriangle size={14} /> {importMessage}
              </div>
            )}
          </div>
          {/* Re-entry path: after the library is deleted there was no way back
              to the starter deck. Button appears only while the library is
              empty; once subjects exist the card explains why instead. */}
          <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold tracking-tight text-fg">{t("settings.sampleTitle")}</p>
                <p className="mt-1 text-xs text-muted-fg">
                  {libraryEmpty || subjectCount === undefined
                    ? t("settings.sampleHint")
                    : t("settings.sampleBlocked")}
                </p>
              </div>
              {libraryEmpty && (
                <Button size="sm" variant="secondary" onClick={handleLoadSample} disabled={sampleLoading}>
                  <Sparkles size={14} />
                  {sampleLoading ? t("settings.sampleLoading") : t("settings.sampleBtn")}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Devices — the sync foundation (§19): identity, tombstones, LAN
          background loop, and air-gap QR sync (zero servers, zero network).
          Separate from Data (backup/restore) because the two do different
          jobs: a backup replaces, a device merge reconciles. */}
      <SyncPanel />

      {/* Android Mobile App (APK) Download Card */}
      <section className="mt-12 max-w-2xl space-y-4">
        <h2 className="text-lg font-bold tracking-tight text-fg">
          {isAr ? "تطبيق أندرويد المستقل (APK)" : "Android Standalone App (APK)"}
        </h2>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                  <Smartphone size={18} />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-fg">Ruvren Android App</p>
                    <span className="rounded-md bg-secondary/15 px-2 py-0.5 text-[10px] font-bold text-secondary uppercase">
                      v1.0.0
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-fg font-mono">3.8 MB • TWA Fullscreen</p>
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-fg leading-relaxed">
                {isAr
                  ? "تطبيق كامل يدعم وضع ملء الشاشة بدون شريط المتصفح، مع شريط حالة متناسق مع الثيم ومزامنة لحظية ودعم الكاميرا لمسح الـ QR."
                  : "Native TWA wrapper with edge-to-edge full screen, zero URL bar, camera QR sync, and real-time theme matching."}
              </p>
            </div>
            <a
              href="/ruvren.apk"
              download="ruvren.apk"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-on-primary-container hover:opacity-90 active:scale-95 transition-all shadow-sm shrink-0 self-start sm:self-center"
            >
              <Download size={15} />
              <span>{isAr ? "تحميل ملف APK" : "Download APK"}</span>
            </a>
          </div>
        </div>
      </section>

      {/* About & Legal: the legitimacy links a first-time visitor looks for
          before trusting the app with their notes. */}
      <section className="mb-12">
        <h2 className="mb-1 text-lg font-bold tracking-tight text-fg">
          {t("settings.legalTitle")}
        </h2>
        <p className="mb-4 text-xs text-muted-fg">{t("settings.legalHint")}</p>
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          {LEGAL_LINKS.map(({ href, labelKey, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-muted/50"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon size={15} aria-hidden />
                </span>
                <span className="text-sm font-semibold tracking-tight text-fg">{t(labelKey)}</span>
              </span>
              <ChevronRight size={15} aria-hidden className="rtl-flip shrink-0 text-muted-fg" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
