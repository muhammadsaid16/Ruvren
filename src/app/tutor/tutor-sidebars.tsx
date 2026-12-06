import { Check, History, Layers, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { SavedTutorSession, StepPlan } from "./tutor-types";

interface RoadmapSidebarProps {
  isAr: boolean;
  planSteps: StepPlan[];
  currentStepIndex: number;
  sessionPhase: SavedTutorSession["sessionPhase"];
  clarifiedGoal: string;
  roadmapDrawerOpen: boolean;
  onClose: () => void;
}

export function RoadmapSidebar({
  isAr,
  planSteps,
  currentStepIndex,
  sessionPhase,
  clarifiedGoal,
  roadmapDrawerOpen,
  onClose,
}: RoadmapSidebarProps) {
  if (planSteps.length === 0 || !roadmapDrawerOpen) return null;

  return (
    <Modal open onClose={onClose} title={isAr ? "خطة التعلّم" : "Learning plan"}>
      <div className="flex items-center justify-between pb-3 border-b border-border/80 mb-3">
        <span className="font-bold text-xs text-fg flex items-center gap-1.5">
          <Layers size={14} className="text-primary" />
          <span>{isAr ? "شجرة الاستيعاب الدنيا" : "Derivation Tree"}</span>
        </span>
      </div>

      {clarifiedGoal && (
        <div className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-2.5 text-[11px]">
          <span className="font-semibold text-primary block mb-0.5">{isAr ? "الهدف المستهدف:" : "Target Goal:"}</span>
          <span className="text-fg">{clarifiedGoal}</span>
        </div>
      )}

      <div className="space-y-2">
        {planSteps.map((step, index) => {
          const isPassed = index < currentStepIndex || sessionPhase === "completed";
          const isCurrent = index === currentStepIndex && sessionPhase !== "completed";

          return (
            <div
              key={step.stepNumber}
              className={cn(
                "rounded-xl border p-2.5 text-xs transition-all",
                isCurrent
                  ? "border-primary bg-primary/10 shadow-xs"
                  : isPassed
                  ? "border-emerald-500/30 bg-emerald-500/5 "
                  : "border-border/60 bg-bg/50 "
              )}
            >
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                    isPassed ? "bg-emerald-500 text-white" : isCurrent ? "bg-primary text-white" : "bg-muted-fg/20 text-muted-fg"
                  )}
                >
                  {isPassed ? <Check size={11} /> : step.stepNumber}
                </span>
                <span className="font-medium text-fg text-sm">{step.title}</span>
              </div>
              <p className="text-xs text-muted-fg leading-relaxed ps-7">{step.targetProposition}</p>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

interface HistoryDrawerProps {
  isAr: boolean;
  sessions: SavedTutorSession[];
  activeSessionId: string;
  onReset: () => void;
  onClose: () => void;
  onResume: (session: SavedTutorSession) => void;
  onDelete: (sessionId: string, event: React.MouseEvent<HTMLButtonElement>) => void;
}

export function HistoryDrawer({
  isAr,
  sessions,
  activeSessionId,
  onReset,
  onClose,
  onResume,
  onDelete,
}: HistoryDrawerProps) {
  return (
    <Modal open onClose={onClose} title={isAr ? "الجلسات السابقة" : "Past sessions"} maxWidth="max-w-xl">
      <div className="flex items-center justify-between pb-3 border-b border-border/80 mb-3">
        <span className="font-bold text-xs text-fg flex items-center gap-1.5">
          <History size={15} className="text-primary" />
          <span>{isAr ? "سجل الجلسات السابقة" : "Session History"}</span>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">{sessions.length}</span>
        </span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onReset} className="flex items-center gap-1 rounded-lg border border-border bg-surface-hover px-2 py-1 text-[11px] font-semibold text-fg hover:border-primary/40 transition-colors" title={isAr ? "جلسة جديدة" : "New Session"}>
            <Plus size={12} />
            <span>{isAr ? "جلسة جديدة" : "New"}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto pe-1">
        {sessions.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-fg">
            <History size={26} className="mx-auto mb-2 opacity-40" />
            <p className="font-medium">{isAr ? "لا توجد جلسات محفوظة بعد" : "No saved sessions yet"}</p>
            <p className="text-[10px] text-muted-fg/70 mt-1">{isAr ? "يتم حفظ جلساتك تلقائياً في المتصفح لاستئنافها في أي وقت دون تسجيل دخول." : "Your conversations are saved on this device. Pick one up whenever you like."}</p>
          </div>
        ) : (
          sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            const dateStr = new Date(session.updatedAt).toLocaleDateString(isAr ? "ar-EG" : "en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

            return (
              <div key={session.id} role="button" tabIndex={0} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onResume(session); } }} onClick={() => onResume(session)} className={cn("group relative cursor-pointer rounded-xl border p-3 text-xs transition-all", isActive ? "border-primary bg-primary/10 shadow-xs" : "border-border/80 bg-surface/80 hover:border-primary/40 hover:bg-surface-hover")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-fg truncate text-xs">{session.title || session.topic || (isAr ? "جلسة بدون عنوان" : "Untitled")}</span>
                      {isActive && <span className="rounded-full bg-primary text-white px-1.5 py-0.2 text-[9px] font-bold">{isAr ? "النشطة" : "Active"}</span>}
                    </div>
                    {session.clarifiedGoal && <p className="text-[10px] text-muted-fg line-clamp-1 mt-0.5">{session.clarifiedGoal}</p>}
                  </div>
                  <button type="button" onClick={(event) => onDelete(session.id, event)} aria-label={isAr ? "حذف الجلسة" : "Delete session"} className="p-3 text-muted-fg hover:text-red-500 rounded-md transition-opacity" title={isAr ? "حذف الجلسة" : "Delete session"}>
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[10px] text-muted-fg pt-2 border-t border-border/40">
                  <span className="flex items-center gap-1">
                    <span className={cn("h-1.5 w-1.5 rounded-full", session.sessionPhase === "completed" ? "bg-emerald-500" : session.sessionPhase === "teaching" ? "bg-primary" : "bg-amber-500")} />
                    <span>{session.sessionPhase === "completed" ? (isAr ? "مكتملة 🎉" : "Completed") : session.sessionPhase === "teaching" ? `${isAr ? "الخطوة" : "Step"} ${session.currentStepIndex + 1}/${session.planSteps?.length || 1}` : isAr ? "قيد التشخيص" : "Probing"}</span>
                  </span>
                  <span>{dateStr}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}
