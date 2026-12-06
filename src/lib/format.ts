// Central formatting helpers — extracted from lib/utils.ts (4.3).
import { useAppStore } from "@/lib/store";

// ─── Date & time shapes ──────────────────────────────────────────
// One definition per shape. The locale is always passed straight through:
// omit it for the device locale, or pass "ar-EG"/"en-US" where the page has
// already decided. Call sites that want a shape nobody else uses should keep
// formatting inline rather than adding a variant here.

export function formatNumericDate(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleDateString(locale);
}

export function formatNumericDateTime(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleString(locale);
}

/** "Sep 24, 2026" */
export function formatDayMonthYear(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "Sep 24" */
export function formatMonthDay(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleDateString(locale, { month: "short", day: "numeric" });
}

/** "September 2026" */
export function formatMonthYear(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleDateString(locale, { month: "long", year: "numeric" });
}

/** "Sep" */
export function formatMonthShort(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleDateString(locale, { month: "short" });
}

/** "Sep 24, 09:05 AM" — the admin order tables. */
export function formatDayMonthTime(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Clock only, 2-digit h/m in the locale's own convention. */
export function formatShortTime(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/** Clock only, 12-hour — analytics tooltips. */
export function formatClockTime(d: Date | string | number, locale?: string): string {
  return new Date(d).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatDate(date: Date | string, locale = "en-US"): string {
  return formatDayMonthYear(date, locale);
}

function isArabic(locale?: string): boolean {
  if (locale === "ar") return true;
  if (locale === "en") return false;
  try {
    if (typeof window !== "undefined") {
      const storeLang = useAppStore?.getState?.()?.lang;
      if (storeLang === "ar") return true;
      if (storeLang === "en") return false;
    }
  } catch {
    // ignore
  }
  if (typeof document !== "undefined" && document.documentElement.lang === "ar") {
    return true;
  }
  return false;
}

export function formatDuration(minutes: number, locale?: string): string {
  const isAr = isArabic(locale);
  if (minutes < 60) return isAr ? `${minutes} د` : `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (isAr) {
    return m > 0 ? `${h} س ${m} د` : `${h} س`;
  }
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

// Relative "last activity" label (spec §2/§4: last studied / updated X ago).
export function formatRelative(d: Date | string, locale?: string): string {
  const isAr = isArabic(locale);
  const ms = Date.now() - new Date(d).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 1) return isAr ? "الآن" : "just now";
  if (min === 1) return isAr ? "منذ دقيقة" : "1m ago";
  if (min === 2) return isAr ? "منذ دقيقتين" : "2m ago";
  if (min < 60) return isAr ? (min <= 10 ? `منذ ${min} دقائق` : `منذ ${min} دقيقة`) : `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h === 1) return isAr ? "منذ ساعة" : "1h ago";
  if (h === 2) return isAr ? "منذ ساعتين" : "2h ago";
  if (h < 24) return isAr ? (h <= 10 ? `منذ ${h} ساعات` : `منذ ${h} ساعة`) : `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days === 1) return isAr ? "أمس" : "1d ago";
  if (days === 2) return isAr ? "منذ يومين" : "2d ago";
  if (days < 7) return isAr ? `منذ ${days} أيام` : `${days}d ago`;
  return formatNumericDate(d, isAr ? "ar-EG" : undefined);
}
