"use client";

// ─── useHabitInsights ────────────────────────────────────────────────────
// Reads sessions, review logs and subjects from Dexie, then runs the pure
// analyzers in lib/habit-insights.ts: peak 2-hour focus window, 30-day
// subject distribution (display names resolved here, not in the lib), and
// personal bests. Everything updates live: finish a session and the
// distribution and streaks recompute on their own.

import { useMemo } from "react";
import { db } from "@/lib/db";
import { useLiveData } from "@/lib/use-live-data";
import {
  getPeakFocusHour,
  getPersonalBests,
  getSubjectDistribution,
  type PeakFocusWindow,
  type PersonalBests,
  type SubjectShare,
} from "@/lib/habit-insights";

/** A share with its display name joined on (null = unassigned sessions). */
export interface SubjectShareView extends SubjectShare {
  name: string | null;
  color: string | null;
}

export interface UseHabitInsightsResult {
  peakFocusHour: PeakFocusWindow | null;
  subjectDistribution: SubjectShareView[];
  personalBests: PersonalBests;
  isLoading: boolean;
}

const EMPTY_BESTS: PersonalBests = {
  longestFocusMin: 0,
  mostActiveDay: null,
  currentStreakDays: 0,
  bestStreakDays: 0,
};

export function useHabitInsights(): UseHabitInsightsResult {
  const rows = useLiveData(() =>
    Promise.all([
      db.studySessions.toArray(),
      db.reviewLogs.toArray(),
      db.subjects.toArray(),
    ])
  );

  return useMemo(() => {
    if (!rows) {
      return {
        peakFocusHour: null,
        subjectDistribution: [],
        personalBests: EMPTY_BESTS,
        isLoading: true,
      };
    }
    const [sessions, reviews, subjects] = rows;
    const subjectById = new Map(subjects.map((s) => [s.id, s]));

    const distribution: SubjectShareView[] = getSubjectDistribution(sessions).map(
      (share) => {
        const subject = share.subjectId === "unknown" ? undefined : subjectById.get(share.subjectId);
        // A share whose subject was deleted still shows its minutes under a
        // neutral label rather than vanishing from the total.
        return {
          ...share,
          name: subject?.name ?? null,
          color: subject?.color ?? null,
        };
      }
    );

    return {
      peakFocusHour: getPeakFocusHour(reviews, sessions),
      subjectDistribution: distribution,
      personalBests: getPersonalBests(sessions, reviews),
      isLoading: false,
    };
  }, [rows]);
}
