// ─────────────────────────────────────────────────────────────────
// subjects.ts — the subjects domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { db, deleteMatching, deleteWithTombstones, subjectCounts, subjectSchema, subjectUpdateSchema, uid } from "./_shared";
import type { SubjectInput, SubjectRec } from "./_shared";

// ─── Subjects ─────────────────────────────────────────────────────
export async function getSubjects() {
  const all = await db.subjects.orderBy("createdAt").reverse().toArray();
  return Promise.all(
    all.map(async (s) => ({ ...s, _count: await subjectCounts(s.id) }))
  );
}

export async function createSubject(input: SubjectInput) {
  const parsed = subjectSchema.parse(input);
  const now = new Date();
  const subject: SubjectRec = { id: uid(), ...parsed, createdAt: now, updatedAt: now };
  await db.subjects.add(subject);
  return subject;
}

export async function updateSubject(id: string, input: Partial<SubjectInput>) {
  const parsed = subjectUpdateSchema.parse(input);
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.name !== undefined) updates.name = parsed.name;
  if (parsed.description !== undefined) updates.description = parsed.description;
  if (parsed.color !== undefined) updates.color = parsed.color;
  if (parsed.icon !== undefined) updates.icon = parsed.icon;
  await db.subjects.update(id, updates);
  return db.subjects.get(id);
}

export async function deleteSubject(id: string) {
  const subject = await db.subjects.get(id);
  const topics = await db.topics.where("subjectId").equals(id).toArray();
  const topicIds = topics.map((x) => x.id);
  if (topicIds.length) {
    const notes = await db.notes.where("topicId").anyOf(topicIds).toArray();
    const noteIds = notes.map((n) => n.id);
    const cards = await db.flashcards.where("topicId").anyOf(topicIds).toArray();
    const cardIds = cards.map((c) => c.id);
    await deleteMatching("resources", db.resources.where("topicId").anyOf(topicIds));
    if (noteIds.length) await deleteMatching("noteTags", db.noteTags.where("noteId").anyOf(noteIds));
    await deleteMatching("notes", db.notes.where("topicId").anyOf(topicIds));
    if (cardIds.length) {
      await deleteMatching("cardTags", db.cardTags.where("cardId").anyOf(cardIds));
      await deleteMatching("reviewLogs", db.reviewLogs.where("flashcardId").anyOf(cardIds));
      await deleteMatching("cardImages", db.cardImages.where("cardId").anyOf(cardIds));
    }
    await deleteMatching("flashcards", db.flashcards.where("topicId").anyOf(topicIds));
    await deleteMatching("topics", db.topics.where("subjectId").equals(id));
  } else {
    await deleteMatching("topics", db.topics.where("subjectId").equals(id));
  }
  await db.flashcards.where("subjectId").equals(id).modify({ subjectId: null });
  await db.studySessions.where("subjectId").equals(id).modify({ subjectId: null });
  const allGoals = await db.goals.toArray();
  for (const g of allGoals) {
    const hasSingle = g.subjectId === id;
    const hasMulti = g.subjectIds?.includes(id);
    if (hasSingle || hasMulti) {
      const remaining = (g.subjectIds ?? (g.subjectId ? [g.subjectId] : [])).filter((sid) => sid !== id);
      await db.goals.update(g.id, {
        subjectId: remaining[0] ?? null,
        subjectIds: remaining,
        topicId: remaining.length === 0 ? null : g.topicId,
        updatedAt: new Date(),
      });
    }
  }
  if (subject) await deleteWithTombstones("subjects", [id]);
  return subject;
}

