"use client";

import { useT } from "@/lib/i18n";

import { useEffect, useState, startTransition } from "react";
import { ChevronDown } from "lucide-react";
import { getTopics } from "@/app/actions";
import { cn } from "@/lib/utils";

type Subject = { id: string; name: string; color?: string };

/**
 * SubjectTopicMenu — cascading subject → topic dropdown pair.
 * Pick a subject; its topics load into a second menu beside it.
 * Purely presentational choice (no creation) — unlike the flashcard
 * SubjectTopicSelect which can also create. Used where the record
 * stores a topicId (sessions) or just narrows context (goals).
 */
export function SubjectTopicMenu({
  subjects,
  subjectId,
  topicId,
  onSubjectChange,
  onTopicChange,
  subjectLabel,
  topicLabel,
  compact = false,
  subjectOptional = false,
}: {
  subjects: Subject[];
  subjectId: string;
  topicId: string;
  onSubjectChange: (subjectId: string) => void;
  onTopicChange: (topicId: string) => void;
  subjectLabel?: string;
  topicLabel?: string;
  compact?: boolean;
  /** When true: subject may stay empty and topic empty = t("ui.no_topic"). */
  subjectOptional?: boolean;
}) {
  const t = useT();
  const displaySubjectLabel = subjectLabel ?? t("common.subject");
  const displayTopicLabel = topicLabel ?? t("notes.topic");
  const [topics, setTopics] = useState<{ id: string; name: string }[] | null>(null);
  const [loading, setLoading] = useState(false);

  // Load topics whenever the chosen subject changes (and clear on empty).
  useEffect(() => {
    if (!subjectId) {
      startTransition(() => {
        setTopics(null);
      });
      return;
    }
    let cancelled = false;
    startTransition(() => {
      setLoading(true);
    });
    getTopics(subjectId)
      .then((ts) => {
        if (!cancelled) setTopics(ts.map((t) => ({ id: t.id, name: t.name })));
      })
      .catch(() => {
        if (!cancelled) setTopics([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectId]);

  const selectCls = compact
    ? "w-full cursor-pointer appearance-none rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3 pe-8 py-1.5 text-xs font-semibold text-white outline-none hover:border-[#334155] focus:border-[#6366f1] focus:ring-1 focus:ring-[#6366f1] transition-colors"
    : "w-full cursor-pointer appearance-none rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3.5 pe-9 py-2.5 text-xs font-medium text-white outline-none disabled:opacity-40 disabled:cursor-not-allowed hover:border-[#334155] focus:border-[#6366f1] focus:ring-1 focus:ring-[#6366f1] transition-colors";

  return (
    <div className={cn("grid gap-3", compact ? "grid-cols-2" : "sm:grid-cols-2")}>
      <div>
        {!compact && (
          <label className="mb-1.5 block text-xs font-semibold tracking-wider text-muted-fg">
            {displaySubjectLabel}
          </label>
        )}
        <div className="relative">
          <select
            aria-label={displaySubjectLabel}
            value={subjectId}
            onChange={(e) => {
              onSubjectChange(e.target.value);
              onTopicChange(""); // topic can't survive a subject switch
            }}
            className={selectCls}
          >
            <option value="" className="bg-[#111827] text-muted-fg">
              {subjectOptional
                ? t("subjectMenu.noSubject")
                : !subjectLabel
                ? t("sessions.general")
                : t("subjectMenu.allLabel").replace("{label}", displaySubjectLabel.toLowerCase())}
            </option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id} className="bg-[#111827] text-white">
                {s.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-fg" />
        </div>
      </div>
      <div>
        {!compact && (
          <label className="mb-1.5 block text-xs font-semibold tracking-wider text-muted-fg">
            {displayTopicLabel}
          </label>
        )}
        <div className="relative">
          <select
            aria-label={displayTopicLabel}
            value={topicId}
            onChange={(e) => onTopicChange(e.target.value)}
            disabled={!subjectId || loading || !topics || topics.length === 0}
            className={selectCls}
          >
            <option value="" className="bg-[#111827] text-muted-fg">
              {loading
                ? t("common.loading")
                : !subjectId
                ? t("subjectMenu.pickFirst").replace("{label}", displaySubjectLabel.toLowerCase())
                : topics && topics.length === 0
                ? t("subjSelect.noTopics")
                : subjectOptional
                ? t("subjectMenu.noTopic")
                : t("subjectMenu.allLabel").replace("{label}", displayTopicLabel.toLowerCase())}
            </option>
            {(topics ?? []).map((tp) => (
              <option key={tp.id} value={tp.id} className="bg-[#111827] text-white">
                {tp.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-fg" />
        </div>
      </div>
    </div>
  );
}