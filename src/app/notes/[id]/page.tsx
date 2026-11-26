"use client";

import { useT } from "@/lib/i18n";
import { formatNumericDate } from "@/lib/format";

import { useEffect, useState, startTransition } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Trash2, Pin, StickyNote, BookOpen, Calendar, Sparkles } from "lucide-react";
import Link from "next/link";
import { PageLoader } from "@/components/page-loader";
import { Button } from "@/components/ui";
import { Modal } from "@/components/ui";
import { TagInput } from "@/components/tag-input";
import { Markdown } from "@/components/markdown";
import { ReadAloudButton } from "@/components/read-aloud-button";
import { NoteAiImportButton } from "@/components/note-ai-import-button";
import { AiGenerateModal } from "@/components/ai-generate-modal";
import { NoteExplanation } from "@/components/note-explanation";
import { getAllNotes, updateNote, deleteNote, getBundles } from "@/app/actions";
import { showUndo } from "@/components/undo-toast";
import type { BundleRec } from "@/lib/db";
import { useLiveData } from "@/lib/use-live-data";
import { WikiSuggestTextarea } from "@/components/wiki-suggest-textarea";
import { NoteRecallPractice } from "@/components/note-recall-practice";

type Note = Awaited<ReturnType<typeof getAllNotes>>[number];

export default function NotePage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [note, setNote] = useState<Note | null>(null);
  const [bundles, setBundles] = useState<BundleRec[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [hideNoteForRecall, setHideNoteForRecall] = useState(false);

  // Edit
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  // Realtime: note + bundles re-fetch on ANY change (edit, tags, another tab).
  const live = useLiveData(() => Promise.all([getAllNotes(), getBundles()]), [id]);
  useEffect(() => {
    if (!live) return;
    const [notes, b] = live;
    const found = notes.find((n) => n.id === id);
    startTransition(() => {
      if (!found) setNotFound(true);
      else setNote(found as Note);
      setBundles(b);
      setLoaded(true);
    });
  }, [live, id]);

  const openEdit = () => {
    if (!note) return;
    setEditTitle(note.title);
    setEditContent(note.content || "");
    setEditTags(note.tags.map((t) => t.tag.name));
    setEditOpen(true);
  };

  const handleEditSave = async () => {
    if (!note || !editTitle.trim()) return;
    await updateNote(note.id, { title: editTitle.trim(), content: editContent.trim(), tags: editTags });
    const notes = await getAllNotes();
    const updated = notes.find((n) => n.id === id) as Note | undefined;
    if (updated) setNote(updated);
    setEditOpen(false);
  };

  const handleTogglePin = async () => {
    if (!note) return;
    await updateNote(note.id, { isPinned: !note.isPinned });
    setNote((prev) => (prev ? { ...prev, isPinned: !prev.isPinned } : prev));
  };

  const handleDelete = async () => {
    if (!note) return;
    const snapshot = note;
    try {
      await deleteNote(note.id);
      setDeleteOpen(false);
      router.push("/notes");
      showUndo({
        message: `Note "${snapshot.title}" deleted`,
        undo: async () => {
          const { createNote } = await import("@/app/actions");
          await createNote({
            title: snapshot.title,
            content: snapshot.content || "",
            topicId: snapshot.topicId || null,
            tags: (snapshot.tags ?? []).map((t) => t?.tag?.name || "").filter(Boolean),
          });
        },
      });
    } catch (err) {
      console.error("Failed to delete note:", err);
    }
  };

  if (!loaded) return <PageLoader variant="document" testId="note-data" />;

  if (notFound || !note) {
    return (
      <div className="page-gutter cq max-w-4xl mx-auto text-center">
        <StickyNote size={48} className="mx-auto mb-4 text-muted-fg" />
        <h2 className="text-2xl font-bold tracking-tight">{t("notesDetail.notFound")}</h2>
        <p className="mt-2 text-sm text-muted-fg">{t("notesDetail.deleted")}</p>
        <Button className="mt-6" onClick={() => router.push("/notes")}>
          <ArrowLeft size={16} /> {t("notesDetail.backToNotes")}
        </Button>
      </div>
    );
  }

  const accent = note.topic?.subject?.color || "var(--color-accent)";

  return (
    <div className="min-h-screen bg-[#0b0f17] pb-24">
      <div className="max-w-4xl mx-auto page-gutter cq">
        {/* Back */}
        <button
          onClick={() => router.push("/notes")}
          className="mb-8 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-fg hover:text-primary transition-colors"
        >
          <ArrowLeft size={14} />{t("notesDetail.backToNotes")}</button>

        {/* Header */}
        <div
          className="rounded-2xl border border-[#1e293b] bg-[#111827] p-6 md:p-8 shadow-lg"
          style={{ backgroundImage: `radial-gradient(140% 120% at 0% 0%, color-mix(in srgb, ${accent} 8%, transparent), transparent 60%)` }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              {note.topic && (
                <p className="mb-3 flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-fg">
                  <span
                    className="inline-block rounded-full px-2.5 py-1 text-[10px]"
                    style={{ backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`, color: accent, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${accent} 25%, transparent)` }}
                  >
                    {note.topic.subject?.name || t("ui.general")}
                  </span>
                  <span aria-hidden>›</span>
                  <span>{note.topic.name}</span>
                  {note.isPinned && <span className="ms-1 inline-flex items-center gap-1 text-[#818cf8]"><Pin size={10} />{t("notesDetail.pinned")}</span>}
                </p>
              )}
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white">
                {note.title}
              </h1>
              <p className="mt-3 flex items-center gap-2 font-mono text-xs text-muted-fg">
                <Calendar size={12} /> {formatNumericDate(note.updatedAt)} · {note.tags.length} tags
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <ReadAloudButton text={`${note.title}. ${note.content ?? ""}`} />
              <button
                onClick={handleTogglePin}
                className={`rounded-xl p-2.5 transition-colors border border-[#1e293b] ${note.isPinned ? "bg-[#6366f1] text-white" : "bg-[#0b0f17] text-muted-fg hover:text-white hover:border-[#6366f1]"}`}
                title={note.isPinned ? "Unpin" : "Pin"}
                aria-label={note.isPinned ? t("ui.unpin_note") : t("ui.pin_note")}
              >
                <Pin size={16} />
              </button>
              <button
                onClick={openEdit}
                className="rounded-xl border border-[#1e293b] bg-[#0b0f17] p-2.5 text-muted-fg transition-colors hover:text-white hover:border-[#6366f1]"
                title={t("common.edit")}
                aria-label={t("notesDetail.editNote")}
              >
                <Pencil size={16} />
              </button>
              <button
                onClick={() => setDeleteOpen(true)}
                className="rounded-xl border border-[#1e293b] bg-[#0b0f17] p-2.5 text-muted-fg transition-colors hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/30"
                title={t("common.delete")}
                aria-label={t("notes.deleteNoteBtn")}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>

          {note.tags.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-1.5">
              {note.tags.map(({ tag }) => (
                <span key={tag.id} className="rounded-full border border-[#1e293b] bg-[#0b0f17] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#818cf8]">
                  {tag.name}
                </span>
              ))}
            </div>
          )}
        </div>

        {note.content?.trim() && (
          <NoteRecallPractice
            noteId={note.id}
            content={note.content}
            onRecallVisibilityChange={setHideNoteForRecall}
          />
        )}

        {/* Content */}
        <div className={`mt-8 rounded-2xl border border-[#1e293b] bg-[#111827] p-6 md:p-8 shadow-lg ${hideNoteForRecall ? "hidden" : ""}`}>
          {note.content ? (
            <div className="prose prose-invert max-w-none prose-p:leading-relaxed prose-headings:font-bold prose-headings:tracking-tight text-slate-300">
              <Markdown content={note.content} />
            </div>
          ) : (
            <div className="flex flex-col items-center py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#1e293b] bg-[#6366f1]/10 text-[#6366f1]">
                <StickyNote size={26} />
              </div>
              <p className="text-sm font-bold uppercase tracking-widest text-white">{t("notes.noContentYet")}</p>
              <p className="mt-1 text-xs text-muted-fg">{t("notes.editHint")}</p>
              <Button size="sm" className="mt-6" onClick={openEdit}>
                <Pencil size={14} />{t("modal.editNote")}</Button>
            </div>
          )}
        </div>

        {/* Explanation */}
        <div className={hideNoteForRecall ? "hidden" : ""}>
          <NoteExplanation
            noteId={note.id}
            title={note.title}
            content={note.content ?? ""}
            explanation={note.explanation ?? null}
            explanationUpdatedAt={note.explanationUpdatedAt ?? null}
            noteUpdatedAt={note.updatedAt ?? null}
            onSaved={(next) =>
              setNote((prev) => (prev ? { ...prev, explanation: next, explanationUpdatedAt: next ? new Date() : null } : prev))
            }
          />
        </div>

        {/* Actions */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1e293b] bg-[#111827] p-4 shadow-lg">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-fg">
            <BookOpen size={14} /> Study mode — read, then import to flashcards
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={openEdit}>
              <Pencil size={14} />{t("notes.edit")}</Button>
            <Button size="sm" variant="secondary" onClick={() => setGenerateOpen(true)} aria-label={t("notes.generateCards")} title={t("notes.generateCards")}>
              <Sparkles size={14} /> AI Generate
            </Button>
            <NoteAiImportButton noteId={note.id} noteTitle={note.title} availableBundles={bundles} />
          </div>
        </div>

        {/* Related */}
        <div className="mt-8 flex justify-center">
          <Link href="/notes" className="text-xs font-bold uppercase tracking-widest text-muted-fg hover:text-primary transition-colors">
            ← Back to all notes
          </Link>
        </div>
      </div>

      {/* Delete confirmation */}
      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title={t("modal.deleteNote")}>
        <div className="space-y-6">
          <p className="text-sm text-muted-fg">
            Delete “{note.title}”? You can undo this right after.
          </p>
          <div className="flex justify-end gap-4 pt-2">
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>{t("common.cancel")}</Button>
            <Button variant="danger" onClick={handleDelete}>{t("common.delete")}</Button>
          </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={t("notesDetail.editNote")}>
        <div className="space-y-3.5">
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("notes.titleField")}</label>
            <input
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="flex h-10 w-full rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3 py-2 text-sm font-medium tracking-tight text-fg placeholder:text-muted-fg/60 focus:outline-none focus:border-[#6366f1]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("notes.contentField")}</label>
            <WikiSuggestTextarea
              value={editContent}
              onChange={setEditContent}
              customBundles={bundles}
              rows={5}
              placeholder={t("notes.editorPlaceholder")}
            />
          </div>
          <TagInput label={t("notes.tags")} tags={editTags} onChange={setEditTags} />
          <div className="flex items-center gap-1.5 text-[11px] text-muted-fg">
            <Sparkles size={12} className="shrink-0 text-primary" />
            <span>{t("notes.linkHint")}</span>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setEditOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={handleEditSave} disabled={!editTitle.trim()}>{t("common.save")}</Button>
          </div>
        </div>
      </Modal>

      {generateOpen && (
        <AiGenerateModal
          bundles={bundles}
          defaultBundleId={bundles[0]?.id}
          defaultPrompt={note.content ?? note.title}
          onClose={() => setGenerateOpen(false)}
        />
      )}
    </div>
  );
}
