import { STORAGE_KEYS, hasLocalStorage } from "./storage-keys";
import { beep } from "./pomodoro";
import { useAppStore } from "./store";

export type NotificationStatus = "default" | "granted" | "denied" | "unsupported";

export function getNotificationPermission(): NotificationStatus {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationStatus> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    const perm = await Notification.requestPermission();
    return perm;
  } catch {
    return "denied";
  }
}

export interface LocalNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  href?: string;
  playSound?: boolean;
  bypassCooldown?: boolean;
}

const STORAGE_PREFIX = "openstudy_notif_last_";
const MIN_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour cooldown between automatic reminders of same tag

let inMemoryReviewNotificationsEnabled = true;

export function areReviewNotificationsEnabled(): boolean {
  if (!hasLocalStorage()) return inMemoryReviewNotificationsEnabled;
  try {
    const val = localStorage.getItem(STORAGE_KEYS.reviewNotificationsEnabled);
    if (val === null) return inMemoryReviewNotificationsEnabled;
    return val !== "false";
  } catch {
    return inMemoryReviewNotificationsEnabled;
  }
}

export function setReviewNotificationsEnabled(enabled: boolean): void {
  inMemoryReviewNotificationsEnabled = enabled;
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(STORAGE_KEYS.reviewNotificationsEnabled, enabled ? "true" : "false");
  } catch {}
}

/**
 * Sends a local notification if permissions allow and cooldown has passed.
 * First tries ServiceWorkerRegistration.showNotification for reliable background handling,
 * falls back to standard window.Notification.
 * Returns true if notification was triggered, false otherwise.
 */
export function sendLocalNotification(payload: LocalNotificationPayload): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const tag = payload.tag ?? "general";
  const now = Date.now();
  const lastKey = STORAGE_PREFIX + tag;
  const lastSent = hasLocalStorage() ? parseInt(localStorage.getItem(lastKey) ?? "0", 10) : 0;

  if (!payload.bypassCooldown && now - lastSent < MIN_COOLDOWN_MS) {
    return false; // Still in cooldown
  }

  // Optional gentle audio cue
  if (payload.playSound !== false) {
    try {
      beep();
    } catch {}
  }

  // 1. Prefer ServiceWorker showNotification if registered (robust across tab blur/OS sleep)
  if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.ready.then((reg) => {
      try {
        reg.showNotification(payload.title, {
          body: payload.body,
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          tag,
          data: { href: payload.href ?? "/review" },
        });
      } catch {
        fallbackWindowNotification(payload, tag);
      }
    }).catch(() => {
      fallbackWindowNotification(payload, tag);
    });
    localStorage.setItem(lastKey, String(now));
    return true;
  }

  // 2. Standard window.Notification
  const shown = fallbackWindowNotification(payload, tag);
  if (shown) {
    localStorage.setItem(lastKey, String(now));
  }
  return shown;
}

function fallbackWindowNotification(payload: LocalNotificationPayload, tag: string): boolean {
  try {
    const notif = new Notification(payload.title, {
      body: payload.body,
      icon: "/icon-192.png",
      tag,
    });

    if (payload.href) {
      notif.onclick = () => {
        window.focus();
        if (window.location.pathname !== payload.href) {
          window.location.href = payload.href!;
        }
      };
    }
    return true;
  } catch {
    return false;
  }
}

export function getAppLanguage(): "en" | "ar" {
  try {
    if (typeof window !== "undefined") {
      const storeLang = useAppStore.getState?.()?.lang;
      if (storeLang === "en" || storeLang === "ar") return storeLang;
      const htmlLang = document.documentElement?.getAttribute("lang");
      if (htmlLang === "en" || htmlLang === "ar") return htmlLang as "en" | "ar";
    }
  } catch {}
  return "en";
}

/**
 * Evaluates Study OS state and dispatches high-priority reminders.
 * Checks for due flashcards (>= 1), approaching exams, and overdue tasks.
 * Automatically adapts title and body to current language (Arabic or English).
 */
export function evaluateStudyOSReminders(state: {
  dueCardsCount: number;
  upcomingExams: { title: string; date?: Date | null }[];
  overdueTasksCount: number;
  dueSubjects?: string[];
  lang?: "en" | "ar";
}): { notified: boolean; reason?: string } {
  if (!areReviewNotificationsEnabled()) {
    return { notified: false, reason: "disabled_by_user" };
  }

  const lang = state.lang ?? getAppLanguage();
  const isAr = lang === "ar";

  // 1. Imminent exam alert (highest priority)
  const imminent = state.upcomingExams.find((e) => {
    if (!e.date) return false;
    const diffDays = (new Date(e.date).getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    return diffDays >= 0 && diffDays <= 3;
  });

  if (imminent) {
    const shown = sendLocalNotification({
      title: isAr ? "اقتراب موعد الاختبار ⏳" : "Exam Approaching ⏳",
      body: isAr
        ? `اختبار "${imminent.title}" خلال 3 أيام. ابدأ جلسة تدريب الآن!`
        : `"${imminent.title}" is coming up within 3 days. Take a practice drill now!`,
      tag: "exam_imminent",
      href: "/exam",
    });
    if (shown) return { notified: true, reason: "exam_imminent" };
  }

  // 2. Due cards review reminder (fires whenever any cards are due, >= 1)
  if (state.dueCardsCount > 0) {
    const count = state.dueCardsCount;
    const separator = isAr ? "، " : ", ";
    const subjectInfo = state.dueSubjects && state.dueSubjects.length > 0
      ? ` (${state.dueSubjects.slice(0, 2).join(separator)}${state.dueSubjects.length > 2 ? "..." : ""})`
      : "";

    const cardWord = count === 1 ? "flashcard" : "flashcards";
    const title = isAr ? "حان وقت المراجعة 📚" : "Time to Review 📚";
    const body = isAr
      ? `لديك ${count} ${count === 1 ? "بطاقة مستحقة" : "بطاقات مستحقة"} للمراجعة الآن${subjectInfo}. راجعها للحفاظ على استقرار الذاكرة!`
      : `You have ${count} ${cardWord} due for review now${subjectInfo}. Review now to maintain memory retention!`;

    const shown = sendLocalNotification({
      title,
      body,
      tag: "due_reviews",
      href: "/review",
    });
    if (shown) return { notified: true, reason: "due_reviews" };
  }

  // 3. Overdue tasks reminder
  if (state.overdueTasksCount > 0) {
    const count = state.overdueTasksCount;
    const taskWord = count === 1 ? "task" : "tasks";
    const title = isAr ? "مهام دراسية معلقة 🎯" : "Pending Study Tasks 🎯";
    const body = isAr
      ? `لديك ${count} ${count === 1 ? "مهمة دراسية متأخرة" : "مهام دراسية متأخرة"} تحتاج إلى إنجاز.`
      : `You have ${count} overdue study ${taskWord} to complete.`;

    const shown = sendLocalNotification({
      title,
      body,
      tag: "overdue_tasks",
      href: "/plan",
    });
    if (shown) return { notified: true, reason: "overdue_tasks" };
  }

  return { notified: false };
}
