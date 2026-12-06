"use client";

import { useState, useEffect, useTransition, Suspense, useRef } from "react";
import { formatNumericDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Plus, Trash2, Pin, StickyNote, Pencil, Eye, BookOpen, Search, X, Download, Upload, Lightbulb, ClockAlert, Sparkles, Loader2 } from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { CollectionSkeleton, LoadingRegion } from "@/components/loading-skeletons";
import { PageLoader } from "@/components/page-loader";
import { Button, Modal, Input, EmptyState } from "@/components/ui";
import { getAllNotes, getSubjects, createNote, deleteNote, updateNote, getBundles } from "@/app/actions";
import { SubjectTopicSelect } from "@/components/subject-topic-select";
import { TagInput } from "@/components/tag-input";
import { Markdown } from "@/components/markdown";
import { escapeCsvField } from "@/lib/import-export/csv";
import { formatRelative } from "@/lib/utils";
import { useElementColor } from "@/components/element-dot";
import { NoteAiImportButton } from "@/components/note-ai-import-button";
import { showUndo } from "@/components/undo-toast";
import { showToast } from "@/components/toast";
import { cardHoverHandlers } from "@/lib/interactions";
import type { BundleRec } from "@/lib/db";
import { useLiveData } from "@/lib/use-live-data";
import { NoteSelectionToolbar } from "@/components/note-selection-toolbar";
import { QuickFlashcardModal } from "@/components/quick-flashcard-modal";
import { AiGenerateModal } from "@/components/ai-generate-modal";
import { AIGeneratorModal } from "@/components/ai-generator-modal";
import { WikiSuggestTextarea } from "@/components/wiki-suggest-textarea";
import { HubTabs } from "@/components/hub-tabs";
import { HairlinePhosphor } from "@/components/hairline-figure";

type Note = Omit<Awaited<ReturnType<typeof getAllNotes>>[number], "topic"> & {
  topic: Awaited<ReturnType<typeof getAllNotes>>[number]["topic"] | null;
};

function NotesContent() {
  const t = useT();
  const searchParams = useSearchParams();
  const router = useRouter();
  const topicFilter = searchParams.get("topic");
  const [notes, setNotes] = useState<Note[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string; color: string }[]>([]);
  const [bundles, setBundles] = useState<BundleRec[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [aiGenModalOpen, setAiGenModalOpen] = useState(false);
  const [selectedTopicId, setSelectedTopicId] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  // Edit state
  const [editNote, setEditNote] = useState<Note | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editTopicId, setEditTopicId] = useState("");
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Quick action state
  const [quickFlashcard, setQuickFlashcard] = useState<string | null>(null); // selected text
  const [aiGenerateNote, setAiGenerateNote] = useState<Note | null>(null);   // note to feed AI modal

  // Realtime: re-runs on ANY table change (same tab, other tab, import).
  const live = useLiveData(() => Promise.all([getAllNotes(), getSubjects(), getBundles()]), []);
  useEffect(() => {
    if (!live) return;
    const [n, s, b] = live;
    startTransition(() => {
      setNotes(n);
      setSubjects(s);
      setBundles(b);
      setLoaded(true);
    });
  }, [live]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setModalOpen(true);
      }
      if (e.key === "Escape") {
        setModalOpen(false);
        setEditNote(null);
        setEditTopicId("");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const filteredNotes = notes.filter((n) => {
    if (topicFilter && n.topicId !== topicFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      n.title.toLowerCase().includes(q) ||
      (n.content ?? "").toLowerCase().includes(q) ||
      (n.explanation ?? "").toLowerCase().includes(q) ||
      n.tags.some((t) => t.tag.name.toLowerCase().includes(q)) ||
      (n.topic?.name ?? "").toLowerCase().includes(q) ||
      (n.topic?.subject?.name ?? "").toLowerCase().includes(q)
    );
  });
  const activeTopicName = topicFilter
    ? notes.find((n) => n.topicId === topicFilter)?.topic?.name ?? topicFilter.slice(0, 8)
    : null;

  const handleCreate = () => {
    if (!title.trim()) return;
    startTransition(async () => {
      await createNote({
        topicId: selectedTopicId || null,
        title: title.trim(),
        content: content.trim(),
        tags,
      });
      // Re-fetch so topic include + real tag ids are correct (previous
      // optimistic push used topic: null and fabricated tag ids).
      const fresh = await getAllNotes();
      setNotes(fresh as Note[]);
      setModalOpen(false);
      setTitle("");
      setContent("");
      setTags([]);
      setSelectedTopicId("");
    });
  };

  const handleTogglePin = async (id: string, isPinned: boolean) => {
    await updateNote(id, { isPinned: !isPinned });
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isPinned: !isPinned } : n))
    );
  };

  const handleDelete = (note: Note) => {
    startTransition(async () => {
      try {
        await deleteNote(note.id);
        setNotes((prev) => prev.filter((n) => n.id !== note.id));
        showUndo({
          message: `Note "${note.title}" deleted`,
          undo: async () => {
            await createNote({
              title: note.title,
              content: note.content || "",
              topicId: note.topicId || null,
              tags: (note.tags ?? []).map((t) => t?.tag?.name || "").filter(Boolean),
            });
            const n = await getAllNotes();
            setNotes(n as Note[]);
          },
        });
      } catch (err) {
        console.error("Failed to delete note:", err);
      }
    });
  };

  const openEdit = (note: Note) => {
    setEditNote(note);
    setEditTitle(note.title);
    setEditContent(note.content || "");
    setEditTags(note.tags.map((t) => t.tag.name));
    setEditTopicId(note.topicId || "");
  };

  const handleEditSave = async () => {
    if (!editNote || !editTitle.trim()) return;
    await updateNote(editNote.id, {
      title: editTitle.trim(),
      content: editContent.trim(),
      tags: editTags,
      topicId: editTopicId ? editTopicId : null,
    });
    const fresh = await getAllNotes();
    setNotes(fresh as Note[]);
    setEditNote(null);
    setEditTopicId("");
  };

  // ─── Export / Import ──────────────────────────────────────────

  function splitCsvLine(line: string, delimiter: string): string[] {
    const cells: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; } else inQuotes = false;
        } else cur += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === delimiter) { cells.push(cur); cur = ""; }
        else cur += ch;
      }
    }
    cells.push(cur);
    return cells.map((c) => c.trim());
  }

  const exportAsJson = async () => {
    setExportMenuOpen(false);
    try {
      const all = await getAllNotes();
      const payload = (all as Note[]).map((n) => ({
        title: n.title,
        content: n.content ?? "",
        topicId: n.topicId,
        tags: (n.tags ?? []).map((t) => t.tag?.name ?? ""),
      }));
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "notes.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Exported ${payload.length} notes`, "success");
    } catch (e) { console.error(e); showToast("Export failed", "danger"); }
  };

  const exportAsCsv = async () => {
    setExportMenuOpen(false);
    try {
      const all = await getAllNotes();
      const header = ["title","content","topicId","tags"];
      const rows = (all as Note[]).map((n) =>
        [escapeCsvField(n.title), escapeCsvField(n.content ?? ""), escapeCsvField(n.topicId ?? ""), escapeCsvField((n.tags ?? []).map((t) => t.tag?.name ?? "").join(";"))].join(",")
      );
      const csv = [header.join(","), ...rows].join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "notes.csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Exported ${rows.length} notes`, "success");
    } catch (e) { console.error(e); showToast("Export failed", "danger"); }
  };

  const handleNotesImport = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      const trimmed = text.trim();
      if (!trimmed) { showToast("File is empty", "warning"); return; }
      let items: Record<string, unknown>[] = [];
      const isJson = file.name.endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{");
      if (isJson) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) items = parsed;
          else if (Array.isArray(parsed.notes)) items = parsed.notes;
          else if (parsed.title) items = [parsed];
          else { showToast("Invalid JSON format", "danger"); return; }
        } catch {
          const isJsonExt = file.name.endsWith(".json");
          if (isJsonExt) { showToast("Invalid JSON file", "danger"); return; }
        }
      }
      if (!items.length) {
        const lines = trimmed.split("\n").map((l) => l.replace(/\r$/, "")).filter((l) => l.trim());
        if (!lines.length) { showToast("No valid rows", "warning"); return; }
        const firstCells = splitCsvLine(lines[0], lines[0].includes("\t") ? "\t" : ",");
        const lower = firstCells.map((c) => c.toLowerCase().trim());
        const hasHeader = lower.includes("title") || lower.includes("content");
        const headerMap: Record<string, number> = {};
        let start = 0;
        if (hasHeader) {
          lower.forEach((h, i) => { headerMap[h] = i; });
          start = 1;
        } else {
          headerMap["title"] = 0; headerMap["content"] = 1; headerMap["topicid"] = 2; headerMap["tags"] = 3;
        }
        for (let i = start; i < lines.length; i++) {
          const delim = lines[i].includes("\t") ? "\t" : ",";
          const cells = splitCsvLine(lines[i], delim);
          const get = (k: string) => {
            const idx = headerMap[k];
            return idx !== undefined && idx < cells.length ? cells[idx] : "";
          };
          const title = (get("title") || cells[0] || "").trim();
          if (!title) continue;
          items.push({
            title,
            content: get("content") || "",
            topicId: get("topicid") || get("topic_id") || get("topic") || "",
            tags: get("tags") || "",
          });
        }
      }
      if (!items.length) { showToast("No valid notes found", "warning"); return; }
      let ok = 0, skipped = 0;
      for (const raw of items) {
        const title = String(raw.title ?? raw.name ?? "").trim();
        if (!title) { skipped++; continue; }
        const content = String(raw.content ?? raw.body ?? "").trim();
        // Topic is optional — notes without one import as standalone.
        const topicId = String(raw.topicId ?? raw.topic ?? "").trim() || null;
        let tagArr: string[] = [];
        if (Array.isArray(raw.tags)) tagArr = raw.tags.map((t: unknown) => String(t).trim()).filter(Boolean);
        else if (typeof raw.tags === "string" && raw.tags.trim()) tagArr = raw.tags.split(/[;,]/).map((t: string) => t.trim()).filter(Boolean);
        try {
          await createNote({ topicId, title, content, tags: tagArr });
          ok++;
        } catch { skipped++; }
      }
      const fresh = await getAllNotes();
      setNotes(fresh as Note[]);
      if (ok) showToast(`${t("toast.importedNotes").replace("{n}", String(ok))}${skipped ? `, ${skipped} ${t("toast.skipped")}` : ""}`, "success");
      else showToast("No notes imported", "warning");
    } catch (e) {
      console.error(e);
      showToast(t("fc.importFailed"), "danger");
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  return (
    <div className="page-gutter cq space-y-8 pb-28">
      <HubTabs hub="library" />
      {/* Header */}
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
              {t("nav.learn")} {"//"} {t("ui.workspace")}
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.notes")}</h1>
            <p className="mt-1.5 text-sm text-muted-fg">{t("page.notes.subtitle")}</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex w-24 h-20 shrink-0 items-center justify-center">
              <HairlinePhosphor intensity={0.65} play />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <button
                  onClick={() => setExportMenuOpen((o) => !o)}
                  className="flex h-10 items-center gap-2 rounded-xl border border-[#1e293b] bg-[#131b2e] px-3.5 text-xs font-bold uppercase tracking-wider text-muted-fg transition-colors hover:border-[#6366f1] hover:text-white"
                >
                  <Download size={14} />
                  {t("notes.exportBtn")}
                </button>
                {exportMenuOpen && (
                  <>
                    <button className="fixed inset-0 z-10" onClick={() => setExportMenuOpen(false)} aria-label={t("common.closeExport")} />
                    <div className="absolute end-0 mt-2 w-44 overflow-hidden rounded-2xl border border-[#1e293b] bg-[#131b2e] p-1 shadow-2xl z-20">
                      <button onClick={exportAsJson} className="flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold tracking-wide text-fg hover:bg-[#1e293b] hover:text-white text-start">
                        <Download size={14} />{t("ui.json")}</button>
                      <button onClick={exportAsCsv} className="flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold tracking-wide text-fg hover:bg-[#1e293b] hover:text-white text-start">
                        <Download size={14} /> CSV
                      </button>
                    </div>
                  </>
                )}
              </div>
              <button
                onClick={() => setAiGenModalOpen(true)}
                className="flex h-10 items-center gap-2 rounded-xl border border-[#6366f1]/40 bg-[#6366f1]/15 px-3.5 text-xs font-bold uppercase tracking-wider text-[#818cf8] transition-colors hover:bg-[#6366f1]/25"
              >
                <Sparkles size={14} />
                {t("ui.ai_generate")}
              </button>
            <button
              onClick={() => importInputRef.current?.click()}
              disabled={importing}
              className="flex h-10 items-center gap-2 rounded-xl border border-[#1e293b] bg-[#131b2e] px-3.5 text-xs font-bold uppercase tracking-wider text-muted-fg transition-colors hover:border-[#6366f1] hover:text-white disabled:opacity-50"
            >
              <Upload size={14} />
              {importing ? t("notes.importingBtn") : t("notes.importBtn")}
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.csv,.tsv,.txt,application/json,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleNotesImport(f);
              }}
            />
            {!(loaded && notes.length === 0) && (
              <Button onClick={() => setModalOpen(true)}>
                <Plus size={16} />
                {t("notes.newNote")}
              </Button>
            )}
          </div>
        </div>
      </div>
        {/* Search */}
        {loaded && notes.length > 0 && (
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <div className="relative max-w-md flex-1">
              <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-fg" />
              <input
                placeholder={t("notes.searchNotes")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-xl border border-[#1e293b] bg-[#0b0f17] ps-10 pe-3 text-sm font-medium tracking-tight text-fg placeholder:text-muted-fg/60 focus:border-[#6366f1] focus:ring-2 focus:ring-[#6366f1]/25 outline-none transition-colors"
              />
            </div>
            {topicFilter && (
              <span className="inline-flex items-center gap-2 rounded-full border border-primary bg-primary-container px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-on-primary-container">
                <BookOpen size={12} /> {activeTopicName}
                <button onClick={() => router.push("/notes")} className="ms-1 hover:opacity-70" title={t("notes.clearFilter")}>
                  <X size={12} />
                </button>
              </span>
            )}
          </div>
        )}
      </div>

      {!loaded ? (
        <LoadingRegion><CollectionSkeleton kind="notes" /></LoadingRegion>
      ) : notes.length === 0 ? (
        <EmptyState
          icon={<StickyNote size={48} />}
          title={t("notes.emptyTitle")}
          description={t("notes.emptyDesc")}
          action={
            <Button onClick={() => setModalOpen(true)}>
              <Plus size={16} />
              {t("notes.createNoteBtn")}
            </Button>
          }
        />
      ) : filteredNotes.length === 0 ? (
        <EmptyState
          icon={<Search size={48} />}
          title={t("notes.noResultsTitle")}
          description={t("notes.noResultsDesc")}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredNotes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              bundles={bundles}
              onOpen={() => router.push("/notes/" + note.id)}
              onEdit={() => openEdit(note)}
              onTogglePin={() => handleTogglePin(note.id, note.isPinned)}
              onDelete={() => handleDelete(note)}
            />
          ))}
          {/* Stitch: Quick Add Note Dashed Box */}
          <button
            onClick={() => setModalOpen(true)}
            className="w-full min-h-[320px] p-6 rounded-2xl border-2 border-dashed border-[#1e293b] hover:border-[#6366f1] bg-[#111827]/40 hover:bg-[#111827] transition-all duration-200 flex flex-col items-center justify-center gap-3 group text-center cursor-pointer shadow-[var(--shadow-card)] hover:shadow-[#6366f1]/10"
            type="button"
          >
            <div className="w-12 h-12 rounded-full bg-[#1e293b] group-hover:bg-[#6366f1]/20 text-muted-fg group-hover:text-[#818cf8] flex items-center justify-center transition-all group-hover:scale-105 border border-[#1e293b] group-hover:border-[#6366f1]/40">
              <Plus size={22} />
            </div>
            <div className="text-sm font-bold text-white group-hover:text-[#818cf8] transition-colors">{t("notes.createNote")}</div>
            <div className="text-xs text-muted-fg font-mono max-w-xs">{t("notes.emptyDesc")}</div>
          </button>
        </div>
      )}



      {/* Create Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t("modal.newNote")}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <Input
              label={t("notes.titleField")}
              placeholder={t("notes.noteTitle")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("notes.topic")}</label>
                {selectedTopicId && (
                  <button
                    type="button"
                    onClick={() => setSelectedTopicId("")}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-fg hover:text-danger transition-colors"
                  >
                    <X size={11} />{t("notes.remove")}
                  </button>
                )}
              </div>
              <SubjectTopicSelect
                subjects={subjects}
                value={selectedTopicId}
                onChange={setSelectedTopicId}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("notes.contentField")}</label>
            <WikiSuggestTextarea
              value={content}
              onChange={setContent}
              customNotes={notes}
              customBundles={bundles}
              rows={5}
              placeholder={t("notes.editorPlaceholder")}
            />
          </div>
          <TagInput label={t("notes.tags")} tags={tags} onChange={setTags} />
          <div className="flex items-center gap-2.5 rounded-xl border border-[#1e293b] bg-[#0b0f17]/50 px-3.5 py-2.5 text-xs text-muted-fg">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#6366f1]/15 text-[#818cf8]">
              <Sparkles size={13} />
            </div>
            <div className="flex-1 leading-relaxed">
              <span>{t("notes.linkHint")}</span>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#1e293b]">
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:text-white hover:border-[#334155] px-4"
            >
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onClick={handleCreate}
              disabled={isPending || !title.trim()}
              className="rounded-xl bg-[#6366f1] hover:bg-[#4f46e5] text-white shadow-[var(--shadow-card)] shadow-[#6366f1]/25 disabled:opacity-40 disabled:cursor-not-allowed px-5 font-semibold"
            >
              {isPending ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t("fc.creating")}</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  <Plus size={16} />
                  <span>{t("common.create")}</span>
                </span>
              )}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal open={!!editNote} onClose={() => { setEditNote(null); setEditTopicId(""); }} title={t("modal.editNote")}>
        {editNote && (
          <div className="space-y-4">
            {/* Quick actions header */}
            <div className="flex items-center justify-between pb-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("ui.quick_actions")}</span>
              <button
                type="button"
                onClick={() => { setAiGenerateNote(editNote); }}
                className="flex items-center gap-1.5 rounded-xl border border-[#6366f1]/40 bg-[#6366f1]/15 px-3 py-1.5 text-xs font-semibold text-[#818cf8] transition-all hover:bg-[#6366f1]/25 shadow-sm"
                title={t("notes.generateCards")}
              >
                <Sparkles size={13} />
                {t("notes.generateCards")}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
              <Input
                label={t("notes.titleField")}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("notes.topic")}</label>
                  {editTopicId && (
                    <button
                      type="button"
                      onClick={() => setEditTopicId("")}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-fg hover:text-danger transition-colors"
                    >
                      <X size={11} />{t("notes.remove")}
                    </button>
                  )}
                </div>
                <SubjectTopicSelect
                  subjects={subjects}
                  value={editTopicId}
                  onChange={setEditTopicId}
                />
              </div>
            </div>
            {/* Textarea with ref for selection toolbar */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-widest text-muted-fg">{t("notes.contentField")}</label>
              <WikiSuggestTextarea
                ref={editTextareaRef}
                value={editContent}
                onChange={setEditContent}
                customNotes={notes}
                customBundles={bundles}
                rows={5}
                placeholder={t("notes.editorPlaceholder")}
              />
              <p className="text-[11px] text-muted-fg/60">{t("notes.editorHint")}</p>
            </div>
            <TagInput label={t("notes.tags")} tags={editTags} onChange={setEditTags} />
            <div className="flex items-center gap-2.5 rounded-xl border border-[#1e293b] bg-[#0b0f17]/50 px-3.5 py-2.5 text-xs text-muted-fg">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#6366f1]/15 text-[#818cf8]">
                <Sparkles size={13} />
              </div>
              <div className="flex-1 leading-relaxed">
                <span>{t("notes.linkHint")}</span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#1e293b]">
              <Button
                variant="secondary"
                onClick={() => { setEditNote(null); setEditTopicId(""); }}
                className="rounded-xl border border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:text-white hover:border-[#334155] px-4"
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="primary"
                onClick={handleEditSave}
                disabled={!editTitle.trim()}
                className="rounded-xl bg-[#6366f1] hover:bg-[#4f46e5] text-white shadow-[var(--shadow-card)] shadow-[#6366f1]/25 disabled:opacity-40 disabled:cursor-not-allowed px-5 font-semibold"
              >
                {t("common.save")}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Selection toolbar — floats above selected text in the edit textarea */}
      {editNote && (
        <NoteSelectionToolbar
          targetRef={editTextareaRef}
          onMakeFlashcard={(text) => setQuickFlashcard(text)}
          onMakePracticeQ={(text) => {
            // Pre-populate AI modal with the selected passage for quiz generation
            setAiGenerateNote({ ...editNote, content: text });
          }}
        />
      )}

      {/* Quick Flashcard Modal */}
      {quickFlashcard !== null && (
        <QuickFlashcardModal
          initialFront={quickFlashcard}
          bundles={bundles.map((b) => ({ id: b.id, name: b.name }))}
          defaultBundleId={bundles[0]?.id}
          onClose={() => setQuickFlashcard(null)}
        />
      )}

      {/* AI Generate Modal — launched from "Generate Flashcards" or "Practice Q" */}
      {aiGenerateNote && (
        <AiGenerateModal
          bundles={bundles.map((b) => ({ id: b.id, name: b.name }))}
          defaultBundleId={bundles[0]?.id}
          defaultPrompt={aiGenerateNote.content || aiGenerateNote.title}
          onClose={() => setAiGenerateNote(null)}
        />
      )}
      {/* Universal AI Card Generator Modal */}
      <AIGeneratorModal open={aiGenModalOpen} onClose={() => setAiGenModalOpen(false)} />
    </div>
  );
}


// ─── Theme-adaptive note card ────────────────────────────────────
// The subject accent is a persisted hex seed; this wrapper adapts it to
// the active theme at render time (mono → gray, light/paper → darkened)
// so the card tint can never ignore a theme switch. Hooks cannot run
// inside the notes .map, so each card owns its adapted accent here.
function NoteCard({ note, bundles, onOpen, onEdit, onTogglePin, onDelete }: { note: Note; bundles: BundleRec[]; onOpen: () => void; onEdit: () => void; onTogglePin: () => void; onDelete: () => void }) {
  const t = useT();
  const accent = useElementColor(note.topic?.subject?.color, "var(--color-accent)");
  const isPinned = note.isPinned;
  return (
    <div
      onClick={onOpen}
      {...cardHoverHandlers(12)}
      className="spotlight-card group relative flex h-[320px] w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] p-6 text-start transition-colors duration-200 hover:border-[#6366f1]/50 shadow-[var(--shadow-card)] cursor-pointer will-change-transform"
      style={{ backgroundImage: `radial-gradient(140% 120% at 0% 0%, color-mix(in srgb, ${accent} 8%, transparent), transparent 55%)` }}
    >
      {/* Header: icon + actions */}
      <div className="flex items-start justify-between">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-xl text-lg font-black transition-transform duration-200 group-hover:scale-110"
          style={{
            backgroundColor: `color-mix(in srgb, ${accent} 12%, transparent)`,
            color: accent,
            boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${accent} 24%, transparent)`,
          }}
        >
          {isPinned ? <Pin size={18} className="fill-current" /> : <StickyNote size={18} />}
        </div>
        <div
          className="flex -me-2 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={onOpen}
            aria-label="Study note"
            title={t("common.study")}
            className="rounded-full p-2.5 text-muted-fg transition-colors hover:text-primary"
          >
            <Eye size={14} />
          </button>
          <button
            onClick={onEdit}
            aria-label={t("common.edit")}
            className="rounded-full p-2.5 text-muted-fg transition-colors hover:text-primary"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={onTogglePin}
            aria-label={isPinned ? "Unpin" : "Pin"}
            className={`rounded-full p-2.5 transition-colors ${isPinned ? "text-primary" : "text-muted-fg hover:text-primary"}`}
          >
            <Pin size={14} />
          </button>
          <button
            onClick={onDelete}
            aria-label={t("common.delete")}
            className="rounded-full p-2.5 text-muted-fg transition-colors hover:text-danger"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="mt-3 min-w-0 flex-1">
        <h3 className="line-clamp-2 text-lg font-bold text-fg transition-colors group-hover:text-primary">
          {note.title}
        </h3>
        {note.topic && (
          <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
            {note.topic.subject?.name ? `${note.topic.subject.name} › ` : ""}
            {note.topic.name}
            {isPinned && <span className="ms-2 text-primary">· Pinned</span>}
          </p>
        )}
        <div className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted-fg">
          {note.content ? <Markdown content={note.content} /> : <span className="italic text-muted-fg/70">{t("notes.noContent")}</span>}
        </div>
        {/* Explanation snippet */}
        {note.explanation && (
          <div className={`mt-3 flex gap-2 rounded-xl border px-3 py-2 ${note.explanationUpdatedAt && new Date(note.updatedAt).getTime() > new Date(note.explanationUpdatedAt).getTime() + 1500 ? "border-amber-500/25 bg-amber-500/10" : "border-primary/15 bg-primary-container/40"}`}>
            <Lightbulb size={12} className={`mt-0.5 shrink-0 ${note.explanationUpdatedAt && new Date(note.updatedAt).getTime() > new Date(note.explanationUpdatedAt).getTime() + 1500 ? "text-amber-600" : "text-primary"}`} />
            <p className="line-clamp-2 text-xs leading-relaxed text-fg/75">
              {note.explanationUpdatedAt && new Date(note.updatedAt).getTime() > new Date(note.explanationUpdatedAt).getTime() + 1500 && (
                <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400 me-1"><ClockAlert size={10}/> Outdated ·</span>
              )}
              {note.explanation.replace(/\n/g, " ").slice(0, 130)}{note.explanation.length > 130 ? "…" : ""}
            </p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {note.tags.slice(0, 3).map(({ tag }) => (
            <span
              key={tag.id}
              className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg"
            >
              {tag.name}
            </span>
          ))}
          {note.tags.length > 3 && (
            <span className="px-1 text-[10px] font-bold text-muted-fg">+{note.tags.length - 3}</span>
          )}
        </div>
        {/* Spec §4: note metadata shows freshness, not just tags */}
        <span
          className="shrink-0 text-[10px] font-bold uppercase tracking-widest text-muted-fg transition-colors"
          title={`Updated ${formatNumericDateTime(note.updatedAt)}`}
        >
          {formatRelative(new Date(note.updatedAt))}
        </span>
      </div>

      {/* AI Import — absolute subtle */}
      <div className="note-quick-action absolute bottom-3 end-3 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
        <NoteAiImportButton noteId={note.id} noteTitle={note.title} availableBundles={bundles} />
      </div>
    </div>
  );
}

function NotesPageSuspenseFallback() {
  return <PageLoader variant="notes" testId="notes-suspense" />;
}

export default function NotesPage() {
  return (
    <Suspense fallback={<NotesPageSuspenseFallback />}>
      <NotesContent />
    </Suspense>
  );
}
