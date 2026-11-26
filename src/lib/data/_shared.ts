// ─────────────────────────────────────────────────────────────────
// _shared.ts — the data layer's common ground.
//
// Dexie access, zod schemas, record types and the `include` helpers that
// mirror the Prisma shapes the page code was written against. Domain
// modules import from here so no module re-imports the same five
// dependencies itself.
//
// Split out of the former single src/app/actions.ts module.
// ─────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────
// Data layer — Dexie (IndexedDB) is the SINGLE source of truth.
// Fully local & offline, per-device. No server database.
// Function names/signatures mirror the old Prisma server actions so
// every page keeps working without import changes.
// ─────────────────────────────────────────────────────────────────

import { db, uid, type FlashcardRec } from "@/lib/db";

import { isMastered, calculateSubjectMasteryPct } from "@/lib/stats/mastery";

// ─── Date timestamp helper (handles Date | string | number safely) ───
export function toMs(d: Date | string | number | null | undefined): number {
  if (!d) return 0;
  if (d instanceof Date) return d.getTime();
  const ms = new Date(d).getTime();
  return isNaN(ms) ? 0 : ms;
}

/**
 * Query candidate due flashcards from IndexedDB. IndexedDB separates Date and
 * string key types (`number < Date < string`), so `.belowOrEqual(now)` misses
 * legacy/imported rows whose `nextReview` was stored as an ISO string. Querying
 * both key ranges keeps index speed while never silently dropping string dates.
 */
export async function queryDueFlashcardsRaw(now: Date = new Date()): Promise<FlashcardRec[]> {
  const [dateOrNumRows, stringRows] = await Promise.all([
    db.flashcards.where("nextReview").belowOrEqual(now).toArray(),
    db.flashcards.where("nextReview").aboveOrEqual("").toArray(),
  ]);
  return stringRows.length > 0 ? [...dateOrNumRows, ...stringRows] : dateOrNumRows;
}

// ─── Include helpers (mirror Prisma `include` shapes) ────────────
export async function topicInclude(topicId?: string | null) {
  if (!topicId) return null;
  const topic = await db.topics.get(topicId);
  if (!topic) return null;
  const subject = topic.subjectId ? await db.subjects.get(topic.subjectId) : undefined;
  return {
    id: topic.id,
    name: topic.name,
    subject: subject ? { id: subject.id, name: subject.name, color: subject.color } : null,
  };
}

export async function bundleInclude(bundleId?: string | null) {
  if (!bundleId) return null;
  const bundle = await db.bundles.get(bundleId);
  if (!bundle) return null;
  return { id: bundle.id, name: bundle.name, color: bundle.color };
}

export async function cardTagsInclude(cardId: string) {
  const links = await db.cardTags.where("cardId").equals(cardId).toArray();
  const out: { tag: { id: string; name: string } }[] = [];
  for (const l of links) {
    const tag = await db.tags.get(l.tagId);
    if (tag) out.push({ tag: { id: tag.id, name: tag.name } });
  }
  return out;
}

export async function noteTagsInclude(noteId: string) {
  const links = await db.noteTags.where("noteId").equals(noteId).toArray();
  const out: { tag: { id: string; name: string } }[] = [];
  for (const l of links) {
    const tag = await db.tags.get(l.tagId);
    if (tag) out.push({ tag: { id: tag.id, name: tag.name } });
  }
  return out;
}

// ─── Batched Include helpers ─────────────────────────────────────
// The per-card `topicInclude`/`bundleInclude` fan-out cost 2 IndexedDB
// round-trips per card plus 1 per bundle — roughly 6,000 transactions for the
// 2,000-card "Study All Due" slice. These resolve a whole page of cards with
// a fixed number of bulk reads and join in memory.

export type TopicLite = {
  id: string;
  name: string;
  subject: { id: string; name: string; color: string } | null;
} | null;

export type BundleLite = { id: string; name: string; color: string } | null;

export async function topicIncludeBatch(
  topicIds: (string | null | undefined)[]
): Promise<Map<string, TopicLite>> {
  const ids = [...new Set(topicIds.filter((id): id is string => !!id))];
  const topics = await db.topics.bulkGet(ids);
  const subjectIds = [
    ...new Set(topics.map((t) => t?.subjectId).filter((id): id is string => !!id)),
  ];
  const subjects = await db.subjects.bulkGet(subjectIds);
  const subjectById = new Map(
    subjects.filter((s): s is NonNullable<typeof s> => !!s).map((s) => [s.id, s])
  );

  const out = new Map<string, TopicLite>();
  ids.forEach((id, i) => {
    const topic = topics[i];
    if (!topic) {
      out.set(id, null);
      return;
    }
    const subject = topic.subjectId ? subjectById.get(topic.subjectId) : undefined;
    out.set(id, {
      id: topic.id,
      name: topic.name,
      subject: subject ? { id: subject.id, name: subject.name, color: subject.color } : null,
    });
  });
  return out;
}

export async function bundleIncludeBatch(
  bundleIds: (string | null | undefined)[]
): Promise<Map<string, BundleLite>> {
  const ids = [...new Set(bundleIds.filter((id): id is string => !!id))];
  const bundles = await db.bundles.bulkGet(ids);
  const out = new Map<string, BundleLite>();
  ids.forEach((id, i) => {
    const b = bundles[i];
    out.set(id, b ? { id: b.id, name: b.name, color: b.color } : null);
  });
  return out;
}

export async function subjectCounts(subjectId: string) {
  const topics = await db.topics.where("subjectId").equals(subjectId).toArray();
  const topicIds = new Set(topics.map((t) => t.id));
  const topicIdsList = Array.from(topicIds);

  const [cardsBySubject, cardsByTopic, sessionRecs, allExams] = await Promise.all([
    db.flashcards.where("subjectId").equals(subjectId).toArray(),
    topicIdsList.length ? db.flashcards.where("topicId").anyOf(topicIdsList).toArray() : [],
    db.studySessions.where("subjectId").equals(subjectId).toArray(),
    db.exams.toArray(),
  ]);

  // Deduplicate cards by ID
  const cardMap = new Map<string, FlashcardRec>();
  for (const c of cardsBySubject) cardMap.set(c.id, c);
  for (const c of cardsByTopic) cardMap.set(c.id, c);
  const cardRecs = Array.from(cardMap.values());

  const completedExams = allExams.filter(
    (e) => e.status === "completed" && (
      (e.subjectIds && e.subjectIds.includes(subjectId)) ||
      (e.topicIds && e.topicIds.some((tid) => topicIds.has(tid)))
    )
  );

  const masteryPct = calculateSubjectMasteryPct(cardRecs, completedExams);

  // Determine latest activity date across study sessions, completed exams, and review logs
  let lastStudiedAt: Date | null = null;

  for (const s of sessionRecs) {
    const d = new Date(s.startedAt);
    if (!lastStudiedAt || d > lastStudiedAt) lastStudiedAt = d;
  }

  for (const e of completedExams) {
    const d = new Date(e.completedAt || e.startedAt);
    if (!lastStudiedAt || d > lastStudiedAt) lastStudiedAt = d;
  }

  const cardIds = cardRecs.map((c) => c.id);
  if (cardIds.length > 0) {
    const logs = await db.reviewLogs.where("flashcardId").anyOf(cardIds).toArray();
    for (const l of logs) {
      const d = new Date(l.reviewedAt);
      if (!lastStudiedAt || d > lastStudiedAt) lastStudiedAt = d;
    }
  }

  return {
    topics: topics.length,
    flashcards: cardRecs.length,
    studySessions: sessionRecs.length,
    minutes: sessionRecs.reduce((a, s) => a + (s.durationMin ?? 0), 0),
    lastStudiedAt,
    mastered: cardRecs.filter(isMastered).length,
    masteryPct,
  };
}

export async function topicCounts(topicId: string) {
  const [resources, notes, flashcards] = await Promise.all([
    db.resources.where("topicId").equals(topicId).count(),
    db.notes.where("topicId").equals(topicId).count(),
    db.flashcards.where("topicId").equals(topicId).count(),
  ]);
  return { resources, notes, flashcards };
}

export async function upsertTag(name: string): Promise<{ id: string; name: string }> {
  // Normalize so "Verbs", "verbs " and "VERBS" share one row (`&name` is unique).
  const clean = name.trim().toLowerCase();
  const existing = await db.tags.where("name").equals(clean).first();
  if (existing) return existing;
  try {
    const tag = { id: uid(), name: clean };
    await db.tags.add(tag);
    return tag;
  } catch {
    // Lost a concurrent insert race on the unique index — re-read the winner.
    const winner = await db.tags.where("name").equals(clean).first();
    if (winner) return winner;
    throw new Error(`Could not create tag "${clean}"`);
  }
}

// ── Re-exported so each domain module has a single import source ──
export { z } from "zod";
export { db, uid, deleteMatching, deleteWithTombstones } from "@/lib/db";
export type { SubjectRec, TopicRec, NoteRec, BundleRec, FlashcardRec, StudySessionRec, ReviewLogRec, PomoPresetRec, GoalRec, MilestoneRec, GoalHorizon, GoalStatus, GoalRepeat, CardKind, ExamRec, ExamQuestionRec, TaskRec, SessionActivity, CardImageRec } from "@/lib/db";
export { cardKind, cleanChoices, cleanDistractors, extractClozeAnswers, getChoiceOptions, isCloze, unmaskCloze } from "@/lib/card-kinds";
export { deriveFsrsStateFromLogs, fsrsStateOf, gradeFromQuality, normalizeRetention, retrievability, stepFsrs } from "@/lib/fsrs";
export { buildQuestionSpecs, gradeAnswer, pickExamCards, scoreExam } from "@/lib/exam";
export { getCardImage } from "@/lib/card-images";
export { computeWeaknessSignals, examEvidenceFromQuestions } from "@/lib/weakness";
export { getCardTraceability, getExamTraceability, getTopicGraph } from "@/lib/relations";
export { byDueDateAsc, filterDueCards, isDueCard } from "@/lib/review-queue";
export { isCorrect } from "@/lib/card-status";
export { isMastered, calculateSubjectMasteryPct } from "@/lib/stats/mastery";
export { subjectSchema, subjectUpdateSchema, topicSchema, noteSchema, bundleSchema, bundleCardSchema, flashcardCreateSchema, flashcardUpdateSchema, importBatchSchema, pomoPresetSchema } from "@/lib/validations";
export type { SubjectInput, PomoPresetInput } from "@/lib/validations";
