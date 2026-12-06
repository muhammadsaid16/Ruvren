"use client";

// ─── Timed Exam Simulator Runner ─────────────────────────────────
// Timed test interface with countdown timer, low-time warning,
// sticky side question navigator (Answered, Unanswered, Flagged for Review),
// and hidden mid-exam feedback until full submission.

import { useEffect, useRef, useState, useCallback } from "react";
import {
  Clock,
  Flag,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Send,
  Timer,
} from "lucide-react";
import { Button, Modal } from "./ui";
import { answerExamQuestion, completeExam, getExam } from "@/app/actions";
import { Markdown } from "@/components/markdown";
import { CardImage } from "@/components/card-image";
import type { ExamQuestionRec, ExamRec } from "@/lib/db";
import { cn } from "@/lib/utils";
import { showToast } from "@/components/toast";
import { useT } from "@/lib/i18n";

export interface ExamRunnerProps {
  examId: string;
  onExit: () => void;
  onFinish: () => void;
}

export interface ActiveExamState {
  examId: string;
  answers: Record<string, string>;
  selfGrades: Record<string, number>;
  flaggedIndices: number[];
  remainingSeconds: number | null;
  lastUpdated: number;
}

const STORAGE_KEY = (id: string) => `ruvren_active_exam_${id}`;

export function ExamRunner({ examId, onExit, onFinish }: ExamRunnerProps) {
  const t = useT();
  const [exam, setExam] = useState<ExamRec | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionRec[]>([]);
  const [idx, setIdx] = useState(0);

  // User answers state: questionId -> answer string
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // Self grade state for basic/cloze: questionId -> quality (0 or 5)
  const [selfGrades, setSelfGrades] = useState<Record<string, number>>({});
  // Flagged questions state: Set of question indices
  const [flagged, setFlagged] = useState<Set<number>>(new Set());

  // Timer state
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const onExitRef = useRef(onExit);
  useEffect(() => {
    onExitRef.current = onExit;
  });
  const persistTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const persistState = useCallback((
    currentAnswers = answers,
    currentSelf = selfGrades,
    currentFlagged = flagged,
    currentRemaining = remainingSec,
    immediate = false
  ) => {
    if (typeof window === "undefined" || submitting) return;
    const doSave = () => {
      try {
        const state: ActiveExamState = {
          examId,
          answers: currentAnswers,
          selfGrades: currentSelf,
          flaggedIndices: Array.from(currentFlagged),
          remainingSeconds: currentRemaining,
          lastUpdated: Date.now(),
        };
        localStorage.setItem(STORAGE_KEY(examId), JSON.stringify(state));
      } catch {}
    };

    if (persistTimeoutRef.current) {
      clearTimeout(persistTimeoutRef.current);
      persistTimeoutRef.current = null;
    }

    if (immediate) {
      doSave();
    } else {
      persistTimeoutRef.current = setTimeout(doSave, 350);
    }
  }, [answers, selfGrades, flagged, remainingSec, submitting, examId]);

  useEffect(() => {
    return () => {
      if (persistTimeoutRef.current) {
        clearTimeout(persistTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    (async () => {
      const data = await getExam(examId);
      if (!data || !data.exam) {
        onExitRef.current();
        return;
      }
      setExam(data.exam);
      setQuestions(data.questions);

      // Pre-fill existing answers from DB
      const initialAns: Record<string, string> = {};
      const initialSelf: Record<string, number> = {};
      data.questions.forEach((q: ExamQuestionRec) => {
        if (q.answer) initialAns[q.id] = q.answer;
        if (typeof q.quality === "number") initialSelf[q.id] = q.quality;
      });

      // Restore from localStorage if active session exists
      let initialRemaining: number | null = null;

      try {
        const raw = localStorage.getItem(STORAGE_KEY(examId));
        if (raw) {
          const saved: ActiveExamState = JSON.parse(raw);
          if (saved && saved.examId === examId) {
            if (saved.answers) Object.assign(initialAns, saved.answers);
            if (saved.selfGrades) Object.assign(initialSelf, saved.selfGrades);
            if (Array.isArray(saved.flaggedIndices)) {
              setFlagged(new Set(saved.flaggedIndices));
            }
            if (typeof saved.remainingSeconds === "number") {
              const elapsedAway = Math.max(0, Math.floor((Date.now() - saved.lastUpdated) / 1000));
              initialRemaining = Math.max(0, saved.remainingSeconds - elapsedAway);
            }
            showToast("Restored exam session in progress", "info");
          }
        }
      } catch {}

      setAnswers(initialAns);
      setSelfGrades(initialSelf);

      if (initialRemaining !== null) {
        setRemainingSec(initialRemaining);
      } else if (data.exam.timeLimitSec) {
        const elapsed = Math.floor((Date.now() - new Date(data.exam.startedAt).getTime()) / 1000);
        const rem = Math.max(0, data.exam.timeLimitSec - elapsed);
        setRemainingSec(rem);
      }
    })();
  }, [examId]);

  // Periodic 5-second persistence interval
  useEffect(() => {
    if (!exam || submitting) return;
    const interval = setInterval(() => {
      persistState();
    }, 5000);
    return () => clearInterval(interval);
  }, [exam, submitting, persistState]);

  const handleSubmitExam = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem(STORAGE_KEY(examId));
      }
      // Ensure any answered questions from local state are saved to DB before scoring
      for (const q of questions) {
        const selAns = answers[q.id];
        const selQuality = selfGrades[q.id];
        if (selAns || typeof selQuality === "number") {
          try {
            if (q.choicesSnapshot && q.choicesSnapshot.length > 0 && selAns) {
              await answerExamQuestion(q.id, { mode: "choice", answer: selAns });
            } else if (typeof selQuality === "number") {
              await answerExamQuestion(q.id, { mode: "self", quality: selQuality });
            }
          } catch (err) {
            console.error("[exam] Could not record the answer for question", q.id, err);
          }
        }
      }
      await completeExam(examId);
      showToast(t("exam.completedToast") || "Exam completed!", "success");
      onFinish();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Submission failed", "danger");
      setSubmitting(false);
    }
  }, [examId, questions, answers, selfGrades, onFinish, submitting, t]);

  // Countdown timer effect
  useEffect(() => {
    if (remainingSec === null || remainingSec <= 0 || submitting) return;
    const timer = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev === null) return null;
        return Math.max(0, prev - 1);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [remainingSec, submitting]);

  // Auto submit on time expiry. Submitted from a deferred task rather than
  // synchronously inside the effect body: the countdown render that first shows
  // 00:00 has to land before we navigate away to the results phase, or the
  // student never sees that time ran out. Calling it inline here also forced a
  // cascading render — setState in an effect body — on every tick that hit 0.
  useEffect(() => {
    if (remainingSec !== 0 || submitting) return;
    const id = setTimeout(() => void handleSubmitExam(), 0);
    return () => clearTimeout(id);
  }, [remainingSec, submitting, handleSubmitExam]);

  if (!exam || questions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-muted-fg">
        <Clock className="animate-spin mb-2" size={24} />
        <p className="text-xs uppercase tracking-widest font-bold">{t("exam.loadingEnv")}</p>
      </div>
    );
  }

  const curQ = questions[idx];
  const curAns = answers[curQ?.id ?? ""] ?? "";
  const curSelf = selfGrades[curQ?.id ?? ""];
  const isCurFlagged = flagged.has(idx);

  const toggleFlag = (i: number) => {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      persistState(answers, selfGrades, next, remainingSec);
      return next;
    });
  };

  const handlePickChoice = (opt: string) => {
    if (submitting || !curQ) return;
    const qId = curQ.id;
    const nextAnswers = { ...answers, [qId]: opt };
    setAnswers(nextAnswers);

    if (idx < questions.length - 1) {
      setIdx((i) => i + 1);
    }

    persistState(nextAnswers, selfGrades, flagged, remainingSec);

    queueMicrotask(() => {
      answerExamQuestion(qId, { mode: "choice", answer: opt }).catch((err) => {
        console.warn("Exam question background save error:", err);
      });
    });
  };

  const handleSelfGrade = (quality: number) => {
    if (submitting || !curQ) return;
    const qId = curQ.id;
    const nextSelf = { ...selfGrades, [qId]: quality };
    const nextAnswers = { ...answers, [qId]: quality >= 3 ? "Correct" : "Incorrect" };
    setSelfGrades(nextSelf);
    setAnswers(nextAnswers);

    if (idx < questions.length - 1) {
      setIdx((i) => i + 1);
    }

    persistState(nextAnswers, nextSelf, flagged, remainingSec);

    queueMicrotask(() => {
      answerExamQuestion(qId, { mode: "self", quality }).catch((err) => {
        console.warn("Exam grade background save error:", err);
      });
    });
  };

  const handleExit = () => {
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem(STORAGE_KEY(examId));
      }
    } catch {}
    onExit();
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const isLowTime = remainingSec !== null && remainingSec < 300; // under 5 min

  const answeredCount = Object.keys(answers).length;
  const unansweredCount = questions.length - answeredCount;

  return (
    <div className="min-h-screen bg-bg p-4 lg:p-8 space-y-6">
      {/* Header bar: Timer + Title + Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-bg/80 backdrop-blur px-6 py-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-primary">TIMED EXAM SIMULATION</p>
          <h1 className="text-xl font-bold tracking-tight text-fg">{exam.title}</h1>
        </div>

        <div className="flex items-center gap-4">
          {remainingSec !== null && (
            <div
              className={`flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-mono font-bold ${
                isLowTime
                  ? "border-danger/60 bg-danger/10 text-danger animate-pulse"
                  : "border-border bg-bg text-fg"
              }`}
            >
              <Timer size={14} />
              <span>{formatTime(remainingSec)}</span>
            </div>
          )}

          <Button variant="secondary" size="sm" onClick={handleExit}>
            Exit
          </Button>
          <Button size="sm" onClick={() => setConfirmSubmitOpen(true)} disabled={submitting}>
            <Send size={14} />{t("exam.submitExam") || "Submit Exam"}
          </Button>
        </div>
      </div>

      {/* Main Grid: Navigator Sidebar (left) + Question Card (right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
        {/* Question Navigator Panel (Sticky) */}
        <div className="lg:col-span-1 space-y-4">
          <div className="rounded-2xl border border-border bg-bg p-5 space-y-4 sticky top-6">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <h3 className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("exam.navigator")}</h3>
              <span className="font-mono text-xs font-bold text-primary">
                {answeredCount}/{questions.length} {t("exam.answered_count")}
              </span>
            </div>

            {/* Grid of question buttons */}
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, i) => {
                const isAns = !!answers[q.id];
                const isFlg = flagged.has(i);
                const isCur = i === idx;

                return (
                  <button
                    key={q.id}
                    onClick={() => setIdx(i)}
                    className={cn(
                      "relative flex h-9 w-full items-center justify-center rounded-xl border text-xs font-bold transition-all",
                      isCur
                        ? "border-primary bg-primary-container text-on-primary-container ring-2 ring-primary/40"
                        : isAns
                        ? "border-primary/40 bg-primary-container/20 text-fg"
                        : "border-border bg-bg/50 text-muted-fg hover:border-primary/30",
                      isFlg && "border-amber-500/80 bg-amber-500/10 text-amber-500"
                    )}
                  >
                    {i + 1}
                    {isFlg && (
                      <Flag size={10} className="absolute top-1 end-1 fill-amber-500 text-amber-500" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="space-y-1.5 pt-2 border-t border-border/60 text-[11px] font-bold uppercase tracking-widest text-muted-fg">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Answered ({answeredCount})
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full border border-border bg-bg" /> Unanswered ({unansweredCount})
              </div>
              <div className="flex items-center gap-2">
                <Flag size={11} className="fill-amber-500 text-amber-500" /> Flagged ({flagged.size})
              </div>
            </div>
          </div>
        </div>

        {/* Question Runner Screen */}
        <div className="lg:col-span-3 space-y-4">
          <div className="rounded-2xl border border-border bg-bg p-6 lg:p-8 space-y-6 min-h-[420px] flex flex-col justify-between">
            {/* Top row: question index + flag button */}
            <div className="flex items-center justify-between border-b border-border/60 pb-4">
              <span className="text-xs font-bold uppercase tracking-widest text-muted-fg">
                Question {idx + 1} of {questions.length} <span className="ms-2 font-mono text-primary">({idx + 1} / {questions.length})</span>
              </span>
              <button
                type="button"
                onClick={() => toggleFlag(idx)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                  isCurFlagged
                    ? "border-amber-500/60 bg-amber-500/10 text-amber-500"
                    : "border-border text-muted-fg hover:border-amber-500/40 hover:text-amber-500"
                }`}
              >
                <Flag size={12} className={isCurFlagged ? "fill-amber-500 text-amber-500" : ""} />
                {isCurFlagged ? "Flagged" : "Flag for Review"}
              </button>
            </div>

            {/* Question Stem / Content */}
            <div className="space-y-6 flex-1 flex flex-col justify-center">
              <div className="text-2xl font-bold tracking-tight text-fg leading-relaxed">
                <Markdown content={curQ.frontText} align="center" />
              </div>

              {curQ.frontImage && (
                <div className="mt-4 flex justify-center">
                  <CardImage rec={curQ.frontImage} />
                </div>
              )}

              {/* Multiple Choice Options */}
              {curQ.choicesSnapshot && curQ.choicesSnapshot.length > 0 ? (
                <div className="grid gap-3 pt-4 p-3 rounded-2xl border border-[#1e293b] bg-[#111827] shadow-lg">
                  {curQ.choicesSnapshot.map((opt) => {
                    const sel = curAns === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handlePickChoice(opt)}
                        className={`flex items-center justify-between rounded-xl border p-4 text-start text-sm font-bold transition-colors ${
                          sel
                            ? "border-[#6366f1] bg-[#6366f1] text-white"
                            : "border-[#1e293b] bg-[#0b0f17] text-fg hover:border-[#6366f1]/50 hover:bg-[#131b2e]"
                        }`}
                      >
                        <span>{opt}</span>
                        {sel && <CheckCircle2 size={16} className="shrink-0 text-primary" />}
                      </button>
                    );
                  })}
                </div>
              ) : (
                /* Basic / Cloze Self Grade */
                <div className="space-y-3 pt-4">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-fg">
                    {t("exam.rateYourResponse") || "Rate your response:"}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      variant={curSelf === 1 ? "primary" : "secondary"}
                      onClick={() => handleSelfGrade(1)}
                      size="sm"
                      className="text-red-400"
                    >
                      {t("ui.again") || "Again"}
                    </Button>
                    <Button
                      variant={curSelf === 2 ? "primary" : "secondary"}
                      onClick={() => handleSelfGrade(2)}
                      size="sm"
                      className="text-amber-400"
                    >
                      {t("ui.hard") || "Hard"}
                    </Button>
                    <Button
                      variant={curSelf === 3 ? "primary" : "secondary"}
                      onClick={() => handleSelfGrade(3)}
                      size="sm"
                      className="text-emerald-400"
                    >
                      {t("ui.good") || "Good"}
                    </Button>
                    <Button
                      variant={curSelf === 5 ? "primary" : "secondary"}
                      onClick={() => handleSelfGrade(5)}
                      size="sm"
                      className="text-blue-400"
                    >
                      {t("ui.easy") || "Easy"}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Nav Bar */}
            <div className="flex items-center justify-between border-t border-border/60 pt-4">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIdx((i) => Math.max(0, i - 1))}
                disabled={idx === 0}
              >
                <ChevronLeft size={16} />{t("exam.previous") || "Previous"}
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))}
                disabled={idx === questions.length - 1}
              >
                {t("exam.next") || "Next"}<ChevronRight size={16} />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Submission Confirmation Modal */}
      <Modal open={confirmSubmitOpen} onClose={() => setConfirmSubmitOpen(false)} title={t("exam.submitExamModalTitle") || "Submit Exam?"}>
        <div className="space-y-4">
          <p className="text-sm text-fg">
            {t("exam.submitExamConfirmText") || "Are you sure you want to finish and submit your exam?"}
          </p>
          {unansweredCount > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-500">
              <AlertTriangle size={16} className="shrink-0" />
              <span>{t("exam.unansweredWarning", { count: unansweredCount }) || `You have ${unansweredCount} unanswered question(s).`}</span>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirmSubmitOpen(false)}>{t("exam.continueExam") || "Continue Exam"}</Button>
            <Button onClick={handleSubmitExam} disabled={submitting}>
              {submitting ? (t("exam.submitting") || "Submitting…") : (t("exam.confirmSubmit") || "Confirm & Submit")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
