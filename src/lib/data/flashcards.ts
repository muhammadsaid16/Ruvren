// ─────────────────────────────────────────────────────────────────
// flashcards.ts — the flashcards domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { bundleInclude, bundleIncludeBatch, byDueDateAsc, cardKind, cardTagsInclude, cleanChoices, cleanDistractors, db, deleteMatching, deleteWithTombstones, deriveFsrsStateFromLogs, extractClozeAnswers, filterDueCards, flashcardCreateSchema, flashcardUpdateSchema, getChoiceOptions, gradeFromQuality, isCloze, normalizeRetention, queryDueFlashcardsRaw, retrievability, stepFsrs, fsrsStateOf, toMs, topicInclude, topicIncludeBatch, uid, unmaskCloze, upsertTag, z } from "./_shared";
import { useAppStore } from "@/lib/store";
import type { CardKind, FlashcardRec, ReviewLogRec } from "./_shared";

// ─── Flashcards ───────────────────────────────────────────────────
export async function getFlashcards(topicId?: string, subjectId?: string) {
  // topicId goes through its index; subjectId stays in memory to preserve the
  // original AND semantics when both are supplied.
  let cards = topicId
    ? await db.flashcards.where("topicId").equals(topicId).toArray()
    : await db.flashcards.toArray();
  if (subjectId) cards = cards.filter((c) => c.subjectId === subjectId);
  cards.sort(byDueDateAsc);
  const topics = await topicIncludeBatch(cards.map((c) => c.topicId));
  return cards.map((c) => ({
    ...c,
    topic: c.topicId ? topics.get(c.topicId) ?? null : null,
  }));
}

export async function getDueFlashcards() {
  const now = new Date();
  const raw = await queryDueFlashcardsRaw(now);
  const due = filterDueCards(raw, now.getTime()).slice(0, 20);
  const topics = await topicIncludeBatch(due.map((c) => c.topicId));
  return due.map((c) => ({
    ...c,
    topic: c.topicId ? topics.get(c.topicId) ?? null : null,
  }));
}

// All due cards across every bundle (for "Study All Due").
export async function getAllDueFlashcards() {
  const now = new Date();
  const raw = await queryDueFlashcardsRaw(now);
  const due = filterDueCards(raw, now.getTime()).slice(0, 2000);
  const [topics, bundles] = await Promise.all([
    topicIncludeBatch(due.map((c) => c.topicId)),
    bundleIncludeBatch(due.map((c) => c.bundleId)),
  ]);
  return due.map((c) => ({
    ...c,
    topic: c.topicId ? topics.get(c.topicId) ?? null : null,
    bundle: c.bundleId ? bundles.get(c.bundleId) ?? null : null,
  }));
}

export async function createFlashcard(data: {
  topicId: string;
  subjectId?: string;
  front: string;
  back: string;
  frontDescription?: string | null;
  backDescription?: string | null;
  description?: string | null;
  meaning?: string | null;
  example?: string | null;
  type?: string | null;
  difficulty?: number;
  kind?: CardKind;
  choices?: string[];
}) {
  // If kind is cloze and back was omitted, auto-derive from cloze blanks or unmasked front
  if (data.kind === "cloze" && (!data.back || !data.back.trim()) && data.front) {
    const blanks = extractClozeAnswers(data.front);
    data.back = blanks.length > 0 ? blanks.join(", ") : unmaskCloze(data.front);
  }
  // If kind is choice and back was omitted, default to first choice
  if (data.kind === "choice" && (!data.back || !data.back.trim()) && data.choices?.length) {
    const cleaned = cleanChoices(data.choices);
    if (cleaned.length > 0) data.back = cleaned[0];
  }
  const parsed = flashcardCreateSchema.parse(data);
  const kind = parsed.kind ?? "basic";
  const distractors = kind === "choice" ? cleanDistractors(parsed.choices ?? [], parsed.back) : [];
  const totalChoiceOptions = kind === "choice" ? getChoiceOptions(parsed.back, parsed.choices ?? []) : [];
  if (kind === "cloze" && !isCloze(parsed.front)) {
    throw new Error("Cloze cards need at least one {{blank}} in the question.");
  }
  if (kind === "choice" && totalChoiceOptions.length < 2) {
    throw new Error("Choice cards need at least 2 options.");
  }
  const now = new Date();
  const card: FlashcardRec = {
    id: uid(),
    topicId: parsed.topicId,
    subjectId: parsed.subjectId ?? null,
    bundleId: null,
    front: parsed.front,
    back: parsed.back,
    frontDescription: parsed.frontDescription ?? null,
    backDescription: parsed.backDescription ?? parsed.description ?? null,
    description: parsed.description ?? parsed.backDescription ?? null,
    meaning: parsed.meaning ?? null,
    example: parsed.example ?? null,
    type: parsed.type ?? null,
    difficulty: parsed.difficulty ?? 1,
    kind,
    choices: kind === "choice" ? distractors : null,
    easeFactor: 2.5,
    intervalDays: 0,
    nextReview: now, // immediately due
    lastReview: null,
    reviewCount: 0,
    consecutiveAgain: 0,
    isLeech: false,
    createdAt: now,
    updatedAt: now,
  };
  await db.flashcards.add(card);
  return card;
}

export async function updateFlashcard(
  id: string,
  data: { front?: string; back?: string; topicId?: string; tags?: string[]; frontDescription?: string | null; backDescription?: string | null; description?: string | null; meaning?: string | null; example?: string | null; type?: string | null; kind?: CardKind; choices?: string[] }
) {
  const parsed = flashcardUpdateSchema.parse(data);
  // Validate kind-specific rules against the merged front/choices so a
  // kind change can't strand a card in an unrunnable state.
  const current = await db.flashcards.get(id);
  const nextKind = parsed.kind ?? cardKind(current ?? {});
  const nextFront = parsed.front ?? current?.front ?? "";
  const nextBack = parsed.back ?? current?.back ?? "";
  const rawChoices = parsed.choices !== undefined ? parsed.choices : (current?.choices ?? []);
  const distractors = cleanDistractors(rawChoices, nextBack);
  const totalChoiceOptions = getChoiceOptions(nextBack, rawChoices);
  if (nextKind === "cloze" && !isCloze(nextFront)) {
    throw new Error("Cloze cards need at least one {{blank}} in the question.");
  }
  if (nextKind === "choice" && totalChoiceOptions.length < 2) {
    throw new Error("Choice cards need at least 2 options.");
  }
  const { tags, ...rest } = parsed;
  // Legacy compat: keep description and backDescription mirrored
  const normalizedRest: Record<string, unknown> = { ...rest };
  if (parsed.description !== undefined && parsed.description !== null && parsed.backDescription === undefined) {
    normalizedRest.backDescription = parsed.description;
  } else if (parsed.backDescription !== undefined && parsed.backDescription !== null && parsed.description === undefined) {
    normalizedRest.description = parsed.backDescription;
  }
  await db.flashcards.update(id, {
    ...normalizedRest,
    ...(parsed.kind !== undefined ? { kind: parsed.kind } : {}),
    ...(parsed.choices !== undefined ? { choices: nextKind === "choice" ? distractors : null } : {}),
    // Switching away from choice drops stale distractors.
    ...(parsed.kind !== undefined && parsed.kind !== "choice" ? { choices: null } : {}),
    updatedAt: new Date(),
  });
  if (tags) await setCardTags(id, tags);
  return db.flashcards.get(id);
}

// (The legacy reviewFlashcard() was removed — it had drifted from
// reviewFlashcardWithLog: no lapse reset, no leech tracking, no ReviewLog,
// which corrupted scheduling and made reviews invisible to streaks/heatmaps.)

// ─── Flashcard Management (MANAGE ALL) ──────────────────────────
/**
 * Cards by an explicit id list, in the order asked for, missing ids skipped.
 * Used by targeted practice (exam mistakes) — an intentional card set, not a
 * due-date query, so none of the due filters apply.
 */
export async function getFlashcardsByIds(ids: string[]): Promise<FlashcardRec[]> {
  if (ids.length === 0) return [];
  const rows = await db.flashcards.bulkGet(ids);
  return rows.filter((c): c is FlashcardRec => Boolean(c));
}

export async function getAllFlashcards() {
  const all = await db.flashcards.toArray();
  all.sort((a, b) => a.reviewCount - b.reviewCount || toMs(b.createdAt) - toMs(a.createdAt));
  const cards = all.slice(0, 2000);
  return Promise.all(
    cards.map(async (c) => ({
      ...c,
      topic: await topicInclude(c.topicId),
      bundle: await bundleInclude(c.bundleId),
      tags: await cardTagsInclude(c.id),
    }))
  );
}

export async function deleteFlashcard(id: string) {
  const card = await db.flashcards.get(id);
  await deleteMatching("cardTags", db.cardTags.where("cardId").equals(id));
  await deleteMatching("reviewLogs", db.reviewLogs.where("flashcardId").equals(id));
  await deleteMatching("cardImages", db.cardImages.where("cardId").equals(id));
  if (card) await deleteWithTombstones("flashcards", [id]);
  return card;
}

/** Undo helper: reinsert an EXACT snapshot of a deleted card (id, SM-2
 * state, tags, topic/bundle links) so undo doesn't reset scheduling. */
export async function getCardTagLinks(cardId: string) {
  return db.cardTags.where("cardId").equals(cardId).toArray();
}

export async function restoreFlashcard(
  card: FlashcardRec,
  tagIds: { cardId: string; tagId: string }[]
) {
  await db.flashcards.put(card);
  if (tagIds.length) await db.cardTags.bulkPut(tagIds);
}

export async function getFlashcardSnapshot(id: string): Promise<FlashcardRec | null> {
  return (await db.flashcards.get(id)) ?? null;
}

// ─── Card tag helpers ────────────────────────────────────────
export async function setCardTags(cardId: string, tagNames: string[]) {
  await deleteMatching("cardTags", db.cardTags.where("cardId").equals(cardId));
  for (const name of tagNames) {
    const tag = await upsertTag(name);
    await db.cardTags.add({ cardId, tagId: tag.id });
  }
}

// ─── Review with Logging + Leech Detection (FSRS — the single scheduler) ───
// Contract 1 (lib/contracts.ts): the signature never changed when SM-2 was
// replaced — every caller (review pages, exam feeding, offline sync) keeps
// working. Internals are pure FSRS-4.5 (lib/fsrs.ts).
/** Upper bound on a recorded answer latency (ms). A tab left open, a
 *  backgrounded PWA, or a break mid-card would otherwise log an "answer" that
 *  took hours and wreck every average built on this field. 30 minutes is far
 *  beyond any honest single-card answer. */
const MAX_RECORDED_LATENCY_MS = 30 * 60 * 1000;

export async function reviewFlashcardWithLog(
  id: string,
  quality: number,
  targetRetention?: number,
  /** Epoch ms when the card was shown, for latency capture. Omit when the
   *  caller has no display timestamp. */
  shownAt?: number
) {
  const q = z.number().int().min(0).max(5).parse(quality);
  const card = await db.flashcards.get(id);
  if (!card) throw new Error("Flashcard not found");
  const now = Date.now();
  const retention = normalizeRetention(targetRetention ?? useAppStore.getState().targetRetention);

  // Lazy migration: a card not yet touched since the SM-2 era derives its
  // FSRS state from the legacy fields + real review history, once, here.
  // Nothing is deleted; the legacy fields stay as the migration's source.
  let state;
  if (
    typeof card.fsrsStability === "number" &&
    typeof card.fsrsDifficulty === "number" &&
    typeof card.fsrsLapses === "number"
  ) {
    state = fsrsStateOf(card);
  } else {
    const logs = await db.reviewLogs.where("flashcardId").equals(id).toArray();
    state = deriveFsrsStateFromLogs(
      {
        intervalDays: card.intervalDays,
        easeFactor: card.easeFactor,
        reviewCount: card.reviewCount,
        consecutiveAgain: card.consecutiveAgain,
        lastReview: card.lastReview ?? null,
      },
      logs.map((l) => ({ quality: l.quality, reviewedAt: l.reviewedAt }))
    );
  }

  const grade = gradeFromQuality(q);
  // The recall probability the card had AT review time — logged for the
  // calibration chart (predicted vs actual retention).
  const first = state.lastReview === null;
  const rAtReview = first
    ? 1
    : retrievability(state.stability, Math.max((now - (state.lastReview as number)) / 86_400_000, 0));
  const step = stepFsrs(state, grade, now, retention);

  // Keep the legacy fields coherent for display/backup (they no longer
  // drive scheduling): interval mirrors the FSRS interval, EF eases with
  // the grade so "hardest cards" style views stay meaningful.
  // A lapse keeps the short relearning step (minutes, not a day out), so
  // nextReview matches what the Again button promises; mastery reads use
  // fsrsStability, not intervalDays, so a 10-minute step can't cap it.
  const efDelta = grade === "again" ? -0.2 : grade === "hard" ? -0.05 : grade === "easy" ? 0.1 : 0;
  const newEF = Math.min(3.2, Math.max(1.3, card.easeFactor + efDelta));
  const newInterval = Math.min(step.intervalDays, 365);

  const nextReview = new Date(now + newInterval * 86_400_000);

  // Leech detection unchanged: 5 consecutive Again → flag.
  const newConsecutive = grade === "again" ? card.consecutiveAgain + 1 : 0;
  const isLeech = newConsecutive >= 5;

  await db.flashcards.update(id, {
    easeFactor: newEF,
    intervalDays: newInterval,
    fsrsStability: step.next.stability,
    fsrsDifficulty: step.next.difficulty,
    fsrsLapses: step.next.lapses,
    nextReview,
    lastReview: new Date(now),
    reviewCount: card.reviewCount + 1,
    difficulty: q,
    consecutiveAgain: newConsecutive,
    isLeech,
    updatedAt: new Date(now),
  });

  // Log the review. Latency is only recorded when a caller supplied a
  // display timestamp, and is clamped so a tab left open overnight can't
  // write a multi-hour "answer time" that would poison the averages.
  const log: ReviewLogRec = {
    id: uid(),
    flashcardId: id,
    quality: q,
    reviewedAt: new Date(now),
    retrievability: rAtReview,
    ...(shownAt != null && now >= shownAt
      ? { durationMs: Math.min(now - shownAt, MAX_RECORDED_LATENCY_MS) }
      : {}),
  };
  await db.reviewLogs.add(log);

  return db.flashcards.get(id);
}

// ─── Leech Cards ──────────────────────────────────────────────
export async function getLeechCards(bundleId?: string) {
  // IndexedDB can't index booleans, so filter in JS.
  let cards = (await db.flashcards.toArray()).filter((c) => c.isLeech === true);
  if (bundleId) cards = cards.filter((c) => c.bundleId === bundleId);
  return Promise.all(
    cards.map(async (c) => ({
      ...c,
      topic: await topicInclude(c.topicId),
      bundle: await bundleInclude(c.bundleId),
    }))
  );
}

// ─── Practice-mode rating: log WITHOUT mutating SM-2 ─────────
// Practice serves not-yet-due cards; writing their review would advance/reset
// real schedules (a +30d card practiced today got rescheduled as if reviewed).
// Log the activity (streak/heatmap) but keep scheduling untouched.
export async function logReviewOnly(id: string, quality: number, shownAt?: number) {
  const q = z.number().int().min(0).max(5).parse(quality);
  const card = await db.flashcards.get(id);
  if (!card) throw new Error("Flashcard not found");
  const now = Date.now();
  const log: ReviewLogRec = {
    id: uid(),
    flashcardId: id,
    quality: q,
    reviewedAt: new Date(now),
    ...(shownAt != null && now >= shownAt
      ? { durationMs: Math.min(now - shownAt, MAX_RECORDED_LATENCY_MS) }
      : {}),
  };
  await db.reviewLogs.add(log);
  return db.flashcards.get(id);
}

export async function unLeechCard(id: string) {
  await db.flashcards.update(id, { isLeech: false, consecutiveAgain: 0, updatedAt: new Date() });
  return db.flashcards.get(id);
}

// ─── Heatmap & Streak ─────────────────────────────────────────
export async function getHeatmapData() {
  const ninetyDaysAgo = new Date();
  ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
  const logs = await db.reviewLogs
    .where("reviewedAt")
    .aboveOrEqual(ninetyDaysAgo)
    .toArray();

  const counts = new Map<string, number>();
  for (const log of logs) {
    // Local date (not UTC) so buckets align with the user's midnight
    const d = new Date(log.reviewedAt);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([date, count]) => ({ date, count }));
}

export async function getStreak() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const lookback = new Date(today);
  lookback.setDate(lookback.getDate() - 365);
  const logs = await db.reviewLogs.where("reviewedAt").aboveOrEqual(lookback).toArray();

  const reviewDates = new Set<string>();
  for (const log of logs) {
    // Local date bucketing — UTC shifted late-evening reviews to "tomorrow"
    // in positive-offset timezones (e.g. UTC+3), silently breaking streaks.
    const d = new Date(log.reviewedAt);
    reviewDates.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  }

  // Yesterday-grace (parity with lib/stats computeStreak + getTodayProgress):
  // no review yet today → the streak is still alive if yesterday was active.
  // Without this, the streak showed 0 every morning until the first review.
  let streak = 0;
  const checkDate = new Date(today);
  const keyOf = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (!reviewDates.has(keyOf(checkDate))) checkDate.setDate(checkDate.getDate() - 1);
  while (reviewDates.has(keyOf(checkDate))) {
    streak++;
    checkDate.setDate(checkDate.getDate() - 1);
  }
  return streak;
}

// ─── Reset card progress (used by bulk reset + hardest-cards table) ──
export async function batchResetCardProgress(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const now = new Date();
  await db.flashcards.where("id").anyOf(ids).modify({
    easeFactor: 2.5,
    intervalDays: 1,
    fsrsStability: null,
    fsrsDifficulty: null,
    fsrsLapses: null,
    nextReview: now,
    lastReview: undefined,
    reviewCount: 0,
    consecutiveAgain: 0,
    isLeech: false,
    updatedAt: now,
  });
  // Clear review history so the card drops from Hardest cards (accuracy is computed from logs).
  await deleteMatching("reviewLogs", db.reviewLogs.where("flashcardId").anyOf(ids));
  return ids.length;
}

