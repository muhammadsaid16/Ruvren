// ─────────────────────────────────────────────────────────────────
// notes.ts — the notes domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { db, deleteMatching, deleteWithTombstones, noteSchema, noteTagsInclude, uid, upsertTag } from "./_shared";
import type { NoteRec } from "./_shared";

// ─── Notes ────────────────────────────────────────────────────────
export async function createNote(data: {
  topicId?: string | null;
  title: string;
  content?: string;
  explanation?: string | null;
  isPinned?: boolean;
  tags?: string[];
}) {
  const parsed = noteSchema.parse(data);
  const { tags, ...noteData } = parsed;
  const explanation = parsed.explanation ?? null;
  const now = new Date();
  const note: NoteRec = {
    id: uid(),
    ...noteData,
    explanation,
    explanationUpdatedAt: explanation ? now : null,
    createdAt: now,
    updatedAt: now,
  };
  await db.notes.add(note);
  for (const tagName of tags ?? []) {
    const tag = await upsertTag(tagName);
    await db.noteTags.add({ noteId: note.id, tagId: tag.id });
  }
  return { ...note, tags: await noteTagsInclude(note.id) };
}

export async function updateNote(
  id: string,
  data: { title?: string; content?: string; explanation?: string | null; isPinned?: boolean; tags?: string[]; topicId?: string | null }
) {
  // topicId: null explicitly clears the link (Remove topic). Run that
  if (data.topicId === null || data.topicId === "") {
    const { tags } = data;
    const rest = {
      title: data.title,
      content: data.content,
      explanation: data.explanation,
      isPinned: data.isPinned,
    };
    const parsedRest = noteSchema.partial().omit({ topicId: true }).parse(rest);
    await db.notes.update(id, { ...parsedRest, topicId: null, updatedAt: new Date() });
    if (tags) {
      await deleteMatching("noteTags", db.noteTags.where("noteId").equals(id));
      for (const tagName of tags) {
        const tag = await upsertTag(tagName);
        await db.noteTags.add({ noteId: id, tagId: tag.id });
      }
    }
    return db.notes.get(id);
  }
  const parsed = noteSchema.partial().parse(data);
  const { tags, ...noteData } = parsed;
  const patch: Partial<NoteRec> = { ...noteData, updatedAt: new Date() };
  if (noteData.explanation !== undefined) {
    patch.explanationUpdatedAt = noteData.explanation ? new Date() : null;
  }
  await db.notes.update(id, patch);
  if (tags) {
    await deleteMatching("noteTags", db.noteTags.where("noteId").equals(id));
    for (const tagName of tags) {
      const tag = await upsertTag(tagName);
      await db.noteTags.add({ noteId: id, tagId: tag.id });
    }
  }
  return db.notes.get(id);
}

export async function deleteNote(id: string) {
  const note = await db.notes.get(id);
  await deleteMatching("noteTags", db.noteTags.where("noteId").equals(id));
  if (note) await deleteWithTombstones("notes", [id]);
  return note;
}

