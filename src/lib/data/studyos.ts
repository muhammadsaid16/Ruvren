// ─────────────────────────────────────────────────────────────────
// studyos.ts — the studyos domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { buildQuestionSpecs, computeWeaknessSignals, db, deleteMatching, deleteWithTombstones, examEvidenceFromQuestions, getCardImage, getCardTraceability, getExamTraceability, getTopicGraph, gradeAnswer, isCorrect, pickExamCards, scoreExam, uid } from "./_shared";
import type { CardImageRec, ExamQuestionRec, ExamRec, FlashcardRec, TaskRec } from "./_shared";
import { logReviewOnly, reviewFlashcardWithLog } from "./flashcards";
import { getStudySessions } from "./sessions";

// ─── Study OS: Exams ─────────────────────────────────────────────
// Feeding follows Contract 5 (lib/contracts.ts) exactly: wrong → real
// schedule lapse, correct → log-only, practice → log-only, and each
// question feeds at most once (guarded structurally — the feed happens
// inside answerExamQuestion, never in a UI retry path).

export async function createExam(setup: {
  title: string;
  subjectIds: string[];
  topicIds: string[];
  questionCount: number;
  timeLimitSec: number | null;
  practiceOnly: boolean;
  /** Build the paper from EXACTLY these cards, in this order, instead of
   *  sampling the pool. Used by the weekly diagnostic exam, where the pool is
   *  chosen by Algorithm #1 (lib/weekly-exam.ts) rather than at random.
   *  Cards not found are skipped; anything missing is simply left out. */
  cardIds?: string[];
}): Promise<ExamRec> {
  const count = Math.min(200, Math.max(1, Math.round(setup.questionCount)));
  const exam: ExamRec = {
    id: uid(),
    title: setup.title.trim().slice(0, 120) || "Exam",
    status: "in_progress",
    subjectIds: setup.subjectIds,
    topicIds: setup.topicIds,
    questionCount: count,
    timeLimitSec: setup.timeLimitSec,
    practiceOnly: setup.practiceOnly,
    scorePct: null,
    correctCount: null,
    durationSec: null,
    startedAt: new Date(),
    completedAt: null,
  };
  await db.exams.add(exam);

  // Build the question set (snapshots taken now). An explicit cardIds list is
  // authoritative — the diagnostic sampler already decided the paper, and
  // re-sampling here would silently replace its choices with random ones.
  let picked: FlashcardRec[];
  if (setup.cardIds && setup.cardIds.length > 0) {
    const byId = new Map((await db.flashcards.toArray()).map((c) => [c.id, c]));
    picked = setup.cardIds
      .map((id) => byId.get(id))
      .filter((c): c is FlashcardRec => !!c)
      .slice(0, count);
  } else {
    const pool = (await db.flashcards.toArray()).filter((c) => {
      if (setup.subjectIds.length && (!c.subjectId || !setup.subjectIds.includes(c.subjectId))) return false;
      if (setup.topicIds.length && (!c.topicId || !setup.topicIds.includes(c.topicId))) return false;
      return true;
    });
    // Shared deterministic spread + seeded shuffle (lib/exam.ts pickExamCards).
    const seed = exam.id.split("").reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 0x9e3779b9);
    picked = pickExamCards(pool, count, seed);
  }

  const specs = buildQuestionSpecs(picked);
  // Image snapshots, same rule as the text snapshots: a graded exam stays
  // displayable even if the card or its pictures change afterwards. Loaded in
  // one pass over the picked set, and only for cards that actually have one.
  const imageByCard = new Map<string, { front: CardImageRec | null; back: CardImageRec | null }>();
  await Promise.all(
    picked.map(async (card) => {
      const [front, back] = await Promise.all([
        getCardImage(card.id, "front"),
        getCardImage(card.id, "back"),
      ]);
      if (front || back) imageByCard.set(card.id, { front, back });
    })
  );
  const rows: ExamQuestionRec[] = specs.map((s, i) => {
    const img = imageByCard.get(s.flashcardId);
    return {
      id: uid(),
      examId: exam.id,
      flashcardId: s.flashcardId,
      order: i,
      frontText: s.frontText,
      backText: s.backText,
      kind: s.kind,
      choicesSnapshot: s.choicesSnapshot,
      topicId: s.topicId,
      subjectId: s.subjectId,
      answer: null,
      quality: null,
      isCorrect: null,
      answeredAt: null,
      frontImage: img?.front ?? null,
      backImage: img?.back ?? null,
    };
  });
  await db.examQuestions.bulkAdd(rows);
  // The exam actually delivered what was built (the pool may be smaller
  // than requested) — store the built count so "8/8" never renders as "8/15".
  await db.exams.update(exam.id, { questionCount: rows.length });
  return { ...exam, questionCount: rows.length };
}

export async function getExam(examId: string) {
  const exam = await db.exams.get(examId);
  if (!exam) return null;
  const questions = await db.examQuestions.where("examId").equals(examId).sortBy("order");
  return { exam, questions };
}

export async function listExams(): Promise<ExamRec[]> {
  const exams = await db.exams.orderBy("startedAt").reverse().toArray();
  return exams;
}

export async function deleteExam(examId: string): Promise<void> {
  await deleteMatching("examQuestions", db.examQuestions.where("examId").equals(examId));
  await deleteWithTombstones("exams", [examId]);
}

/**
 * Record one answer. Choice questions are auto-graded here against the
 * SNAPSHOT back text; typed/basic questions pass their self-grade through.
 * Contract 5 feeding happens exactly here — the idempotency-by-construction
 * point: once isCorrect is set, the question is graded and never re-fed.
 */
export async function answerExamQuestion(
  questionId: string,
  input: { mode: "choice"; answer: string } | { mode: "self"; quality: number }
): Promise<ExamQuestionRec> {
  const q = await db.examQuestions.get(questionId);
  if (!q) throw new Error("Question not found");
  if (q.isCorrect !== null && q.isCorrect !== undefined) return q; // already graded — idempotent

  const exam = await db.exams.get(q.examId);
  if (!exam) throw new Error("Exam not found");

  let quality: number;
  if (input.mode === "choice") {
    quality = gradeAnswer({ backText: q.backText, kind: q.kind }, { kind: "choice", answer: input.answer });
  } else {
    quality = gradeAnswer({ backText: q.backText, kind: q.kind }, { kind: "self", quality: input.quality });
  }
  const correct = isCorrect(quality);

  await db.examQuestions.update(questionId, {
    answer: input.mode === "choice" ? input.answer : null,
    quality,
    isCorrect: correct,
    answeredAt: new Date(),
  });

  // ── Contract 5 feeding ──
  // Real exam + wrong → a genuine FSRS lapse on the card (schedules it
  // sooner and feeds the weakness engine). Everything else → log-only.
  // Practice exams never touch schedules.
  if (!exam.practiceOnly && !correct) {
    try {
      await reviewFlashcardWithLog(q.flashcardId, 0);
    } catch {
      // Card may have been deleted after the exam was built — the exam
      // grade stands; the SRS feed is best-effort in that case.
    }
  } else {
    try {
      await logReviewOnly(q.flashcardId, quality);
    } catch {
      /* same — card gone; grade evidence lives on the question */
    }
  }

  const updated = await db.examQuestions.get(questionId);
  return updated!;
}

/** Abandon an in-progress exam (no scoring, no feeding beyond answered Qs). */
export async function abandonExam(examId: string): Promise<void> {
  await db.exams.update(examId, { status: "abandoned", completedAt: new Date() });
}

/** Finish the exam: compute totals from the graded questions and store them. */
export async function completeExam(examId: string): Promise<ExamRec> {
  const exam = await db.exams.get(examId);
  if (!exam) throw new Error("Exam not found");
  const questions = await db.examQuestions.where("examId").equals(examId).sortBy("order");
  const completedAt = new Date();
  const totals = scoreExam(questions, {
    startedAt: new Date(exam.startedAt).getTime(),
    completedAt: completedAt.getTime(),
    labelFor: (topicId) => {
      // Synchronous label resolution is impossible here without topics in
      // hand — completeExam resolves labels from the DB in one pass below.
      return topicId ?? "General";
    },
  });
  // Resolve human-readable labels for the breakdown (topic → subject name).
  const topics = await db.topics.toArray();
  const subjects = await db.subjects.toArray();
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const labelOf = (topicId: string | null) => {
    if (!topicId) return "General";
    const t = topicById.get(topicId);
    if (!t) return "General";
    return subjectById.get(t.subjectId)?.name ? `${subjectById.get(t.subjectId)!.name} › ${t.name}` : t.name;
  };
  totals.byTopic = totals.byTopic.map((t) => ({ ...t, label: labelOf(t.topicId) }));
  totals.weakTopics = totals.weakTopics.map((t) => ({ ...t, label: labelOf(t.topicId) }));

  await db.exams.update(examId, {
    status: "completed",
    completedAt,
    scorePct: totals.scorePct,
    correctCount: totals.correct,
    durationSec: totals.durationSec,
  });
  const updated = await db.exams.get(examId);
  return updated!;
}

/** Results bundle for the results screen (totals + questions). */
export async function getExamResults(examId: string) {
  const exam = await db.exams.get(examId);
  if (!exam) return null;
  const questions = await db.examQuestions.where("examId").equals(examId).sortBy("order");
  const topics = await db.topics.toArray();
  const subjects = await db.subjects.toArray();
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const labelOf = (topicId: string | null) => {
    if (!topicId) return "General";
    const t = topicById.get(topicId);
    if (!t) return "General";
    return subjectById.get(t.subjectId)?.name ? `${subjectById.get(t.subjectId)!.name} › ${t.name}` : t.name;
  };
  const totals = scoreExam(questions, {
    startedAt: new Date(exam.startedAt).getTime(),
    completedAt: new Date(exam.completedAt ?? Date.now()).getTime(),
    labelFor: labelOf,
  });
  return { exam, totals };
}

// ─── Study OS: Tasks ─────────────────────────────────────────────
export async function getTasks(): Promise<TaskRec[]> {
  return db.tasks.orderBy("order").toArray();
}

export async function createTask(data: {
  title: string;
  description?: string | null;
  subjectId?: string | null;
  topicId?: string | null;
  goalId?: string | null;
  examId?: string | null;
  dueDate?: Date | null;
  estimateMin?: number | null;
}): Promise<TaskRec> {
  const now = new Date();
  const count = await db.tasks.count();
  const task: TaskRec = {
    id: uid(),
    title: data.title.trim().slice(0, 200),
    description: data.description ?? null,
    status: "todo",
    order: count,
    subjectId: data.subjectId ?? null,
    topicId: data.topicId ?? null,
    goalId: data.goalId ?? null,
    examId: data.examId ?? null,
    dueDate: data.dueDate ?? null,
    estimateMin: data.estimateMin ?? null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
  await db.tasks.add(task);
  return task;
}

export async function moveTask(id: string, status: "todo" | "in_progress" | "done", index?: number): Promise<void> {
  const patch: Partial<TaskRec> = { status, updatedAt: new Date() };
  if (status === "done") patch.completedAt = new Date();
  if (status !== "done") patch.completedAt = null;
  if (index !== undefined) patch.order = index;
  await db.tasks.update(id, patch);
}

export async function deleteTask(id: string): Promise<void> {
  await deleteWithTombstones("tasks", [id]);
}

// ─── Study OS: exam evidence for the Weakness Engine ─────────────
// One definition of where exam evidence comes from, so every consumer of
// Contract 2 (planner, hubs, dashboard) sees the same verdict. The rule
// itself — real exams only, practice is already in the review logs — lives
// in lib/weakness.ts (examEvidenceFromQuestions).
async function collectExamWeaknessEvidence() {
  const [exams, questions] = await Promise.all([
    db.exams.toArray(),
    db.examQuestions.filter((q) => q.isCorrect != null).toArray(),
  ]);
  return examEvidenceFromQuestions(questions, exams);
}

// ─── Study OS: Planner data assembly ─────────────────────────────
/** Gathers everything the planner needs in one round trip. */
export async function getPlannerData() {
  const [cards, tasks, logs, topics, subjects, sessions, examItems] = await Promise.all([
    db.flashcards.toArray(),
    getTasks(),
    db.reviewLogs.toArray(),
    db.topics.toArray(),
    db.subjects.toArray(),
    getStudySessions(1000),
    collectExamWeaknessEvidence(),
  ]);
  const exams = (await listExams()).filter((e) => e.status !== "abandoned");
  // Weakness signals from the shared engine (Contract 2 producer), fed with
  // BOTH review history and real-exam evidence.
  const weakness = computeWeaknessSignals({ logs, cards, topics, subjects, examItems });
  return { cards, tasks, weakness, exams, sessions };
}

// ─── Study OS: Topic hub data (Connector) ────────────────────────
// Per-topic live counts + weakness for the subject/topic hub panels. The
// counts come from the shared relationship layer (lib/relations.ts) instead
// of a second hand-rolled pass over the same tables, so the hub and any other
// consumer of a topic's shape can never disagree.
export async function getTopicHubData(topicIds: string[]) {
  if (topicIds.length === 0) return [];
  const [cards, notes, bundles, logs, topics, subjects, sessions, tasks, examItems] =
    await Promise.all([
      db.flashcards.toArray(),
      db.notes.toArray(),
      db.bundles.toArray(),
      db.reviewLogs.toArray(),
      db.topics.toArray(),
      db.subjects.toArray(),
      db.studySessions.toArray(),
      getTasks(),
      collectExamWeaknessEvidence(),
    ]);
  const weakness = computeWeaknessSignals({ logs, cards, topics, subjects, examItems });
  const nowMs = Date.now();
  const nodes = getTopicGraph({
    topics,
    subjects,
    cards,
    notes,
    bundles,
    sessions,
    tasks,
    nowMs,
  });
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const nodeById = new Map(nodes.map((n) => [n.topic.id, n]));
  return topicIds.flatMap((topicId) => {
    const node = nodeById.get(topicId);
    if (!node) return [];
    return [{
      topicId,
      subjectName: subjectById.get(node.topic.subjectId)?.name ?? null,
      sessions: node.counts.sessions,
      tasks: node.counts.openTasks,
      due: node.counts.dueCards,
      // Additive: the rest of the topic's graph, for panels that want it.
      cards: node.counts.cards,
      notes: node.counts.notes,
      bundles: node.counts.bundles,
      minutes: node.cardsTotalMinutes,
      weakness: weakness.find((w) => w.topicId === topicId) ?? null,
    }];
  });
}

// ─── Study OS: relationship traversal (Connector) ────────────────
// Thin assembly for lib/relations.ts — the traversal itself is pure and lives
// there; these actions only gather the tables it needs.

/** Everything one card is connected to: topic, subject, bundle, history, exams. */
export async function getCardTrace(cardId: string) {
  const [cards, topics, subjects, bundles, reviewLogs, exams, examQuestions] = await Promise.all([
    db.flashcards.toArray(),
    db.topics.toArray(),
    db.subjects.toArray(),
    db.bundles.toArray(),
    db.reviewLogs.toArray(),
    db.exams.toArray(),
    db.examQuestions.toArray(),
  ]);
  return getCardTraceability(cardId, {
    cards,
    topics,
    subjects,
    bundles,
    reviewLogs,
    exams,
    examQuestions,
    nowMs: Date.now(),
  });
}

/** A graded exam as a per-topic breakdown plus the cards it proved you missed. */
export async function getExamTrace(examId: string) {
  const [exams, questions, topics, subjects] = await Promise.all([
    db.exams.toArray(),
    db.examQuestions.where("examId").equals(examId).sortBy("order"),
    db.topics.toArray(),
    db.subjects.toArray(),
  ]);
  const exam = exams.find((e) => e.id === examId);
  if (!exam) return null;
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const labelFor = (topicId: string | null) => {
    if (!topicId) return "General";
    const topic = topicById.get(topicId);
    if (!topic) return "General";
    const subject = subjectById.get(topic.subjectId);
    return subject ? `${subject.name} › ${topic.name}` : topic.name;
  };
  return getExamTraceability(exam, questions, labelFor);
}

