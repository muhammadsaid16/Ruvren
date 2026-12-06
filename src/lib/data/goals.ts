// ─────────────────────────────────────────────────────────────────
// goals.ts — the goals domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { db, deleteMatching, deleteWithTombstones, uid } from "./_shared";
import type { GoalHorizon, GoalRec, GoalRepeat, GoalStatus, MilestoneRec } from "./_shared";

// ─── Goals (kanban todo) ─────────────────────────────────────────

export async function getGoals(): Promise<GoalRec[]> {
  return db.goals.orderBy("createdAt").toArray();
}

export async function createGoal(data: {
  title: string;
  description?: string;
  horizon: GoalHorizon;
  dueDate?: Date | null;
  repeat?: GoalRepeat | null;
  subjectId?: string | null;
  subjectIds?: string[];
  topicId?: string | null;
  color?: string | null;
}): Promise<GoalRec> {
  const inBacklog = await db.goals.where("status").equals("backlog").count();
  const rawSubjectIds = data.subjectIds && data.subjectIds.length > 0
    ? data.subjectIds
    : (data.subjectId ? [data.subjectId] : []);
  const subjectIds = [...new Set(rawSubjectIds.filter((s): s is string => Boolean(s)))];
  let subjectId = subjectIds[0] ?? null;

  if (data.topicId && !subjectId) {
    const topic = await db.topics.get(data.topicId);
    if (topic?.subjectId) {
      subjectId = topic.subjectId;
      if (!subjectIds.includes(subjectId)) subjectIds.push(subjectId);
    }
  }

  const now = new Date();
  const goal: GoalRec = {
    id: uid(),
    title: data.title.trim(),
    description: data.description?.trim() || null,
    horizon: data.horizon,
    status: "backlog",
    order: inBacklog,
    dueDate: data.dueDate ?? null,
    repeat: data.repeat ?? null,
    subjectId,
    subjectIds: subjectIds.length > 0 ? subjectIds : undefined,
    topicId: data.topicId ?? null,
    color: data.color ?? null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
  await db.goals.add(goal);
  return goal;
}

export async function updateGoal(
  id: string,
  data: Partial<{
    title: string;
    description: string | null;
    horizon: GoalHorizon;
    dueDate: Date | null;
    repeat: GoalRepeat | null;
    subjectId: string | null;
    subjectIds: string[];
    topicId: string | null;
    color: string | null;
  }>
): Promise<void> {
  const patch: Record<string, unknown> = { ...data };
  if (data.subjectIds !== undefined) {
    const cleaned = [...new Set(data.subjectIds.filter((s): s is string => Boolean(s)))];
    patch.subjectIds = cleaned;
    if (data.subjectId === undefined) {
      patch.subjectId = cleaned[0] ?? null;
    }
  } else if (data.subjectId !== undefined) {
    patch.subjectIds = data.subjectId ? [data.subjectId] : [];
  }

  if (patch.topicId) {
    const hasSubject = patch.subjectId || (Array.isArray(patch.subjectIds) && patch.subjectIds.length > 0);
    if (!hasSubject) {
      const topic = await db.topics.get(patch.topicId as string);
      if (topic?.subjectId) {
        patch.subjectId = topic.subjectId;
        patch.subjectIds = [topic.subjectId];
      }
    }
  }
  await db.goals.update(id, { ...patch, updatedAt: new Date() });
}

// Advance a date by one repeat interval (daily/weekly/monthly).
function nextRepeatDate(base: Date, repeat: GoalRepeat): Date {
  const d = new Date(base);
  if (repeat === "daily") d.setDate(d.getDate() + 1);
  else if (repeat === "weekly") d.setDate(d.getDate() + 7);
  else {
    // setMonth overflows: Jan 31 + 1 month lands on Mar 3 (31 Feb → Mar 3),
    // silently skipping February — and clamping the day AFTER the move is not
    // enough, because by then d is already in the wrong month. Normalize to
    // the 1st (a day every month has) BEFORE moving the month, then clamp the
    // day to the target month's last day.
    const dayOfMonth = d.getDate();
    const targetMonth = d.getMonth() + 1;
    const lastOfTarget = new Date(d.getFullYear(), targetMonth + 1, 0).getDate();
    d.setDate(1);
    d.setMonth(targetMonth);
    d.setDate(Math.min(dayOfMonth, lastOfTarget));
  }
  return d;
}

export async function moveGoal(id: string, status: GoalStatus, index: number): Promise<void> {
  // Pull the goal, reindex the target column, insert at `index`.
  const goal = await db.goals.get(id);
  if (!goal) return;

  // Repeating todo completed → reschedule and bounce back to the backlog
  // for the next cycle instead of parking it in Done.
  if (status === "done" && goal.repeat) {
    const base = goal.dueDate && new Date(goal.dueDate).getTime() > Date.now()
      ? new Date(goal.dueDate)
      : new Date();
    const backlogCount = await db.goals.where("status").equals("backlog").count();
    await db.goals.update(id, {
      status: "backlog",
      order: backlogCount,
      dueDate: nextRepeatDate(base, goal.repeat),
      completedAt: null,
      updatedAt: new Date(),
    });
    return;
  }

  const col = await db.goals.where("status").equals(status).sortBy("order");
  const rest = col.filter((g) => g.id !== id);
  const clamped = Math.max(0, Math.min(index, rest.length));
  await db.transaction("rw", db.goals, async () => {
    for (let i = 0; i < rest.length; i++) {
      const newOrder = i >= clamped ? i + 1 : i;
      if (rest[i].order !== newOrder) {
        await db.goals.update(rest[i].id, { order: newOrder });
      }
    }
    await db.goals.update(id, {
      status,
      order: clamped,
      updatedAt: new Date(),
      completedAt: status === "done" ? new Date() : null,
    });
  });
}

export async function deleteGoal(id: string): Promise<void> {
  // Genuine cascade — milestones must die with the goal.
  await deleteMatching("milestones", db.milestones.where("goalId").equals(id));
  await deleteWithTombstones("goals", [id]);
}

export async function getAllMilestones(): Promise<MilestoneRec[]> {
  return db.milestones.toArray();
}

export async function createMilestone(goalId: string, title: string): Promise<MilestoneRec> {
  const count = await db.milestones.where("goalId").equals(goalId).count();
  const ms: MilestoneRec = {
    id: uid(),
    goalId,
    title: title.trim(),
    done: false,
    order: count,
    createdAt: new Date(),
  };
  await db.milestones.add(ms);
  await db.goals.update(goalId, { updatedAt: new Date() });
  return ms;
}

export async function toggleMilestone(id: string, done: boolean): Promise<void> {
  await db.milestones.update(id, { done });
}

export async function deleteMilestone(id: string): Promise<void> {
  await deleteWithTombstones("milestones", [id]);
}

export async function reorderMilestones(goalId: string, orderedIds: string[]): Promise<void> {
  await db.transaction("rw", db.milestones, db.goals, async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await db.milestones.update(orderedIds[i], { order: i });
    }
    await db.goals.update(goalId, { updatedAt: new Date() });
  });
}

