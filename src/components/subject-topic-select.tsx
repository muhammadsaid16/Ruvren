"use client";

import { useT } from "@/lib/i18n";
import { useState } from "react";
import { Plus, Check, ChevronDown, Loader2 } from "lucide-react";
import { createTopic, createSubject, getSubjects, getTopics } from "@/app/actions";
import { showToast } from "@/components/toast";
import { themeAccent } from "@/lib/bundle-colors";
import { useAppStore } from "@/lib/store";

type Subject = { id: string; name: string; color: string };
type Topic = { id: string; name: string; _count?: { flashcards: number } };

/**
 * Subject-first topic picker redesigned for Deep Midnight Obsidian Stitch theme.
 * - Fits cleanly into form grids (h-10 matching inputs).
 * - Styled selects with custom ChevronDown icons.
 * - Emerald badge for linked topic with seamless Change/Re-link flow.
 * - Zero subjects: inline first-subject creation.
 */
export function SubjectTopicSelect({
  subjects,
  value,
  onChange,
  onSubjectsChange,
}: {
  subjects: Subject[];
  value: string;
  onChange: (topicId: string) => void;
  /** Called after an inline subject creation so the parent list refreshes. */
  onSubjectsChange?: (subjects: Subject[]) => void;
}) {
  const t = useT();
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [topicName, setTopicName] = useState("");
  const [creating, setCreating] = useState(false);
  // Inline first-subject creation
  const [newSubjectName, setNewSubjectName] = useState("");
  const [subjectErr, setSubjectErr] = useState("");
  // Menu state (linked mode / topics list)
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [isChanging, setIsChanging] = useState(false);

  const loadTopics = async (subjectId: string) => {
    setLoadingTopics(true);
    try {
      setTopics(await getTopics(subjectId));
    } catch {
      setTopics([]);
    } finally {
      setLoadingTopics(false);
    }
  };

  const createSubjectInline = async () => {
    const name = newSubjectName.trim();
    if (!name) return;
    setSubjectErr("");
    setCreating(true);
    try {
      const accent = themeAccent(useAppStore.getState().theme);
      const s = await createSubject({ name, color: accent, icon: "book-open" });
      setSelectedSubject(s.id);
      setNewSubjectName("");
      if (onSubjectsChange) {
        try { onSubjectsChange(await getSubjects()); } catch { /* parent list stays; selection works */ }
      }
      void loadTopics(s.id);
    } catch {
      setSubjectErr("Couldn't create subject — try again.");
    } finally {
      setCreating(false);
    }
  };

  const resolve = async (subjectId: string, name: string, topicId?: string) => {
    if (topicId) {
      onChange(topicId);
      setIsChanging(false);
      return;
    }
    setCreating(true);
    try {
      const topic = await createTopic({
        subjectId,
        name: name.trim() || subjects.find((s) => s.id === subjectId)?.name || t("ui.general"),
      });
      onChange(topic.id);
      setTopicName("");
      setIsChanging(false);
    } catch (e) {
      console.error("Topic creation failed", e);
      showToast("Couldn't create topic — try again", "danger");
    } finally {
      setCreating(false);
    }
  };

  // Find linked topic name if available
  const linkedTopicName = topics?.find((tp) => tp.id === value)?.name;

  // ── Linked: render as a clean emerald pill with Change toggle ──────────────────────
  if (value && !isChanging) {
    return (
      <div className="flex items-center justify-between h-10 w-full rounded-xl border border-[#10b981]/30 bg-[#10b981]/10 px-3.5 text-xs text-[#10b981] font-semibold transition-all">
        <div className="flex items-center gap-2 min-w-0">
          <Check size={14} className="shrink-0 text-[#10b981]" />
          <span className="truncate">{linkedTopicName ? `${t("ui.topic_linked")}: ${linkedTopicName}` : t("ui.topic_linked")}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsChanging(true);
            if (selectedSubject) void loadTopics(selectedSubject);
          }}
          className="text-xs font-bold text-[#818cf8] hover:text-white hover:underline shrink-0 ms-2 transition-colors"
        >
          {t("notes.edit")}
        </button>
      </div>
    );
  }

  // ── No subjects yet: inline first-subject creation ────────────
  if (subjects.length === 0) {
    return (
      <div className="space-y-2 rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3">
        <div className="flex gap-2">
          <input
            autoFocus
            placeholder={t("subjSelect.subjectName")}
            value={newSubjectName}
            onChange={(e) => setNewSubjectName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                createSubjectInline();
              }
            }}
            className="flex-1 h-9 rounded-lg border border-[#1e293b] bg-[#111827] px-3 text-xs text-white placeholder:text-muted-fg/40 focus:outline-none focus:border-[#6366f1]"
          />
          <button
            type="button"
            disabled={creating || !newSubjectName.trim()}
            onClick={createSubjectInline}
            className="h-9 px-3.5 rounded-lg bg-[#6366f1] hover:bg-[#4f46e5] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all disabled:opacity-40 shrink-0 shadow-sm"
          >
            <Plus size={14} />
            {creating ? "..." : t("ui.create_subject")}
          </button>
        </div>
        {subjectErr && <p className="text-xs text-danger">{subjectErr}</p>}
        <p className="text-[11px] text-muted-fg">{t("topicSelect.firstSubject")}</p>
      </div>
    );
  }

  // ── Default / Active selection mode ──────
  return (
    <div className="space-y-2">
      {/* Subject select dropdown */}
      <div className="relative">
        <select
          value={selectedSubject}
          onChange={(e) => {
            const subId = e.target.value;
            setSelectedSubject(subId);
            if (subId) {
              void loadTopics(subId);
            } else {
              setTopics(null);
            }
          }}
          aria-label={t("subjSelect.selectSubject")}
          className="flex h-10 w-full appearance-none rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3.5 pe-9 text-xs font-medium text-white transition-colors hover:border-[#334155] focus:border-[#6366f1] focus:outline-none focus:ring-1 focus:ring-[#6366f1] cursor-pointer"
        >
          <option value="" className="bg-[#111827] text-muted-fg">
            {t("subjSelect.selectSubjectPh")}
          </option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id} className="bg-[#111827] text-white">
              {s.name}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-fg" />
      </div>

      {/* When a subject is selected, show topics list & quick-create */}
      {selectedSubject && (
        <div className="rounded-xl border border-[#1e293b] bg-[#0b0f17]/70 p-3 space-y-2.5 animate-in fade-in duration-150 shadow-lg">
          {loadingTopics ? (
            <div className="flex items-center gap-2 text-xs text-muted-fg py-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6366f1]" />
              <span>{t("subjSelect.loading")}</span>
            </div>
          ) : (
            <>
              {/* Existing topics select */}
              {topics && topics.length > 0 && (
                <div className="relative">
                  <select
                    value={value}
                    onChange={(e) => {
                      if (e.target.value) resolve(selectedSubject, "", e.target.value);
                    }}
                    aria-label="Select topic"
                    className="flex h-9 w-full appearance-none rounded-lg border border-[#1e293b] bg-[#111827] px-3 pe-8 text-xs text-white focus:border-[#6366f1] focus:outline-none cursor-pointer"
                  >
                    <option value="" className="bg-[#111827] text-muted-fg">
                      {t("subjSelect.selectSubjectPh")}
                    </option>
                    {topics.map((tp) => (
                      <option key={tp.id} value={tp.id} className="bg-[#111827] text-white">
                        {tp.name} {typeof tp._count?.flashcards === "number" ? `(${tp._count.flashcards})` : ""}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-fg" />
                </div>
              )}

              {/* Add new topic inline */}
              <div className="flex gap-2">
                <input
                  placeholder={t("subjSelect.newTopicName")}
                  value={topicName}
                  onChange={(e) => setTopicName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      resolve(selectedSubject, topicName);
                    }
                  }}
                  className="flex-1 h-8 rounded-lg border border-[#1e293b] bg-[#111827] px-3 text-xs text-white placeholder:text-muted-fg/40 focus:border-[#6366f1] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={creating || !topicName.trim()}
                  onClick={() => resolve(selectedSubject, topicName)}
                  className="h-8 px-3 rounded-lg bg-[#6366f1]/20 hover:bg-[#6366f1] text-[#818cf8] hover:text-white border border-[#6366f1]/30 text-xs font-semibold transition-all disabled:opacity-40 shrink-0 inline-flex items-center gap-1 shadow-sm"
                >
                  <Plus size={12} />
                  {creating ? "..." : t("subjnew.add")}
                </button>
              </div>

              {/* Default subject linking button */}
              <div className="flex items-center justify-between pt-0.5">
                <button
                  type="button"
                  onClick={() => resolve(selectedSubject, "")}
                  className="text-[11px] text-[#818cf8] hover:underline font-medium"
                >
                  {t("sessions.general") || "Use Subject General Topic"}
                </button>
                {isChanging && (
                  <button
                    type="button"
                    onClick={() => setIsChanging(false)}
                    className="text-[11px] text-muted-fg hover:text-white"
                  >
                    {t("common.cancel")}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
