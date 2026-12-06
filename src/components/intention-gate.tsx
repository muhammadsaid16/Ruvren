"use client";

// ─── Start-Session Intention gate ──────────────────────────────────────
// Raised instead of beginning a session blind: the student names the subject,
// the task and a micro-goal, so the session that gets logged actually says what
// it was for. Extracted from app/focus/page.tsx, which kept it inline.

import { motion, AnimatePresence } from "framer-motion";
import { X, Play } from "lucide-react";
import { useT } from "@/lib/i18n";
import type { SubjectRec, TaskRec } from "@/lib/db";
import { ModalPortal } from "@/components/modal-portal";

interface IntentionGateProps {
  show: boolean;
  onClose: () => void;
  onStart: () => void;
  subjects: SubjectRec[];
  visibleTasks: TaskRec[];
  selectedSubjectId: string;
  onSelectSubject: (id: string) => void;
  selectedTaskId: string;
  onSelectTask: (id: string) => void;
  goalText: string;
  onGoalTextChange: (text: string) => void;
}

export function IntentionGate({
  show,
  onClose,
  onStart,
  subjects,
  visibleTasks,
  selectedSubjectId,
  onSelectSubject,
  selectedTaskId,
  onSelectTask,
  goalText,
  onGoalTextChange,
}: IntentionGateProps) {
  const t = useT();
  return (
    <ModalPortal>
      <AnimatePresence>
        {show && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-scrim/80 p-4 backdrop-blur-md"
            onClick={onClose}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ type: "spring", damping: 26, stiffness: 260 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-border-strong ring-1 ring-white/10 bg-surface-raised p-6 text-fg shadow-[0_25px_60px_rgba(0,0,0,0.85)]"
            >
              <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-3">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-fg">{t("focusMode.setIntention")}</h2>
                  <p className="mt-1 text-xs text-muted-fg">{t("focusMode.intentionHint")}</p>
                </div>
                <button
                  onClick={onClose}
                  aria-label={t("common.close")}
                  className="rounded-lg p-1 text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-fg">{t("focusMode.selectSubject")}</label>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => onSelectSubject(e.target.value)}
                    className="w-full rounded-xl border border-border-strong bg-muted/80 px-3.5 py-2.5 text-sm text-fg focus:border-primary focus:outline-none"
                  >
                    <option value="" className="bg-surface-raised">
                      {t("dash.all")}
                    </option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id} className="bg-surface-raised">
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-fg">{t("focusMode.chooseTask")}</label>
                  <select
                    value={selectedTaskId}
                    onChange={(e) => onSelectTask(e.target.value)}
                    className="w-full rounded-xl border border-border-strong bg-muted/80 px-3.5 py-2.5 text-sm text-fg focus:border-primary focus:outline-none"
                  >
                    <option value="" className="bg-surface-raised">
                      {t("dash.all")}
                    </option>
                    {visibleTasks.map((task) => (
                      <option key={task.id} value={task.id} className="bg-surface-raised">
                        {task.title}
                      </option>
                    ))}
                  </select>
                  {visibleTasks.length === 0 && (
                    <p className="mt-1.5 text-[11px] text-muted-fg/70">{t("focusMode.noTasks")}</p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted-fg">{t("focusMode.intentionMicroGoal")}</label>
                  <input
                    type="text"
                    autoFocus
                    value={goalText}
                    onChange={(e) => onGoalTextChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onClose();
                        onStart();
                      }
                    }}
                    placeholder={t("focus.goalPlaceholder")}
                    className="w-full rounded-xl border border-border-strong bg-muted/80 px-3.5 py-2.5 text-sm text-fg placeholder:text-muted-fg/60 focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  onClick={onClose}
                  className="rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-muted-fg transition-colors hover:bg-surface-hover hover:text-fg"
                >
                  {t("focusMode.intentionSkip")}
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onStart();
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-all hover:bg-primary/90 active:scale-95 shadow-md shadow-primary/20"
                >
                  <Play size={16} />
                  {t("focusMode.intentionStart")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
}
