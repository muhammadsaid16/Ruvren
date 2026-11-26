"use client";

import { useEffect, useRef } from "react";
import { db } from "@/lib/db";
import { filterDueCards, queryDueFlashcardsRaw } from "@/lib/data/_shared";
import {
  evaluateStudyOSReminders,
  areReviewNotificationsEnabled,
} from "@/lib/notifications";
import { useAppStore } from "@/lib/store";

const CHECK_INTERVAL_MS = 60_000; // Check every 60 seconds

/**
 * Global background watcher for review and study notifications.
 * Automatically checks for cards whose nextReview timestamp has arrived or passed,
 * and triggers a native browser notification (plus Service Worker notification).
 */
export function ReviewNotificationWatcher() {
  const isCheckingRef = useRef(false);
  const lang = useAppStore((s) => s.lang);
  const langRef = useRef(lang);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;

    const checkDue = async () => {
      if (isCheckingRef.current) return;
      if (!areReviewNotificationsEnabled()) return;
      if (typeof window === "undefined" || !("Notification" in window)) return;
      if (Notification.permission !== "granted") return;

      isCheckingRef.current = true;
      try {
        const now = new Date();

        // 1. Query flashcards due at or before now
        const raw = await queryDueFlashcardsRaw(now);
        const dueCards = filterDueCards(raw, now.getTime());
        if (dueCards.length > 0) {
          // Resolve subjects for better context in notification body
          const subjectIds = Array.from(new Set(dueCards.map((c) => c.subjectId).filter(Boolean))) as string[];
          let dueSubjects: string[] = [];
          if (subjectIds.length > 0) {
            const subs = await db.subjects.where("id").anyOf(subjectIds.slice(0, 3)).toArray();
            dueSubjects = subs.map((s) => s.name);
          }

          evaluateStudyOSReminders({
            dueCardsCount: dueCards.length,
            upcomingExams: [],
            overdueTasksCount: 0,
            dueSubjects,
            lang: langRef.current,
          });
        }
      } catch {
        // Silently handle any query interruptions or Dexie closing
      } finally {
        isCheckingRef.current = false;
      }
    };

    // Run shortly after mount (allow DB and SW to initialize)
    const initialTimer = setTimeout(() => {
      checkDue();
    }, 4000);

    // Periodic check interval
    timer = setInterval(checkDue, CHECK_INTERVAL_MS);

    // Also check immediately when tab regains focus or visibility
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkDue();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onVisibilityChange);

    return () => {
      clearTimeout(initialTimer);
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onVisibilityChange);
    };
  }, []);

  return null;
}
