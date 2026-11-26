// ─────────────────────────────────────────────────────────────────
// sessions.ts — the sessions domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { db, deleteWithTombstones, isDueCard, pomoPresetSchema, queryDueFlashcardsRaw, uid } from "./_shared";
import type { PomoPresetInput, PomoPresetRec, SessionActivity, StudySessionRec } from "./_shared";
import { moveTask } from "./studyos";

// ─── Study Sessions ───────────────────────────────────────────────
export async function getStudySessions(limit = 50) {
  const all = await db.studySessions.orderBy("startedAt").reverse().toArray();
  const sessions = all.slice(0, limit);
  return Promise.all(
    sessions.map(async (s) => {
      const subject = s.subjectId ? await db.subjects.get(s.subjectId) : undefined;
      const topic = s.topicId ? await db.topics.get(s.topicId) : undefined;
      return {
        ...s,
        subject: subject ? { id: subject.id, name: subject.name, color: subject.color } : null,
        topic: topic ? { id: topic.id, name: topic.name } : null,
      };
    })
  );
}

export async function createStudySession(data: {
  subjectId?: string;
  topicId?: string;
  title: string;
  durationMin: number;
  notes?: string;
  completed?: boolean;
  startedAt?: Date;
  // Study OS links — the session becomes evidence for real work.
  goalId?: string | null;
  taskId?: string | null;
  examId?: string | null;
  activity?: SessionActivity | null;
}) {
  const now = new Date();
  const session: StudySessionRec = {
    id: uid(),
    subjectId: data.subjectId ?? null,
    topicId: data.topicId ?? null,
    title: data.title,
    // A 0/negative duration is always a bug (stale tab, timer that never
    // ticked) — it inflates session counts while dragging every average and
    // total down. Clamping (not rejecting) keeps a stale tab's save from
    // becoming a lost session entirely.
    durationMin: Math.max(1, Math.round(data.durationMin)),
    notes: data.notes ?? null,
    completed: data.completed ?? true,
    startedAt: data.startedAt ?? now,
    endedAt: now,
    goalId: data.goalId ?? null,
    taskId: data.taskId ?? null,
    examId: data.examId ?? null,
    activity: data.activity ?? null,
  };
  await db.studySessions.add(session);

  // A session with a linked task is evidence for that task, so the loop closes
  // by itself: enough time completes it, partial time moves it to in_progress.
  // Tasks already done are left alone (re-logging time must not resurrect
  // completion state), and a missing task is ignored — the session still stands.
  if (data.taskId) {
    const task = await db.tasks.get(data.taskId);
    if (task && task.status !== "done") {
      const estimate = task.estimateMin ?? null;
      const covered = session.completed && (estimate == null || session.durationMin >= estimate);
      await moveTask(data.taskId, covered ? "done" : "in_progress");
    }
  }
  return session;
}

export async function deleteStudySession(id: string) {
  const session = await db.studySessions.get(id);
  if (session) await deleteWithTombstones("studySessions", [id]);
  return session;
}

// ─── Pomodoro Presets (custom techniques, saved per-device) ───────
export async function getPomoPresets() {
  return db.pomoPresets.orderBy("createdAt").toArray();
}

export async function createPomoPreset(input: PomoPresetInput) {
  const data = pomoPresetSchema.parse(input);
  const preset: PomoPresetRec = { id: uid(), createdAt: new Date(), ...data };
  await db.pomoPresets.add(preset);
  return preset;
}

export async function deletePomoPreset(id: string) {
  await deleteWithTombstones("pomoPresets", [id]);
  return { id };
}

// ─── Due Count (sidebar badge) ────────────────────────────────────
export async function getDueCount(): Promise<number> {
  const now = new Date();
  const raw = await queryDueFlashcardsRaw(now);
  const nowMs = now.getTime();
  let count = 0;
  for (const card of raw) {
    if (isDueCard(card, nowMs)) count += 1;
  }
  return count;
}

