// ─────────────────────────────────────────────────────────────────
// storage-keys.ts — every persisted key name, in one place.
//
// localStorage, sessionStorage and Dexie's `settings` table share these
// namespaces, and the literals used to be typed out in eight files. One
// rule ("what is this key called") lived in eight places, so a rename or
// a version bump meant finding every copy — and a miss silently split
// state between two stores instead of failing loudly.
//
// The VALUES are unchanged on purpose: these strings are the on-disk
// contract for existing installs. Changing one here needs a migration
// that copies the old value forward.
//
// Not listed: keys owned by a single module (lan-sync role/pairing keys,
// the sync device id, per-device tab layout). Those are already named
// once and have no second reader to drift from.
// ─────────────────────────────────────────────────────────────────

export const STORAGE_KEYS = {
  /** Logged-in student session. Mirrored into Dexie so a storage purge
   *  (mobile Safari does this) can be repaired on next boot. */
  userSession: "ruvren:user_session",
  /** Bearer token for the authenticated /api/ai/* endpoints. */
  userToken: "ruvren:user_token",
  /** Local/guest student profile (name & avatar) when not logged in. */
  guestProfile: "ruvren_guest_profile",

  /** Payment handoff: the order the user is coming back from. */
  pendingOrderId: "ruvren:pending_order_id",
  pendingPlanId: "ruvren:pending_plan_id",
  /** Legitimate-until timestamp granted while a payment is verified. */
  gracePeriodExpires: "ruvren:grace_period_expires",

  /** Pro subscription state. */
  proStatus: "ruvren:pro_status",
  proPlan: "ruvren:pro_plan",
  graceExpires: "ruvren:grace_expires",

  /** App preferences bundle (theme, language, UI opacity, planner config).
   *  Read by the pre-hydration theme script and by the crash screen, both of
   *  which run before the store is mounted. */
  studyPrefs: "study-prefs",

  /** Announcement bar dismissed. Only localStorage is ever read — writing a
   *  Dexie copy of this flag was dead work and is gone. */
  topbarDisabled: "ruvren_topbar_disabled",

  /** Review notifications preference (enabled by default). */
  reviewNotificationsEnabled: "ruvren_review_notifications_enabled",

  /** BYOK (Bring Your Own Key) settings */
  byokProvider: "ruvren_byok_provider",
  byokApiKey: "ruvren_byok_api_key",
  byokModel: "ruvren_byok_model",

  /** Keys that predate the Ruvren rename. Kept verbatim so devices that
   *  already have pomodoro state keep it; renaming them would discard it. */
  legacyPomodoroConfig: "openstudy.pomodoro.config",
  legacyPomodoroActive: "openstudy.pomodoro.active",
  legacyStopwatchActive: "openstudy.stopwatch.active",
} as const;

/** Per-DAY AI usage counter, e.g. `ruvren:ai_usage_2026_09_14`.
 *
 *  Daily, not monthly, because the server resets on the UTC calendar day
 *  (see `ai-quota.ts`) — a monthly window here would show a spent allowance
 *  as "left this month" long after the API started refusing, and vice versa.
 *  `month`/`day` accept the zero-padded strings the caller already builds. */
export function aiUsageDayKey(
  year: number | string,
  month: number | string,
  day: number | string
): string {
  return `ruvren:ai_usage_${year}_${month}_${day}`;
}

/** True for a retired per-month key (`ruvren:ai_usage_2026_09`) that the
 *  daily rename left behind. The day key has a third segment, so the shape
 *  of the key is enough to tell the two apart. */
export function isLegacyAiUsageKey(key: string): boolean {
  return /^ruvren:ai_usage_\d{4}_\d{2}$/.test(key);
}

/** True when `localStorage` is available and readable (browser or Vitest mock). */
export function hasLocalStorage(): boolean {
  if (typeof window !== "undefined") {
    try {
      return (
        typeof localStorage !== "undefined" &&
        typeof localStorage.getItem === "function"
      );
    } catch {
      return false;
    }
  }
  try {
    return (
      process.env.NODE_ENV === "test" &&
      typeof globalThis !== "undefined" &&
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      typeof (globalThis as any).localStorage !== "undefined" &&
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      typeof (globalThis as any).localStorage.getItem === "function"
    );
  } catch {
    return false;
  }
}
