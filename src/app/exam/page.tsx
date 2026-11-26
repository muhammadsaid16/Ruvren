"use client";

// ─── /exam — Exam Mode (Agent 3, Examiner) ───────────────────────
// Setup → runner → results. All scheduling side-effects happen inside
// answerExamQuestion (Contract 5); this page only renders and records.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatNumericDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { HubTabs } from "@/components/hub-tabs";
import {
  createExam,
  abandonExam,
  getSubjects,
  getAllFlashcards,
  listExams,
  deleteExam,
  createTopic,
  getAllTopics,
} from "@/app/actions";
import { filterExamPool } from "@/lib/exam";
import { Button, EmptyState, Modal, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import { type ExamRec, type FlashcardRec, type SubjectRec } from "@/lib/db";
import { FileQuestion, ListChecks, Trash2 } from "lucide-react";

import { ExamRunner } from "@/components/exam-runner";
import { ExamDiagnosticReport } from "@/components/exam-diagnostic-report";

type Phase = "setup" | "running" | "results";
type TopicRow = { id: string; name: string; subjectId: string };

const TIME_OPTIONS = [null, 5, 10, 15, 30, 45, 60];

export default function ExamPage() {
  return <ExamContent />;
}

function ExamContent() {
  // Deep link: /exam?examId=… opens an already-persisted paper straight into
  // the runner. The weekly diagnostic exam writes its sampled cards to an
  // ExamRec (rather than a query string full of ids) precisely so this works
  // after a refresh or a return visit mid-exam.
  //
  // Read through useSearchParams, not window.location: during a client-side
  // transition location.search still holds the *previous* URL while this page
  // mounts, so returning from the runner could land back in setup. Deriving the
  // initial state during render also avoids the mount effect (and its extra
  // render) this used to need.
  const searchParams = useSearchParams();
  const deepLinkExamId = searchParams.get("examId");
  const [phase, setPhase] = useState<Phase>(deepLinkExamId ? "running" : "setup");
  const [examId, setExamId] = useState<string | null>(deepLinkExamId);
  const [history, setHistory] = useState<ExamRec[] | null>(null);

  const loadHistory = useCallback(() => {
    listExams().then((xs) => setHistory(xs.filter((x) => x.status !== "in_progress").slice(0, 6)));
  }, []);
  useEffect(() => {
    loadHistory();
  }, [phase, loadHistory]);

  // Drop the row the instant the user confirms, then reconcile with the store
  // so the history list never needs a manual refresh.
  const deleteExamFromHistory = useCallback(async (id: string) => {
    setHistory((prev) => (prev ? prev.filter((x) => x.id !== id) : prev));
    await deleteExam(id);
    loadHistory();
  }, [loadHistory]);

  if (phase === "running" && examId) {
    return <ExamRunner examId={examId} onExit={async () => { await abandonExam(examId); setPhase("setup"); }} onFinish={() => setPhase("results")} />;
  }
  if (phase === "results" && examId) {
    return (
      <ExamDiagnosticReport
        examId={examId}
        onRetake={() => setPhase("setup")}
        onNewExam={() => setPhase("setup")}
        onPracticeMissed={(nextExamId) => { setExamId(nextExamId); setPhase("running"); }}
      />
    );
  }
  return <ExamSetup onStart={(id) => { setExamId(id); setPhase("running"); }} history={history} onDeleteExam={deleteExamFromHistory} />;
}

// ─── Setup ───────────────────────────────────────────────────────
function ExamSetup({ onStart, history, onDeleteExam }: {
  onStart: (examId: string) => void;
  history: ExamRec[] | null;
  onDeleteExam: (id: string) => Promise<void>;
}) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [subjects, setSubjects] = useState<SubjectRec[] | null>(null);
  const [topics, setTopics] = useState<TopicRow[] | null>(null);
  const [selSubjects, setSelSubjects] = useState<string[]>([]);
  const [selTopics, setSelTopics] = useState<string[]>([]);
  const [count, setCount] = useState(15);
  const [timeMin, setTimeMin] = useState<number | null>(15);
  const [practice, setPractice] = useState(false);
  const [allCards, setAllCards] = useState<FlashcardRec[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ExamRec | null>(null);

  useEffect(() => {
    (async () => {
      const [s, cards, allTopics] = await Promise.all([getSubjects(), getAllFlashcards(), getAllTopics()]);
      setSubjects(s);
      setAllCards(cards as FlashcardRec[]);
      setTopics(allTopics);

      // Deep link from the dashboard weak-area card and the command palette:
      // /exam?practice=true&topicId=… must arrive as a practice drill scoped to
      // that topic — the params used to be dropped, so the link opened a blank
      // exam setup instead of drilling the weak area.
      const params = new URLSearchParams(window.location.search);
      const practiceParam = params.get("practice");
      if (practiceParam === "true" || practiceParam === "1") setPractice(true);
      const topicId = params.get("topicId");
      const topic = topicId ? allTopics.find((x) => x.id === topicId) : undefined;
      if (topic) {
        setSelSubjects([topic.subjectId]);
        setSelTopics([topic.id]);
      }
    })();
  }, []);

  // Pool size reacts to scope changes so the sidebar count matches what
  // Start will actually build from.
  const poolSize = useMemo(() => {
    if (!allCards) return null;
    return filterExamPool(allCards, {
      title: "",
      subjectIds: selSubjects,
      topicIds: selTopics,
      questionCount: 0,
      timeLimitSec: null,
      practiceOnly: false,
    }).length;
  }, [allCards, selSubjects, selTopics]);

  const visibleTopics = useMemo(() => {
    if (!topics) return [];
    return selSubjects.length ? topics.filter((tp) => selSubjects.includes(tp.subjectId)) : topics;
  }, [topics, selSubjects]);

  const handleAddTopic = async (pinnedGeneral: boolean = false) => {
    if (!selSubjects.length) {
      alert("Select a subject first");
      return;
    }
    const name = pinnedGeneral ? "General" : prompt("New topic name (use 'General' for pinned general topic)");
    if (!name?.trim()) return;
    await createTopic({ subjectId: selSubjects[0], name: name.trim() });
    const all = await getAllTopics();
    setTopics(all);
  };

  const start = async () => {
    setStarting(true);
    try {
      const exam = await createExam({
        title: title.trim() || t("exam.default_title"),
        subjectIds: selSubjects,
        topicIds: selTopics,
        questionCount: count,
        timeLimitSec: timeMin ? timeMin * 60 : null,
        practiceOnly: practice,
      });
      onStart(exam.id);
    } finally {
      setStarting(false);
    }
  };

  if (!subjects || !topics) {
    return (
      <div className="page-gutter cq space-y-8">
        <HubTabs hub="practice" />
        <div className="mb-6 rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <Skeleton className="h-4 w-28 rounded-full mb-3" />
          <Skeleton className="h-8 w-48 mb-2" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-28" />
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-9 w-24 rounded-full" />
                ))}
              </div>
            </div>
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-gutter cq space-y-8">
      <HubTabs hub="practice" />
      {/* Header — standard v2 page header (eyebrow → title → subtitle) */}
      <div className="mb-6 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-lg">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
          {t("nav.practice")}
        </span>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.exam")}</h1>
        <p className="mt-1.5 text-sm text-muted-fg">{t("page.exam.subtitle")}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6 rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-lg">
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("exam.title_label")}</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("exam.default_title")}
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("exam.subjects_label")}</label>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => {
                const on = selSubjects.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setSelSubjects((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]));
                      setSelTopics([]);
                    }}
                    className={cn(
                      "tap-target flex items-center rounded-full border px-3 py-1.5 text-xs font-bold tracking-tight transition-colors",
                      on ? "border-[#6366f1] bg-[#6366f1]/20 text-[#818cf8]" : "border-[#1e293b] bg-[#0b0f17] text-slate-400 hover:border-[#6366f1]/60 hover:text-white"
                    )}
                  >
                    {s.name}
                  </button>
                );
              })}
              {subjects.length === 0 && <p className="text-xs text-muted-fg">{t("exam.no_subjects")}</p>}
            </div>
            <p className="text-[10px] uppercase tracking-widest text-muted-fg/70">{t("exam.subjects_hint")}</p>
          </div>

          <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg flex items-center gap-1.5 flex-wrap"><span>{t("exam.topics_label")}</span> <span className="normal-case font-normal opacity-60 ltr-inline" dir="ltr">({t("exam.topics_optional")})</span></label>
              {visibleTopics.length > 0 ? (
                <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
                  {visibleTopics.map((tp) => {
                    const on = selTopics.includes(tp.id);
                    const isGeneral = tp.name.toLowerCase()==="general";
                    return (
                      <button
                        key={tp.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setSelTopics((prev) => (on ? prev.filter((x) => x !== tp.id) : [...prev, tp.id]))}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-bold tracking-tight transition-colors",
                          isGeneral && "border-amber-500/40",
                          on ? "border-[#6366f1] bg-[#6366f1]/20 text-[#818cf8]" : "border-[#1e293b] bg-[#0b0f17] text-slate-400 hover:border-[#6366f1]/60 hover:text-white"
                        )}
                      >
                        {tp.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-muted-fg">{selSubjects.length ? t("exam.no_topics_in_subject") : t("exam.topics_hint")}</p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleAddTopic(false)}
                  className="rounded-full border border-dashed border-primary/40 px-3 py-1 text-[11px] font-bold text-primary hover:bg-primary/10"
                >
                  + Add Topic
                </button>
                {selSubjects.length === 1 && !visibleTopics.some((v) => v.name.toLowerCase() === "general") && (
                  <button
                    type="button"
                    onClick={() => handleAddTopic(true)}
                    className="rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-[11px] font-bold text-amber-600"
                  >
                    + Pin General Topic
                  </button>
                )}
              </div>
              <p className="text-[10px] uppercase tracking-widest text-muted-fg/70">{t("exam.topics_actions_hint")}</p>
            </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("exam.questions_label")}</label>
              <Input
                type="number"
                min={1}
                max={200}
                value={count}
                onChange={(e) => setCount(Math.min(200, Math.max(1, parseInt(e.target.value) || 1)))}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("exam.time_label")}</label>
              <div className="flex flex-wrap gap-1.5">
                {TIME_OPTIONS.map((m) => (
                  <button
                    key={String(m)}
                    type="button"
                    aria-pressed={timeMin === m}
                    onClick={() => setTimeMin(m)}
                    className={cn(
                      "tap-target flex items-center rounded-lg border px-3 py-2 text-xs font-bold transition-all",
                      timeMin === m ? "border-[#6366f1] bg-[#6366f1] text-white shadow-md shadow-[#6366f1]/30" : "border-[#1e293b] bg-[#0b0f17] text-slate-400 hover:border-[#6366f1]/60 hover:text-white"
                    )}
                  >
                    {m === null ? t("exam.time_none") : `${m}m`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3.5 hover:border-[#6366f1]/50 transition-colors">
            <input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-[#334155] bg-[#111827] text-[#6366f1] focus:ring-[#6366f1]/25" />
            <span>
              <span className="block text-sm font-bold text-white tracking-tight">{t("exam.practice_label")}</span>
              <span className="block text-xs text-slate-400">{t("exam.practice_hint")}</span>
            </span>
          </label>

          <Button onClick={start} disabled={starting || (poolSize ?? 0) === 0} className="w-full">
            <FileQuestion size={16} />
            {starting ? t("common.loading") : t("exam.start")}
          </Button>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-lg text-sm">
            <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400"><ListChecks size={14} className="text-[#818cf8]" />{t("exam.pool_label")}</p>
            <p className="text-3xl font-extrabold tracking-tight text-white font-mono">{poolSize ?? "—"}</p>
            <p className="mt-1 text-xs text-slate-400">{t("exam.pool_hint")}</p>
          </div>
          <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-lg text-xs leading-relaxed text-slate-300">
            <p className="mb-1 font-bold uppercase tracking-wider text-white">{t("exam.feed_title")}</p>
            <p>{t("exam.feed_hint")}</p>
          </div>
        </div>
      </div>

      {history && history.length > 0 && (
        <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-lg space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{t("exam.history")}</p>
            <span className="font-mono text-xs text-slate-400">{history.length} exams</span>
          </div>
          <div className="space-y-2">
            {history.map((x) => (
              <div key={x.id} className="flex items-center justify-between rounded-xl border border-[#1e293b] bg-[#0b0f17] px-4 py-3 hover:bg-[#131b2e] transition-colors">
                <div>
                  <p className="text-sm font-bold tracking-tight text-white">{x.title}</p>
                  <p className="text-[10px] uppercase tracking-widest text-slate-400">
                    {x.status === "completed" ? `${x.scorePct}% · ${x.correctCount}/${x.questionCount}` : x.status} · {formatNumericDate(x.startedAt)}
                  </p>
                </div>
                <button aria-label={t("exam.delete")} onClick={() => setConfirmDelete(x)} className="text-slate-400 hover:text-red-400 transition-colors"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title={t("exam.delete")}>
        <p className="text-sm text-muted-fg">{t("exam.delete_confirm")}</p>
        <div className="flex justify-end gap-3 pt-4">
          <Button variant="ghost" onClick={() => setConfirmDelete(null)}>{t("common.cancel")}</Button>
          <Button variant="danger" onClick={async () => { if (confirmDelete) { await onDeleteExam(confirmDelete.id); setConfirmDelete(null); } }}>{t("exam.delete")}</Button>
        </div>
      </Modal>

      {poolSize === 0 && (
        <EmptyState icon={<FileQuestion size={44} />} title={t("exam.pool_empty_title")} description={t("exam.pool_empty_hint")} />
      )}
    </div>
  );
}
