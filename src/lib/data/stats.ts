// ─────────────────────────────────────────────────────────────────
// stats.ts — the stats domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { db, isDueCard, noteTagsInclude, toMs, topicCounts } from "./_shared";
import { computeStreak } from "@/lib/stats/streak";

// ─── Dashboard Stats ──────────────────────────────────────────────
export async function getDashboardStats() {
  const [subjectCount, topics, flashcards, sessions, subjects] = await Promise.all([
    db.subjects.count(),
    db.topics.count(),
    db.flashcards.toArray(),
    db.studySessions.orderBy("startedAt").reverse().toArray(),
    db.subjects.toArray(),
  ]);
  const now = Date.now();
  const dueCards = flashcards.filter((c) => isDueCard(c, now)).length;
  const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMin, 0);
  const recent = sessions.slice(0, 5);
  const recentSessions = await Promise.all(
    recent.map(async (s) => {
      const subject = s.subjectId ? await db.subjects.get(s.subjectId) : undefined;
      return {
        ...s,
        subject: subject ? { name: subject.name, color: subject.color } : null,
      };
    })
  );
  // Per-subject breakdown for the dashboard shortcut grid
  const nowMs = Date.now();
  const subjectBreakdown = await Promise.all(
    subjects.map(async (subj) => {
      const cards = flashcards.filter((c) => c.subjectId === subj.id);
      return {
        id: subj.id,
        name: subj.name,
        color: subj.color,
        cardCount: cards.length,
        dueCount: cards.filter((c) => isDueCard(c, nowMs)).length,
      };
    })
  );
  return {
    totalSubjects: subjectCount,
    totalTopics: topics,
    totalFlashcards: flashcards.length,
    totalSessions: sessions.length,
    dueCards,
    totalMinutes,
    recentSessions,
    subjectBreakdown,
  };
}

// ─── getWeeklyAnalytics — dashboard chart + deadline data ──────────
export interface WeeklyAnalyticsResult {
  weekDays: { label: string; minutes: number }[];
  deadlines: {
    subjectId: string;
    subjectName: string;
    color: string;
    dueCount: number;
    overdueDays: number;
  }[];
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export async function getWeeklyAnalytics(): Promise<WeeklyAnalyticsResult> {
  const [sessions, flashcards, subjects] = await Promise.all([
    db.studySessions.toArray(),
    db.flashcards.toArray(),
    db.subjects.toArray(),
  ]);

  // Last 7 days, Monday-first
  const now = new Date();
  const todayIdx = (now.getDay() + 6) % 7; // Mon=0 … Sun=6
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - todayIdx);

  const minutes = Array(7).fill(0) as number[];
  // Day offset in LOCAL calendar days, not raw ms / 24h: a DST transition makes
  // some days 23h or 25h, so the ms division mis-buckets the boundary hours
  // (Egypt observes DST — this fires twice a year).
  const dayOffset = (d: Date) => {
    const a = new Date(d); a.setHours(0, 0, 0, 0);
    return Math.round((a.getTime() - monday.getTime()) / 86_400_000);
  };
  for (const s of sessions) {
    const d = new Date(s.startedAt);
    if (d >= monday) {
      const idx = dayOffset(d);
      if (idx >= 0 && idx < 7) minutes[idx] += s.durationMin;
    }
  }
  // Build Monday-first labels aligned with index 0 = monday
  const weekDays = DAY_LABELS.map((label, i) => ({ label, minutes: minutes[i] }));

  // Deadlines per subject (due cards + oldest overdue)
  const nowMs = Date.now();
  const bySubject = new Map<string, { due: number; oldest: number }>();
  for (const c of flashcards) {
    if (!c.subjectId) continue;
    if (isDueCard(c, nowMs)) {
      const entry = bySubject.get(c.subjectId) ?? { due: 0, oldest: 0 };
      entry.due += 1;
      entry.oldest = Math.max(entry.oldest, nowMs - toMs(c.nextReview));
      bySubject.set(c.subjectId, entry);
    }
  }
  const deadlines = [...bySubject.entries()]
    .map(([subjectId, e]) => {
      const subj = subjects.find((s) => s.id === subjectId);
      return {
        subjectId,
        subjectName: subj?.name ?? "Unknown",
        color: subj?.color ?? "#64748B",
        dueCount: e.due,
        overdueDays: Math.floor(e.oldest / 86_400_000),
      };
    })
    .sort((a, b) => b.dueCount - a.dueCount);

  return { weekDays, deadlines };
}

// Expose today's minutes/streak/cards through the existing stats action too.
// getDashboardStats already returns totals; we extend it minimally here via a
// second helper so page.tsx can read both in parallel.
export async function getTodayProgress() {
  const [sessions, reviews] = await Promise.all([
    db.studySessions.toArray(),
    db.reviewLogs.toArray(),
  ]);
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const minutesToday = sessions
    .filter((s) => new Date(s.startedAt) >= startOfDay)
    .reduce((a, s) => a + s.durationMin, 0);
  const cardsReviewedToday = reviews.filter(
    (r) => new Date(r.reviewedAt) >= startOfDay
  ).length;
  // Streak is based on REVIEW DAYS, not session days. A user can review cards
  // without starting a "session" and that should still count.
  const streakDays = computeStreak(reviews, now);
  return { minutesToday, cardsReviewedToday, streakDays };
}

/** Returns all review logs (oldest first). For the heatmap + stats page. */
export async function getAllReviewLogs() {
  return db.reviewLogs.orderBy("reviewedAt").toArray();
}

// ─── Global Queries (for Notes page) ─────────────────────────────
export async function getAllTopics() {
  const all = await db.topics.orderBy("createdAt").reverse().toArray();
  return Promise.all(
    all.map(async (t) => {
      const subject = t.subjectId ? await db.subjects.get(t.subjectId) : undefined;
      return {
        ...t,
        subject: subject ? { id: subject.id, name: subject.name, color: subject.color } : null,
        _count: await topicCounts(t.id),
      };
    })
  );
}

export async function getAllNotes() {
  const all = await db.notes.toArray();
  all.sort((a, b) =>
    Number(b.isPinned) - Number(a.isPinned) || toMs(b.updatedAt) - toMs(a.updatedAt)
  );
  return Promise.all(
    all.map(async (n) => {
      const topic = n.topicId ? await db.topics.get(n.topicId) : undefined;
      let topicInc: { id: string; name: string; subject: { name: string; color: string } | null } | null = null;
      if (topic) {
        const subject = topic.subjectId ? await db.subjects.get(topic.subjectId) : undefined;
        topicInc = {
          id: topic.id,
          name: topic.name,
          subject: subject ? { name: subject.name, color: subject.color } : null,
        };
      }
      return { ...n, tags: await noteTagsInclude(n.id), topic: topicInc };
    })
  );
}

