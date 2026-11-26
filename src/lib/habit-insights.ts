// ─── Peak Productivity & Habit Analyzer ──────────────────────────────────
// Pure, client-side analysis over rows already in IndexedDB (studySessions,
// reviewLogs). No Dexie here: src/hooks/use-habit-insights.ts reads and
// feeds this module, tests feed it fixtures. All day/hour math is LOCAL time
// (a 4 AM review counts as 4 AM where the learner lives, not UTC).
//
// Shapes are structural (Date | string) so real Dexie records, backup
// imports, and test fixtures all fit without a cast.

const DAY_MS = 24 * 60 * 60 * 1000;
/** Rolling window for subject shares (product spec: last 30 days). */
export const SUBJECT_WINDOW_DAYS = 30;

export interface InsightSession {
  subjectId?: string | null;
  startedAt: Date | string;
  durationMin: number;
  completed?: boolean;
}

export interface InsightReview {
  reviewedAt: Date | string;
  /** FSRS grade 0..5. Missing (old rows) counts as success rather than
   *  silently failing every legacy review. */
  quality?: number | null;
}

// ─── Day keys & streaks (shared with the gamification engine) ───────────

// Canonical implementation: lib/day-key.ts (shared with stats/streak.ts
// and data/stats.ts). Re-exported here so existing imports keep one path.
import { dayKey } from "./day-key";
export { dayKey };

function parseDayKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function toMs(d: Date | string): number {
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? t : NaN;
}

/**
 * Every local day the learner showed up: any logged session OR any review
 * counts. Streaks measure showing up, so an incomplete session still marks
 * the day (unlike XP, which only pays for completed focus).
 */
export function collectActiveDayKeys(
  sessions: Pick<InsightSession, "startedAt">[],
  reviews: Pick<InsightReview, "reviewedAt">[]
): Set<string> {
  const keys = new Set<string>();
  for (const s of sessions) {
    const t = toMs(s.startedAt);
    if (!Number.isNaN(t)) keys.add(dayKey(new Date(t)));
  }
  for (const r of reviews) {
    const t = toMs(r.reviewedAt);
    if (!Number.isNaN(t)) keys.add(dayKey(new Date(t)));
  }
  return keys;
}

/**
 * Current and best consecutive-day streaks from a set of local day keys.
 * Current follows the app's streak convention (lib/stats/streak.ts): a day
 * with no activity yet does not break the streak until midnight passes, so
 * with no activity today we still count from yesterday.
 *
 * DST-safe: consecutive is decided by calendar day, not by subtracting
 * timestamps (a 23h or 25h day must still be "one day").
 */
export function streaksFromDayKeys(
  activeDays: Iterable<string>,
  now: Date = new Date()
): { current: number; best: number } {
  const days = new Set<string>();
  for (const key of activeDays) {
    if (parseDayKey(key)) days.add(key);
  }
  if (days.size === 0) return { current: 0, best: 0 };

  // Current: walk backwards from today (or yesterday if today is empty).
  let current = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(dayKey(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Best: longest run in the ascending set.
  const sorted = [...days]
    .map((k) => parseDayKey(k)!)
    .sort((a, b) => a.getTime() - b.getTime());
  let best = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const deltaDays = Math.round(
      (sorted[i].getTime() - sorted[i - 1].getTime()) / DAY_MS
    );
    run = deltaDays === 1 ? run + 1 : 1;
    if (run > best) best = run;
  }

  return { current, best: Math.max(best, current) };
}

// ─── Peak focus window ──────────────────────────────────────────────────

export interface PeakFocusWindow {
  /** Window start hour, 0..23 (local). */
  startHour: number;
  /** Window end hour, 0..23 (start + 2, wrapping past midnight). */
  endHour: number;
  /** "4:00 AM - 6:00 AM" (ASCII hyphen, never an en/em dash). */
  label: string;
  /** Reviews + sessions that landed inside the window. */
  eventCount: number;
  /** 0..1: share of those events that succeeded (review >= 3, session completed). */
  successRate: number;
}

function hourLabel(h: number): string {
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

/**
 * The 2-hour window (of the 24 possible starts) holding the most study
 * EVENTS, tie-broken by how many of them succeeded. Hours wrap: 23 covers
 * 11 PM to 1 AM. Returns null when there is nothing to analyze.
 *
 * Reviews count at their reviewedAt hour, sessions at their startedAt hour.
 */
export function getPeakFocusHour(
  reviews: InsightReview[],
  sessions: InsightSession[]
): PeakFocusWindow | null {
  const totals = new Array<number>(24).fill(0);
  const successes = new Array<number>(24).fill(0);

  for (const r of reviews) {
    const t = toMs(r.reviewedAt);
    if (Number.isNaN(t)) continue;
    const h = new Date(t).getHours();
    totals[h] += 1;
    const ok = r.quality == null ? true : r.quality >= 3;
    if (ok) successes[h] += 1;
  }
  for (const s of sessions) {
    const t = toMs(s.startedAt);
    if (Number.isNaN(t)) continue;
    const h = new Date(t).getHours();
    totals[h] += 1;
    if (s.completed !== false) successes[h] += 1;
  }

  let bestStart = -1;
  let bestSuccesses = -1;
  let bestCount = 0;
  for (let start = 0; start < 24; start++) {
    const second = (start + 1) % 24;
    const count = totals[start] + totals[second];
    if (count === 0) continue;
    const ok = successes[start] + successes[second];
    // Best window: most successes, then most events. On a full tie, prefer
    // the window that STARTS on a busy hour (a lone 11 PM review belongs to
    // 11 PM, not to 10 PM), then the earliest start.
    const better =
      bestStart === -1 ||
      ok > bestSuccesses ||
      (ok === bestSuccesses && count > bestCount) ||
      (ok === bestSuccesses &&
        count === bestCount &&
        (totals[start] > totals[bestStart] ||
          (totals[start] === totals[bestStart] && start < bestStart)));
    if (better) {
      bestStart = start;
      bestSuccesses = ok;
      bestCount = count;
    }
  }
  if (bestStart === -1) return null;

  const endHour = (bestStart + 2) % 24;
  return {
    startHour: bestStart,
    endHour,
    label: `${hourLabel(bestStart)} - ${hourLabel(endHour)}`,
    eventCount: bestCount,
    successRate: bestCount > 0 ? bestSuccesses / bestCount : 0,
  };
}

// ─── Subject distribution (last 30 days) ────────────────────────────────

export interface SubjectShare {
  /** Subject id, or "unknown" for sessions with no subject (review-stats
   *  uses the same sentinel for its breakdown rows). */
  subjectId: string;
  minutes: number;
  /** 0..100, one decimal place. Shares are independent, so rounding can make
   *  them sum to 99.9 or 100.1 — display code should not force 100. */
  percent: number;
}

export function getSubjectDistribution(
  sessions: InsightSession[],
  opts: { now?: Date } = {}
): SubjectShare[] {
  const now = opts.now ?? new Date();
  const cutoff = now.getTime() - SUBJECT_WINDOW_DAYS * DAY_MS;

  const minutesById = new Map<string, number>();
  let total = 0;
  for (const s of sessions) {
    const t = toMs(s.startedAt);
    if (Number.isNaN(t) || t < cutoff) continue;
    const mins = Number(s.durationMin);
    if (!Number.isFinite(mins) || mins <= 0) continue;
    const key = s.subjectId || "unknown";
    minutesById.set(key, (minutesById.get(key) ?? 0) + mins);
    total += mins;
  }

  const shares: SubjectShare[] = [...minutesById.entries()].map(
    ([subjectId, minutes]) => ({
      subjectId,
      minutes,
      percent: total > 0 ? Math.round((minutes / total) * 1000) / 10 : 0,
    })
  );
  shares.sort(
    (a, b) => b.minutes - a.minutes || a.subjectId.localeCompare(b.subjectId)
  );
  return shares;
}

// ─── Personal bests ─────────────────────────────────────────────────────

export interface PersonalBests {
  /** Longest single focus session, in minutes (0 when there are none). */
  longestFocusMin: number;
  /** Calendar day with the most card reviews (reviews only, per spec).
   *  Ties go to the most recent day. Null when there are no reviews. */
  mostActiveDay: { date: string; count: number } | null;
  /** Consecutive study days ending today or yesterday. */
  currentStreakDays: number;
  /** Longest consecutive run of study days ever. */
  bestStreakDays: number;
}

export function getPersonalBests(
  sessions: InsightSession[],
  reviews: InsightReview[],
  now: Date = new Date()
): PersonalBests {
  let longestFocusMin = 0;
  for (const s of sessions) {
    const mins = Number(s.durationMin);
    if (Number.isFinite(mins) && mins > longestFocusMin) {
      longestFocusMin = mins;
    }
  }

  const reviewsByDay = new Map<string, number>();
  for (const r of reviews) {
    const t = toMs(r.reviewedAt);
    if (Number.isNaN(t)) continue;
    const key = dayKey(new Date(t));
    reviewsByDay.set(key, (reviewsByDay.get(key) ?? 0) + 1);
  }

  let mostActiveDay: { date: string; count: number } | null = null;
  for (const [date, count] of reviewsByDay) {
    if (!mostActiveDay || count > mostActiveDay.count) {
      mostActiveDay = { date, count };
    } else if (count === mostActiveDay.count && date > mostActiveDay.date) {
      mostActiveDay = { date, count };
    }
  }

  const streaks = streaksFromDayKeys(collectActiveDayKeys(sessions, reviews), now);

  return {
    longestFocusMin,
    mostActiveDay,
    currentStreakDays: streaks.current,
    bestStreakDays: streaks.best,
  };
}
