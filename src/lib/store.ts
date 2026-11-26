"use client";
import { STORAGE_KEYS } from "@/lib/storage-keys";

import { create } from "zustand";
import { DEFAULT_THEME, normalizeTheme, type ThemeName } from "@/lib/themes";
import {
  UI_OPACITY_DEFAULT,
  clampUiOpacity,
  FOCUS_TIMER_OPACITY_DEFAULT,
  clampFocusTimerOpacity,
} from "@/lib/ui-opacity";
import { normalizeRetention } from "@/lib/fsrs";
import { LOCKED_TAB_IDS, ALL_NAV_TABS } from "@/lib/navigation-tabs";
import { db } from "@/lib/db";

// The theme catalogue and its legacy-name mapping live in @/lib/themes so the
// pre-hydration script in layout.tsx can share them. Re-exported here so
// existing `from "@/lib/store"` imports keep working.
export type { ThemeName };
export { normalizeTheme };

export type WallpaperType = "none" | "static" | "live" | "gradient" | "custom" | "upload";
export type GradientMode = "linear" | "radial" | "conic";

interface AppState {
  sidebarOpen: boolean;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  mobileMenuOpen: boolean;
  toggleMobileMenu: () => void;
  setMobileMenuOpen: (open: boolean) => void;

  // Navigation tab customization
  hiddenTabs: string[];
  toggleTabVisibility: (tabId: string) => void;
  setTabVisibility: (tabId: string, visible: boolean) => void;
  resetTabsVisibility: () => void;
  setHiddenTabs: (tabs: string[]) => void;
  customizeTabsModalOpen: boolean;
  setCustomizeTabsModalOpen: (open: boolean) => void;
  toggleCustomizeTabsModal: () => void;

  activeSubjectId: string | null;
  setActiveSubject: (id: string | null) => void;

  searchQuery: string;
  setSearchQuery: (q: string) => void;

  // Theme
  theme: ThemeName;
  setTheme: (t: ThemeName) => void;
  // Wallpapers (Optional: Live, Static, Gradient, Custom)
  wallpaperType: WallpaperType;
  wallpaperId: string;
  wallpaperOpacity: number;
  wallpaperBlur: number;
  /** Clockwise, in degrees. Only 0 / 90 / 180 / 270 are meaningful. */
  wallpaperRotation: number;
  wallpaperGradientMode: GradientMode;
  wallpaperGradientColor1: string;
  wallpaperGradientColor2: string;
  wallpaperGradientColor3: string;
  wallpaperGradientAngle: number;
  setWallpaper: (type: WallpaperType, id?: string) => void;
  setWallpaperOpacity: (opacity: number) => void;
  setWallpaperBlur: (blur: number) => void;
  setWallpaperRotation: (deg: number) => void;
  setWallpaperGradientConfig: (config: Partial<{
    mode: GradientMode;
    color1: string;
    color2: string;
    color3: string;
    angle: number;
  }>) => void;

  // Interface opacity — how far the app's own surfaces step back to let the
  // wallpaper through. 1 = fully opaque (the original look).
  uiOpacity: number;
  setUiOpacity: (opacity: number) => void;

  // Focus Mode timer card backdrop opacity (0..0.9, default 0.4).
  focusTimerOpacity: number;
  setFocusTimerOpacity: (opacity: number) => void;

  // UI prefs
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;

  // Language (UI direction): en = LTR English, ar = RTL Arabic
  lang: "en" | "ar";
  setLang: (l: "en" | "ar") => void;

  // Topbar announcement banner preference
  showTopbarAnnouncement: boolean;
  setShowTopbarAnnouncement: (show: boolean) => void;

  // ── Study OS: planner settings + daily targets ──
  // Planner capacity in minutes, or null to keep deriving it from the user's
  // real sessions (the planner's original, honest default).
  plannerDailyMinutes: number | null;
  setPlannerDailyMinutes: (minutes: number | null) => void;
  plannerHorizonDays: number;
  setPlannerHorizonDays: (days: number) => void;
  /** Weekdays (0 = Sunday … 6 = Saturday) the plan may spend work on. */
  plannerStudyDays: number[];
  setPlannerStudyDays: (days: number[]) => void;
  /** Daily targets the dashboard measures today against. */
  goalCardsPerDay: number;
  setGoalCardsPerDay: (n: number) => void;
  goalMinutesPerDay: number;
  setGoalMinutesPerDay: (n: number) => void;

  // ── Study settings: FSRS target retention ──
  /** Recall probability the scheduler aims for when computing intervals
   *  (0.8 = fewer/longer intervals, 0.95 = strict recall). Default 0.9. */
  targetRetention: number;
  setTargetRetention: (r: number) => void;

  // Hydrate persisted prefs from localStorage AFTER mount (post-hydration) so
  // the first client render always matches the server render. Reading
  // localStorage at module scope made sidebarOpen/theme differ between server
  // and client, causing a hydration mismatch that regenerated the tree and
  // re-triggered the "script tag" warning in RootLayout.
  hydrateFromStorage: () => void;

  // Timer state for study sessions
  timerRunning: boolean;
  timerSeconds: number;
  timerSubjectId: string | null;
  timerTopicId: string | null;
  startTimer: (subjectId?: string, topicId?: string) => void;
  stopTimer: () => { seconds: number; subjectId: string | null; topicId: string | null };
  tickTimer: () => void;
}

const STORAGE_KEY = STORAGE_KEYS.studyPrefs;

interface PersistedPrefs {
  theme?: ThemeName;
  reducedMotion?: boolean;
  sidebarOpen?: boolean;
  lang?: "en" | "ar";
  wallpaperType?: WallpaperType;
  wallpaperId?: string;
  wallpaperOpacity?: number;
  wallpaperBlur?: number;
  wallpaperRotation?: number;
  wallpaperGradientMode?: GradientMode;
  wallpaperGradientColor1?: string;
  wallpaperGradientColor2?: string;
  wallpaperGradientColor3?: string;
  wallpaperGradientAngle?: number;
  uiOpacity?: number;
  focusTimerOpacity?: number;
  plannerDailyMinutes?: number | null;
  plannerHorizonDays?: number;
  plannerStudyDays?: number[];
  goalCardsPerDay?: number;
  goalMinutesPerDay?: number;
  targetRetention?: number;
  hiddenTabs?: string[];
  showTopbarAnnouncement?: boolean;
}

// Bounds live next to the store so a hand-edited localStorage value cannot put
// the planner into a state its own tests never see.
export const PLANNER_HORIZON_MIN = 7;
export const PLANNER_HORIZON_MAX = 60;
export const PLANNER_CAPACITY_MIN = 10;
export const PLANNER_CAPACITY_MAX = 240;

function clampHorizon(days: number): number {
  return Math.max(PLANNER_HORIZON_MIN, Math.min(PLANNER_HORIZON_MAX, Math.round(days)));
}
function clampPlannerMinutes(minutes: number): number {
  return Math.max(PLANNER_CAPACITY_MIN, Math.min(PLANNER_CAPACITY_MAX, Math.round(minutes)));
}
/** Weekdays, deduped and sorted; an empty choice means "every day". */
function normalizeStudyDays(days: number[]): number[] {
  const clean = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  return clean.length > 0 ? clean : [0, 1, 2, 3, 4, 5, 6];
}

function loadPrefs(): PersistedPrefs {
  if (typeof window === "undefined" && typeof localStorage === "undefined") return {};
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function persistAll(s: AppState) {
  persist({
    theme: s.theme,
    reducedMotion: s.reducedMotion,
    sidebarOpen: s.sidebarOpen,
    lang: s.lang,
    showTopbarAnnouncement: s.showTopbarAnnouncement,
    wallpaperType: s.wallpaperType,
    wallpaperId: s.wallpaperId,
    wallpaperOpacity: s.wallpaperOpacity,
    wallpaperBlur: s.wallpaperBlur,
    wallpaperRotation: s.wallpaperRotation,
    wallpaperGradientMode: s.wallpaperGradientMode,
    wallpaperGradientColor1: s.wallpaperGradientColor1,
    wallpaperGradientColor2: s.wallpaperGradientColor2,
    wallpaperGradientColor3: s.wallpaperGradientColor3,
    wallpaperGradientAngle: s.wallpaperGradientAngle,
    uiOpacity: s.uiOpacity,
    focusTimerOpacity: s.focusTimerOpacity,
    plannerDailyMinutes: s.plannerDailyMinutes,
    plannerHorizonDays: s.plannerHorizonDays,
    plannerStudyDays: s.plannerStudyDays,
    goalCardsPerDay: s.goalCardsPerDay,
    goalMinutesPerDay: s.goalMinutesPerDay,
    targetRetention: s.targetRetention,
    hiddenTabs: s.hiddenTabs,
  });
}

// NOTE: do NOT read localStorage at module scope. The store must initialize
// with server-safe defaults so SSR and the first client render match exactly.
// Persisted values are applied post-mount via hydrateFromStorage().

export const useAppStore = create<AppState>((set, get) => ({
  sidebarOpen: true,
  toggleSidebar: () => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      set((s) => ({ mobileMenuOpen: !s.mobileMenuOpen }));
    } else {
      set((s) => ({ sidebarOpen: !s.sidebarOpen }));
    }
  },
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  mobileMenuOpen: false,
  toggleMobileMenu: () => set((s) => ({ mobileMenuOpen: !s.mobileMenuOpen })),
  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),

  // Navigation tab customization
  hiddenTabs: [],
  customizeTabsModalOpen: false,
  setCustomizeTabsModalOpen: (open) => set({ customizeTabsModalOpen: open }),
  toggleCustomizeTabsModal: () => set((s) => ({ customizeTabsModalOpen: !s.customizeTabsModalOpen })),
  toggleTabVisibility: (tabId) => {
    if (LOCKED_TAB_IDS.includes(tabId)) return;
    const current = get().hiddenTabs;
    const isHidden = current.includes(tabId);
    let next: string[];
    if (isHidden) {
      next = current.filter((id) => id !== tabId);
    } else {
      const allContentTabs = ALL_NAV_TABS.filter((t) => !t.locked).map((t) => t.id);
      const remainingVisible = allContentTabs.filter((id) => id !== tabId && !current.includes(id));
      if (remainingVisible.length === 0) return;
      next = [...current, tabId];
    }
    set({ hiddenTabs: next });
    persistAll({ ...get(), hiddenTabs: next });
  },
  setTabVisibility: (tabId, visible) => {
    if (LOCKED_TAB_IDS.includes(tabId)) return;
    const current = get().hiddenTabs;
    let next: string[];
    if (visible) {
      next = current.filter((id) => id !== tabId);
    } else {
      if (current.includes(tabId)) return;
      const allContentTabs = ALL_NAV_TABS.filter((t) => !t.locked).map((t) => t.id);
      const remainingVisible = allContentTabs.filter((id) => id !== tabId && !current.includes(id));
      if (remainingVisible.length === 0) return;
      next = [...current, tabId];
    }
    set({ hiddenTabs: next });
    persistAll({ ...get(), hiddenTabs: next });
  },
  resetTabsVisibility: () => {
    set({ hiddenTabs: [] });
    persistAll({ ...get(), hiddenTabs: [] });
  },
  setHiddenTabs: (tabs) => {
    const clean = Array.isArray(tabs)
      ? tabs.filter((t) => typeof t === "string" && !LOCKED_TAB_IDS.includes(t))
      : [];
    set({ hiddenTabs: clean });
    persistAll({ ...get(), hiddenTabs: clean });
  },

  activeSubjectId: null,
  setActiveSubject: (id) => set({ activeSubjectId: id }),

  searchQuery: "",
  setSearchQuery: (q) => set({ searchQuery: q }),

  theme: DEFAULT_THEME,
  setTheme: (t) => {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", t);
    }
    set({ theme: t });
    persistAll({ ...get(), theme: t });
  },

  // Brand default: the Knowledge Flow pattern (new users; a saved preference
  // always wins, so nobody's existing setup changes).
  wallpaperType: "live",
  wallpaperId: "knowledge-flow",
  wallpaperOpacity: 0.7,
  wallpaperBlur: 0,
  wallpaperRotation: 0,
  wallpaperGradientMode: "linear",
  wallpaperGradientColor1: "#0A84FF",
  wallpaperGradientColor2: "#0B1220",
  wallpaperGradientColor3: "#4edea3",
  wallpaperGradientAngle: 135,
  setWallpaper: (type, id = "aurora") => {
    set({ wallpaperType: type, wallpaperId: id });
    persistAll({ ...get(), wallpaperType: type, wallpaperId: id });
  },
  setWallpaperOpacity: (opacity) => {
    const v = Math.min(1, Math.max(0.05, opacity));
    set({ wallpaperOpacity: v });
    persistAll({ ...get(), wallpaperOpacity: v });
  },
  setWallpaperBlur: (blur) => {
    const v = Math.min(30, Math.max(0, blur));
    set({ wallpaperBlur: v });
    persistAll({ ...get(), wallpaperBlur: v });
  },
  setWallpaperRotation: (deg) => {
    // Normalise into 0..359, then snap to the nearest quarter turn. A dragged
    // or typed value like 450 or -90 still lands on a meaningful angle.
    const v = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
    set({ wallpaperRotation: v });
    persistAll({ ...get(), wallpaperRotation: v });
  },
  setWallpaperGradientConfig: (config) => {
    const next = {
      wallpaperGradientMode: config.mode ?? get().wallpaperGradientMode,
      wallpaperGradientColor1: config.color1 ?? get().wallpaperGradientColor1,
      wallpaperGradientColor2: config.color2 ?? get().wallpaperGradientColor2,
      wallpaperGradientColor3: config.color3 !== undefined ? config.color3 : get().wallpaperGradientColor3,
      wallpaperGradientAngle: config.angle ?? get().wallpaperGradientAngle,
    };
    set(next);
    persistAll({ ...get(), ...next });
  },

  uiOpacity: UI_OPACITY_DEFAULT,
  setUiOpacity: (opacity) => {
    const v = clampUiOpacity(opacity);
    set({ uiOpacity: v });
    persistAll({ ...get(), uiOpacity: v });
  },

  focusTimerOpacity: FOCUS_TIMER_OPACITY_DEFAULT,
  setFocusTimerOpacity: (opacity) => {
    const v = clampFocusTimerOpacity(opacity);
    set({ focusTimerOpacity: v });
    persistAll({ ...get(), focusTimerOpacity: v });
  },

  reducedMotion: false,
  setReducedMotion: (v) => {
    set({ reducedMotion: v });
    persistAll({ ...get(), reducedMotion: v });
  },

  lang: "en",
  setLang: (l) => {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("dir", l === "ar" ? "rtl" : "ltr");
      document.documentElement.setAttribute("lang", l);
    }
    set({ lang: l });
    persistAll({ ...get(), lang: l });
  },

  showTopbarAnnouncement: true,
  setShowTopbarAnnouncement: (show) => {
    set({ showTopbarAnnouncement: show });
    persistAll({ ...get(), showTopbarAnnouncement: show });
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(STORAGE_KEYS.topbarDisabled, String(!show));
      }
    } catch {}
  },

  plannerDailyMinutes: null,
  setPlannerDailyMinutes: (minutes) => {
    const v = minutes == null ? null : clampPlannerMinutes(minutes);
    set({ plannerDailyMinutes: v });
    persistAll({ ...get(), plannerDailyMinutes: v });
  },
  targetRetention: 0.9,
  setTargetRetention: (r) => {
    const v = normalizeRetention(r);
    set({ targetRetention: v });
    persistAll({ ...get(), targetRetention: v });
  },
  plannerHorizonDays: 14,
  setPlannerHorizonDays: (days) => {
    const v = clampHorizon(days);
    set({ plannerHorizonDays: v });
    persistAll({ ...get(), plannerHorizonDays: v });
  },
  plannerStudyDays: [0, 1, 2, 3, 4, 5, 6],
  setPlannerStudyDays: (days) => {
    const v = normalizeStudyDays(days);
    set({ plannerStudyDays: v });
    persistAll({ ...get(), plannerStudyDays: v });
  },
  goalCardsPerDay: 30,
  setGoalCardsPerDay: (n) => {
    const v = Math.max(1, Math.min(1000, Math.round(n || 1)));
    set({ goalCardsPerDay: v });
    persistAll({ ...get(), goalCardsPerDay: v });
  },
  goalMinutesPerDay: 60,
  setGoalMinutesPerDay: (n) => {
    const v = Math.max(5, Math.min(1440, Math.round(n || 5)));
    set({ goalMinutesPerDay: v });
    persistAll({ ...get(), goalMinutesPerDay: v });
  },

  hydrateFromStorage: () => {
    // 1. Instant synchronous phase from localStorage (fastest initial paint)
    const localPrefs = loadPrefs();
    applyPrefsPatch(localPrefs, set);

    // 2. Asynchronous phase from Dexie db.settings (critical for mobile phones where localStorage wipes on refresh)
    if (typeof window !== "undefined" || typeof indexedDB !== "undefined") {
      return db.settings
        .get(STORAGE_KEY)
        .then((rec) => {
          if (rec?.value && typeof rec.value === "object") {
            const dexiePrefs = rec.value as PersistedPrefs;
            applyPrefsPatch(dexiePrefs, set);
            // Re-sync localStorage so pre-hydration scripts and offline caches stay populated
            try {
              if (typeof localStorage !== "undefined") {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(dexiePrefs));
              }
            } catch {
              /* ignore */
            }
          }
        })
        .catch(() => {
          /* ignore */
        });
    }
  },

  timerRunning: false,
  timerSeconds: 0,
  timerSubjectId: null,
  timerTopicId: null,

  startTimer: (subjectId, topicId) =>
    set({
      timerRunning: true,
      timerSeconds: 0,
      timerSubjectId: subjectId ?? null,
      timerTopicId: topicId ?? null,
    }),

  stopTimer: () => {
    const { timerSeconds, timerSubjectId, timerTopicId } = get();
    set({
      timerRunning: false,
      timerSeconds: 0,
      timerSubjectId: null,
      timerTopicId: null,
    });
    return { seconds: timerSeconds, subjectId: timerSubjectId, topicId: timerTopicId };
  },

  tickTimer: () => set((s) => ({ timerSeconds: s.timerSeconds + 1 })),
}));

function applyPrefsPatch(prefs: PersistedPrefs, set: (patch: Partial<AppState>) => void) {
  if (!prefs || typeof prefs !== "object") return;
  const patch: Partial<AppState> = {};
  if (typeof prefs.sidebarOpen === "boolean") patch.sidebarOpen = prefs.sidebarOpen;
  if (typeof prefs.reducedMotion === "boolean") patch.reducedMotion = prefs.reducedMotion;
  if (typeof prefs.showTopbarAnnouncement === "boolean") {
    patch.showTopbarAnnouncement = prefs.showTopbarAnnouncement;
  } else if (typeof localStorage !== "undefined") {
    try {
      if (localStorage.getItem(STORAGE_KEYS.topbarDisabled) === "true") {
        patch.showTopbarAnnouncement = false;
      }
    } catch {}
  }
  if (prefs.wallpaperType) patch.wallpaperType = prefs.wallpaperType;
  if (prefs.wallpaperId) patch.wallpaperId = prefs.wallpaperId;
  if (typeof prefs.wallpaperOpacity === "number") patch.wallpaperOpacity = prefs.wallpaperOpacity;
  if (typeof prefs.wallpaperBlur === "number") patch.wallpaperBlur = prefs.wallpaperBlur;
  if (typeof prefs.wallpaperRotation === "number") patch.wallpaperRotation = ((Math.round(prefs.wallpaperRotation / 90) * 90) % 360 + 360) % 360;
  if (prefs.wallpaperGradientMode) patch.wallpaperGradientMode = prefs.wallpaperGradientMode;
  if (prefs.wallpaperGradientColor1) patch.wallpaperGradientColor1 = prefs.wallpaperGradientColor1;
  if (prefs.wallpaperGradientColor2) patch.wallpaperGradientColor2 = prefs.wallpaperGradientColor2;
  if (typeof prefs.wallpaperGradientColor3 === "string") patch.wallpaperGradientColor3 = prefs.wallpaperGradientColor3;
  if (typeof prefs.wallpaperGradientAngle === "number") patch.wallpaperGradientAngle = prefs.wallpaperGradientAngle;
  if (typeof prefs.uiOpacity === "number") patch.uiOpacity = clampUiOpacity(prefs.uiOpacity);
  if (typeof prefs.focusTimerOpacity === "number") patch.focusTimerOpacity = clampFocusTimerOpacity(prefs.focusTimerOpacity);
  if (prefs.plannerDailyMinutes === null) patch.plannerDailyMinutes = null;
  else if (typeof prefs.plannerDailyMinutes === "number") patch.plannerDailyMinutes = clampPlannerMinutes(prefs.plannerDailyMinutes);
  if (typeof prefs.plannerHorizonDays === "number") patch.plannerHorizonDays = clampHorizon(prefs.plannerHorizonDays);
  if (Array.isArray(prefs.plannerStudyDays)) patch.plannerStudyDays = normalizeStudyDays(prefs.plannerStudyDays);
  if (typeof prefs.goalCardsPerDay === "number") patch.goalCardsPerDay = Math.max(1, Math.min(1000, Math.round(prefs.goalCardsPerDay)));
  if (typeof prefs.goalMinutesPerDay === "number") patch.goalMinutesPerDay = Math.max(5, Math.min(1440, Math.round(prefs.goalMinutesPerDay)));
  if (prefs.targetRetention !== undefined) patch.targetRetention = normalizeRetention(prefs.targetRetention);
  if (Array.isArray(prefs.hiddenTabs)) {
    patch.hiddenTabs = prefs.hiddenTabs.filter(
      (id): id is string => typeof id === "string" && !LOCKED_TAB_IDS.includes(id)
    );
  }
  if (prefs.theme) {
    patch.theme = normalizeTheme(prefs.theme);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", patch.theme);
    }
  }
  if (prefs.lang === "ar" || prefs.lang === "en") {
    patch.lang = prefs.lang;
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("dir", prefs.lang === "ar" ? "rtl" : "ltr");
      document.documentElement.setAttribute("lang", prefs.lang);
    }
  }
  if (Object.keys(patch).length > 0) set(patch);
}

function persist(p: object) {
  if (typeof window === "undefined" && typeof localStorage === "undefined" && typeof indexedDB === "undefined") return;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
    }
  } catch {
    /* ignore */
  }
  // Persist to Dexie IndexedDB for durable mobile persistence
  try {
    if (typeof indexedDB !== "undefined" || typeof window !== "undefined") {
      db.settings
        .put({
          key: STORAGE_KEY,
          value: p,
          updatedAt: Date.now(),
        })
        .catch(() => {});
    }
  } catch {
    /* ignore */
  }
}
