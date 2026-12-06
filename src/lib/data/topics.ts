// ─────────────────────────────────────────────────────────────────
// topics.ts — the topics domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { db, deleteMatching, deleteWithTombstones, topicCounts, topicSchema, uid } from "./_shared";
import type { TopicRec } from "./_shared";

// ─── Topics ───────────────────────────────────────────────────────
export async function getTopics(subjectId: string) {
  const topics = await db.topics.where("subjectId").equals(subjectId).sortBy("order");
  return Promise.all(topics.map(async (t) => ({ ...t, _count: await topicCounts(t.id) })));
}

export async function createTopic(data: {
  subjectId: string;
  name: string;
  description?: string;
  order?: number;
}) {
  const parsed = topicSchema.parse(data);
  const now = new Date();
  const topic: TopicRec = { id: uid(), ...parsed, createdAt: now, updatedAt: now };
  await db.topics.add(topic);
  return topic;
}

export async function deleteTopic(id: string) {
  const topic = await db.topics.get(id);
  await deleteMatching("resources", db.resources.where("topicId").equals(id));
  const noteIds = (await db.notes.where("topicId").equals(id).primaryKeys()) as string[];
  if (noteIds.length > 0) {
    await deleteMatching("noteTags", db.noteTags.where("noteId").anyOf(noteIds));
  }
  await deleteMatching("notes", db.notes.where("topicId").equals(id));
  const cardIds = (await db.flashcards.where("topicId").equals(id).primaryKeys()) as string[];
  if (cardIds.length > 0) {
    await deleteMatching("cardTags", db.cardTags.where("cardId").anyOf(cardIds));
    await deleteMatching("reviewLogs", db.reviewLogs.where("flashcardId").anyOf(cardIds));
    await deleteMatching("cardImages", db.cardImages.where("cardId").anyOf(cardIds));
    await deleteWithTombstones("flashcards", cardIds);
  }
  // Detach everywhere the topic was referenced — no orphan links:
  // sessions keep the record, drop the topicId; bundles keep their cards,
  // drop topicId + denormalized subjectId. Goals link to subjects (not
  // topics) so they stay valid.
  // topicId is deliberately not indexed on sessions (the link is optional and
  // sessions are few), so this filters instead of querying an index —
  // `where("topicId")` throws a SchemaError, which used to make deleting a
  // topic fail outright.
  await db.studySessions.toCollection().filter((s) => s.topicId === id).modify({ topicId: null });
  // Unlink bundles that were owned by this topic — keep the bundle/cards, just detach
  await db.bundles.where("topicId").equals(id).modify({ topicId: null, subjectId: null, updatedAt: new Date() });
  // Unlink goals that referenced this topic — keep the goal/milestones and subject, just detach topic
  await db.goals.where("topicId").equals(id).modify({ topicId: null, updatedAt: new Date() });
  if (topic) await deleteWithTombstones("topics", [id]);
  return topic;
}

export async function updateTopic(
  id: string,
  data: { name?: string; description?: string }
) {
  const parsed = topicSchema.partial().parse(data);
  await db.topics.update(id, { ...parsed, updatedAt: new Date() });
  return db.topics.get(id);
}

