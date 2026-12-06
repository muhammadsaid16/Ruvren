"use client";
import { SettingsView } from "./_settings-view";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { InstallAppButton } from "@/components/install-app-button";
import { useAppStore } from "@/lib/store";
import { THEMES } from "@/lib/themes";
import { UI_OPACITY_MAX, UI_OPACITY_MIN } from "@/lib/ui-opacity";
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

export const CURATED_GRADIENTS = [
  { id: "ruvren-flow", name: "Ruvren Flow", mode: "linear" as const, color1: "#0A84FF", color2: "#0B1220", color3: "#4edea3", angle: 135 },
  { id: "sunset-glow", name: "Sunset Glow", mode: "linear" as const, color1: "#ff5451", color2: "#0B1220", color3: "#9333ea", angle: 135 },
  { id: "cosmic-aurora", name: "Cosmic Aurora", mode: "radial" as const, color1: "#7cbcff", color2: "#0B1220", color3: "#1E293B", angle: 0 },
  { id: "emerald-pulse", name: "Emerald Pulse", mode: "linear" as const, color1: "#00a572", color2: "#0B1220", color3: "#7cbcff", angle: 160 },
  { id: "cyber-twilight", name: "Cyber Twilight", mode: "conic" as const, color1: "#93000a", color2: "#0B1220", color3: "#0A84FF", angle: 45 },
  { id: "paper-warmth", name: "Paper Warmth", mode: "linear" as const, color1: "#FAF7F2", color2: "#9A3412", color3: "#F1EADD", angle: 135 },
];

export function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-5 text-start transition-all hover:border-primary/50 shadow-sm"
    >
      <div>
        <p className="text-sm font-bold tracking-tight text-fg">{label}</p>
        <p className="mt-1 text-xs text-muted-fg">{description}</p>
      </div>
      <span
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full border transition-colors",
          checked ? "border-primary bg-primary" : "border-border bg-muted"
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full transition-all bg-white shadow-sm",
            checked ? "start-[22px]" : "start-0.5"
          )}
        />
      </span>
    </button>
  );
}

/**
 * Thumbnail for one user-uploaded wallpaper. The blob can't be used as an
 * <img> src directly, so an object URL is created on mount and revoked on
 * unmount — never persisted to the DOM longer than the tile lives.
 */
export function UploadTile({ rec, active, onSelect, onDelete }: {
  rec: WallpaperRec;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  // Lazy useState initializer creates the object URL during the first render
  // (no setState-in-effect cascade); the returned teardown revokes it.
  const [url] = useState(() => URL.createObjectURL(rec.blob));
  useEffect(() => {
    return () => URL.revokeObjectURL(url);
  }, [url]);

  return (
    <div className={cn(
      "group relative h-28 overflow-hidden rounded-xl border transition-all",
      active ? "border-primary ring-2 ring-primary" : "border-border hover:border-primary"
    )}>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={rec.name} className="h-full w-full cursor-pointer object-cover" onClick={onSelect} />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-80" />
      <span className="pointer-events-none absolute bottom-1.5 left-2 max-w-[75%] truncate text-[10px] font-bold text-white drop-shadow">{rec.name}</span>
      {active && (
        <span className="pointer-events-none absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary-container text-on-primary-container shadow">
          <Check size={12} strokeWidth={3} />
        </span>
      )}
      <button
        onClick={onDelete}
        aria-label={`${rec.name} delete`}
        className="absolute right-1.5 bottom-1.5 rounded-lg bg-black/50 p-1.5 text-white opacity-0 transition-opacity hover:bg-danger group-hover:opacity-100"
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}

// About & Legal destinations, shared by the settings section; the labels
// are the same i18n keys the sidebar footer uses so a link keeps one name.
export const LEGAL_LINKS = [
  { href: "/about", labelKey: "legal.about", icon: Info },
  { href: "/privacy", labelKey: "legal.privacy", icon: ShieldCheck },
  { href: "/terms", labelKey: "legal.terms", icon: Scale },
] as const;

export default function SettingsPage() {
  const t = useT();
  const theme = useAppStore((s) => s.theme);
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const setLang = useAppStore((s) => s.setLang);
  const setTheme = useAppStore((s) => s.setTheme);
  const wallpaperType = useAppStore((s) => s.wallpaperType);
  const wallpaperId = useAppStore((s) => s.wallpaperId);
  const wallpaperOpacity = useAppStore((s) => s.wallpaperOpacity);
  const wallpaperBlur = useAppStore((s) => s.wallpaperBlur);
  const wallpaperRotation = useAppStore((s) => s.wallpaperRotation);
  const setWallpaper = useAppStore((s) => s.setWallpaper);
  const setWallpaperOpacity = useAppStore((s) => s.setWallpaperOpacity);
  const setWallpaperRotation = useAppStore((s) => s.setWallpaperRotation);
  const setWallpaperBlur = useAppStore((s) => s.setWallpaperBlur);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const setReducedMotion = useAppStore((s) => s.setReducedMotion);
  const uiOpacity = useAppStore((s) => s.uiOpacity);
  const setUiOpacity = useAppStore((s) => s.setUiOpacity);
  const focusTimerOpacity = useAppStore((s) => s.focusTimerOpacity);
  const setFocusTimerOpacity = useAppStore((s) => s.setFocusTimerOpacity);
  const targetRetention = useAppStore((s) => s.targetRetention);
  const setTargetRetention = useAppStore((s) => s.setTargetRetention);
  const hiddenTabs = useAppStore((s) => s.hiddenTabs);
  const toggleTabVisibility = useAppStore((s) => s.toggleTabVisibility);
  const resetTabsVisibility = useAppStore((s) => s.resetTabsVisibility);
  const setHiddenTabs = useAppStore((s) => s.setHiddenTabs);
  const [exportStatus, setExportStatus] = useState<"idle" | "exporting">("idle");
  const [importStatus, setImportStatus] = useState<"idle" | "importing" | "confirm" | "success" | "error">("idle");
  const [importMessage, setImportMessage] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [notifPermission, setNotifPermission] = useState<"default" | "granted" | "denied" | "unsupported" | null>(null);
  const [reviewNotifEnabled, setReviewNotifEnabled] = useState(false);

  useEffect(() => {
    // Browser permission and persisted preferences are unavailable during SSR.
    // Read them after hydration and when returning from browser settings.
    const refreshPermission = () => {
      const permission = getNotificationPermission();
      setNotifPermission(permission);
      setReviewNotifEnabled(areReviewNotificationsEnabled() && permission === "granted");
    };
    const frame = requestAnimationFrame(refreshPermission);
    window.addEventListener("focus", refreshPermission);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("focus", refreshPermission);
    };
  }, []);

  const handleToggleNotifications = async (enable: boolean) => {
    if (enable) {
      if (notifPermission !== "granted") {
        const perm = await requestNotificationPermission();
        setNotifPermission(perm);
        if (perm === "granted") {
          setReviewNotifEnabled(true);
          setReviewNotificationsEnabled(true);
          showToast(
            lang === "ar"
              ? "تم منح الإذن وتفعيل الإشعارات بنجاح!"
              : "Permission granted and notifications enabled!",
            "success"
          );
          sendLocalNotification({
            title: lang === "ar" ? "رُفرن: الإشعارات مفعلة 🔔" : "Ruvren: Notifications Active 🔔",
            body:
              lang === "ar"
                ? "ستصلك تنبيهات فورية عند حلول موعد المراجعة للاستذكار والمحافظة على استقرار الذاكرة."
                : "You will receive timely reminders when your cards are due for spaced repetition review.",
            tag: "welcome_test",
            bypassCooldown: true,
            href: "/review",
            playSound: true,
          });
        } else if (perm === "denied") {
          setReviewNotifEnabled(false);
          setReviewNotificationsEnabled(false);
          showToast(
            lang === "ar"
              ? "الإشعارات محظورة في إعدادات المتصفح لهذا الموقع."
              : "Notifications are blocked in your browser settings for this site.",
            "warning"
          );
        } else {
          setReviewNotifEnabled(false);
          setReviewNotificationsEnabled(false);
        }
      } else {
        setReviewNotifEnabled(true);
        setReviewNotificationsEnabled(true);
        showToast(
          lang === "ar" ? "تم تفعيل إشعارات المراجعة." : "Review notifications enabled.",
          "success"
        );
      }
    } else {
      setReviewNotifEnabled(false);
      setReviewNotificationsEnabled(false);
      showToast(
        lang === "ar" ? "تم إيقاف إشعارات المراجعة." : "Review notifications disabled.",
        "info"
      );
    }
  };

  const handleSendTestNotification = () => {
    const sent = sendLocalNotification({
      title: lang === "ar" ? "إشعار تجريبي من رُفرن 🔔" : "Test Notification from Ruvren 🔔",
      body:
        lang === "ar"
          ? "الإشعارات تعمل بشكل ممتاز على جهازك! ستصلك تنبيهات المراجعة في أوقاتها المحددة."
          : "Notifications are working properly on your device! You will receive study reminders on time.",
      tag: "manual_test_" + Date.now(),
      bypassCooldown: true,
      href: "/review",
      playSound: true,
    });
    if (sent) {
      showToast(lang === "ar" ? "تم إرسال إشعار تجريبي إلى جهازك!" : "Test notification sent!", "success");
    } else {
      showToast(
        lang === "ar"
          ? "تعذر إرسال الإشعار. تأكد من تفعيل إذن الإشعارات للمتصفح ونظام التشغيل."
          : "Could not send notification. Ensure permissions are granted.",
        "warning"
      );
    }
  };

  // ── User-uploaded wallpapers ────────────────────────────────
  const [uploads, setUploads] = useState<WallpaperRec[]>([]);
  const [deleteUploadId, setDeleteUploadId] = useState<string | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    db.wallpapers.orderBy("createdAt").toArray()
      .then((rows) => { if (alive) setUploads(rows); })
      .catch(() => { /* uploads list simply stays empty */ });
    return () => { alive = false; };
  }, []);

  const handleWallpaperFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const MAX_BYTES = 8 * 1024 * 1024;
    const OK_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
    const saved: WallpaperRec[] = [];
    for (const file of Array.from(files)) {
      if (!OK_TYPES.includes(file.type)) {
        showToast(t("settings.wpUploadBadType").replace("{name}", file.name));
        continue;
      }
      if (file.size > MAX_BYTES) {
        showToast(t("settings.wpUploadTooBig").replace("{name}", file.name));
        continue;
      }
      const rec: WallpaperRec = {
        id: uid(),
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Wallpaper",
        type: file.type,
        blob: file,
        createdAt: new Date(),
      };
      try {
        await db.wallpapers.put(rec);
        saved.push(rec);
      } catch {
        showToast(t("settings.wpUploadFailed").replace("{name}", file.name));
      }
    }
    if (saved.length > 0) {
      setUploads((prev) => [...prev, ...saved]);
      // Apply the last image of the batch immediately — the common case is
      // picking one photo and wanting it on screen now.
      const last = saved[saved.length - 1];
      setWallpaper("upload", last.id);
      showToast(t("settings.wpUploadDone").replace("{n}", String(saved.length)));
    }
    if (wallpaperInputRef.current) wallpaperInputRef.current.value = "";
  }, [t, setWallpaper]);

  const confirmDeleteUpload = useCallback(async (id: string) => {
    await deleteWithTombstones("wallpapers", [id]);
    setUploads((prev) => prev.filter((u) => u.id !== id));
    if (wallpaperId === id) setWallpaper("none");
    setDeleteUploadId(null);
  }, [wallpaperId, setWallpaper]);

  // Live subject count: the sample loader no-ops when a library exists, so
  // the Data card shows the button only while the library is empty (e.g.
  // right after the user deleted everything).
  const subjectCount = useLiveData(() => db.subjects.count());
  const [sampleLoading, setSampleLoading] = useState(false);
  const libraryEmpty = subjectCount === 0;

  const handleLoadSample = async () => {
    setSampleLoading(true);
    try {
      const res = await loadSampleData();
      if (res.created) {
        showToast(t("settings.sampleLoaded", { name: res.subjectName }), "success");
      } else {
        // Guard raced: content appeared between render and click.
        showToast(t("settings.sampleExists"), "info");
      }
    } catch {
      showToast(t("settings.sampleFailed"), "danger");
    } finally {
      setSampleLoading(false);
    }
  };

  const handleExport = async () => {
    setExportStatus("exporting");
    try {
      const json = await exportAllData();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ruvren-backup-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      console.error("Export failed", e);
      showToast(t("fc.exportFailed"), "danger");
    } finally {
      setExportStatus("idle");
    }
  };

  // Spec (data safety): picking a file stages it and shows an explicit
  // confirmation — "Existing data may be replaced" — before the import
  // actually runs. No destructive action on a single click.
  const stageImport = (file: File) => {
    setPendingFile(file);
    setImportStatus("confirm");
    setImportMessage("");
  };

  const runImport = async () => {
    if (!pendingFile) return;
    setImportStatus("importing");
    setImportMessage("");
    try {
      const text = await pendingFile.text();
      const result = await importAllData(text);
      setImportStatus("success");
      setImportMessage(`Imported: ${result.imported}`);
      setPendingFile(null);
    } catch (e) {
      setImportStatus("error");
      setImportMessage(e instanceof Error ? e.message : String(e));
      setPendingFile(null);
    }
  };

  const wallpaperGradientMode = useAppStore((s) => s.wallpaperGradientMode);
  const wallpaperGradientColor1 = useAppStore((s) => s.wallpaperGradientColor1);
  const wallpaperGradientColor2 = useAppStore((s) => s.wallpaperGradientColor2);
  const wallpaperGradientColor3 = useAppStore((s) => s.wallpaperGradientColor3);
  const wallpaperGradientAngle = useAppStore((s) => s.wallpaperGradientAngle);
  const setWallpaperGradientConfig = useAppStore((s) => s.setWallpaperGradientConfig);

  useEffect(() => {
    if (typeof window !== "undefined") {
      if (window.location.hash === "#ai" || window.location.search.includes("tab=ai")) {
        setTimeout(() => {
          document.getElementById("ai")?.scrollIntoView({ behavior: "smooth" });
        }, 150);
      }
    }
  }, []);

  return <SettingsView ctx={{
    confirmDeleteUpload,
    deleteUploadId,
    exportStatus,
    fileInputRef,
    focusTimerOpacity,
    handleExport,
    handleLoadSample,
    handleSendTestNotification,
    handleToggleNotifications,
    handleWallpaperFiles,
    hiddenTabs,
    importMessage,
    importStatus,
    isAr,
    lang,
    libraryEmpty,
    notifPermission,
    pendingFile,
    reducedMotion,
    resetTabsVisibility,
    reviewNotifEnabled,
    runImport,
    sampleLoading,
    setDeleteUploadId,
    setFocusTimerOpacity,
    setHiddenTabs,
    setImportStatus,
    setLang,
    setPendingFile,
    setReducedMotion,
    setTargetRetention,
    setTheme,
    setUiOpacity,
    setWallpaper,
    setWallpaperBlur,
    setWallpaperGradientConfig,
    setWallpaperOpacity,
    setWallpaperRotation,
    stageImport,
    subjectCount,
    t,
    targetRetention,
    theme,
    toggleTabVisibility,
    uiOpacity,
    uploads,
    wallpaperBlur,
    wallpaperGradientAngle,
    wallpaperGradientColor1,
    wallpaperGradientColor2,
    wallpaperGradientColor3,
    wallpaperGradientMode,
    wallpaperId,
    wallpaperInputRef,
    wallpaperOpacity,
    wallpaperRotation,
    wallpaperType,
  }} />;
}
