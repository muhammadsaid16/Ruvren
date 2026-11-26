import { STORAGE_KEYS } from "@/lib/storage-keys";
import { db, type SettingRec } from "@/lib/db";

/**
 * Universal Dexie Key-Value Storage Bridge
 *
 * Provides a durable IndexedDB-backed persistence layer for preferences,
 * wallpapers, auth tokens, Pro state, and device identity.
 *
 * Prevents data loss on mobile devices (iOS Safari, Android Chrome, PWAs, WebViews)
 * where localStorage is frequently evicted or wiped on refresh.
 */

export async function getDexieSetting<T>(key: string, fallback?: T): Promise<T | undefined> {
  if (typeof window === "undefined" && typeof indexedDB === "undefined") return fallback;
  try {
    const rec = await db.settings.get(key);
    if (rec && rec.value !== undefined) {
      return rec.value as T;
    }
    return fallback;
  } catch (err) {
    console.warn(`[DexieStorage] Failed to read key "${key}":`, err);
    return fallback;
  }
}

export async function setDexieSetting<T>(key: string, value: T): Promise<void> {
  if (typeof window === "undefined" && typeof indexedDB === "undefined") return;
  try {
    const rec: SettingRec = {
      key,
      value,
      updatedAt: Date.now(),
    };
    await db.settings.put(rec);
  } catch (err) {
    console.warn(`[DexieStorage] Failed to write key "${key}":`, err);
  }
}

export async function removeDexieSetting(key: string): Promise<void> {
  if (typeof window === "undefined" && typeof indexedDB === "undefined") return;
  try {
    await db.settings.delete(key);
  } catch (err) {
    console.warn(`[DexieStorage] Failed to delete key "${key}":`, err);
  }
}

/**
 * Syncs all Dexie settings to localStorage on app boot.
 * If a mobile device purged localStorage on refresh, this restores:
 * - study-prefs (wallpapers, theme, UI opacity, language, planner config)
 * - openstudy-device (device ID)
 * - ruvren:user_session and ruvren:user_token (student login)
 * - ruvren:pro_status and ruvren:pro_plan (pro subscription)
 * - openstudy.pomodoro.config & active (pomodoro state)
 */
export async function syncSettingsOnBoot(): Promise<void> {
  if (typeof window === "undefined" && typeof indexedDB === "undefined") return;
  try {
    const all = await db.settings.toArray();
    if (!all || all.length === 0) return;

    let restoredCount = 0;
    let prefsRestored = false;
    let authRestored = false;
    let proRestored = false;

    for (const item of all) {
      if (!item?.key) continue;
      const key = item.key;
      const existing = typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;

      if (!existing && item.value !== undefined && item.value !== null) {
        const valStr = typeof item.value === "string" ? item.value : JSON.stringify(item.value);
        try {
          if (typeof localStorage !== "undefined") {
            localStorage.setItem(key, valStr);
            restoredCount++;
          }
        } catch {
          // ignore quota error
        }

        if (key === STORAGE_KEYS.studyPrefs) prefsRestored = true;
        if (key === STORAGE_KEYS.userSession || key === STORAGE_KEYS.userToken) authRestored = true;
        if (key === STORAGE_KEYS.proStatus || key === STORAGE_KEYS.proPlan) proRestored = true;
      }
    }

    if (restoredCount > 0) {
      if (prefsRestored) {
        // Dynamically import store to avoid circular dependency
        const { useAppStore } = await import("@/lib/store");
        useAppStore.getState().hydrateFromStorage();
      }
      if (authRestored && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent("ruvren:user_updated"));
      }
      if (proRestored && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(new CustomEvent("ruvren:pro_updated"));
      }
    }
  } catch (err) {
    console.warn("[DexieStorage] Boot sync failed:", err);
  }
}
