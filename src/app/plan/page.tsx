"use client";

// ─── /plan — Study Planner (Agent 6) ─────────────────────────────
// Renders the distributed daily plan (Contract 4 PlannerDay[]) with
// weakness-first practice, exam markers, and task management. Planning
// logic lives in lib/planner.ts; this page only assembles inputs and
// renders.

import { useCallback, useState } from "react";
import { dayKey } from "@/lib/day-key";
import { formatNumericDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { HubTabs } from "@/components/hub-tabs";
import { useAppStore } from "@/lib/store";
import { getPlannerData, createTask, moveTask, deleteTask } from "@/app/actions";
import { buildPlan } from "@/lib/planner";
import type { PlannerDay } from "@/lib/contracts";
import type { ExamRec } from "@/lib/db";
import type { WeaknessSignal } from "@/lib/contracts";
import { Button, Modal, Input } from "@/components/ui";
import { PageLoader } from "@/components/page-loader";
import { cn } from "@/lib/utils";
import { CircleDot, Clock, Flame, Plus, Trash2, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { useLiveData } from "@/lib/use-live-data";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];

/** Capacity presets offered next to Auto (minutes/day). */
const CAPACITY_PRESETS = [30, 45, 60, 90, 120];

export default function PlanPage() {
  const t = useT();
  const [refreshKey, setRefreshKey] = useState(0);
  const liveData = useLiveData(() => getPlannerData(), [refreshKey]);
  const data = liveData ?? null;
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [estimate, setEstimate] = useState("20");
  const [creating, setCreating] = useState(false);
  // Planner settings live in the store (localStorage) so the plan the student
  // shapes is the plan they get back next time.
  const plannerDailyMinutes = useAppStore((s) => s.plannerDailyMinutes);
  const plannerHorizonDays = useAppStore((s) => s.plannerHorizonDays);
  const plannerStudyDays = useAppStore((s) => s.plannerStudyDays);
  const setPlannerDailyMinutes = useAppStore((s) => s.setPlannerDailyMinutes);
  const setPlannerHorizonDays = useAppStore((s) => s.setPlannerHorizonDays);
  const setPlannerStudyDays = useAppStore((s) => s.setPlannerStudyDays);

  const reload = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const create = async () => {
    if (!title.trim()) return;
    setCreating(true);
    try {
      await createTask({
        title: title.trim(),
        dueDate: dueDate ? new Date(`${dueDate}T12:00:00`) : null,
        estimateMin: parseInt(estimate) || null,
      });
      setTitle("");
      setDueDate("");
      setEstimate("20");
      setModalOpen(false);
      await reload();
    } finally {
      setCreating(false);
    }
  };

  if (!data) return <PageLoader variant="plan" testId="plan-data" />;

  const plan = buildPlan({
    cards: data.cards,
    tasks: data.tasks,
    weakness: data.weakness,
    exams: data.exams.map((e) => ({ title: e.title, dueDate: e.startedAt as Date | string | null, status: e.status })),
    sessions: data.sessions.map((s) => ({ startedAt: s.startedAt, durationMin: s.durationMin })),
    // The student's own settings (persisted, clamped by the store).
    config: {
      capacityMinutes: plannerDailyMinutes,
      horizonDays: plannerHorizonDays,
      studyDays: plannerStudyDays,
    },
  });

  // Exam markers: in-progress exams act as study targets on their start day.
  const examDates = new Map<string, string[]>();
  for (const e of data.exams as ExamRec[]) {
    if (e.status !== "in_progress") continue;
    const key = dayKey(new Date(e.startedAt));
    examDates.set(key, [...(examDates.get(key) ?? []), e.title]);
  }

  return (
    <div className="page-gutter cq space-y-6">
      <HubTabs hub="focus" />
      {/* Header — standard v2 page header (eyebrow → title → subtitle) */}
      <div className="mb-6 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-[var(--shadow-card)]">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
          {t("nav.focus")}
        </span>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.plan")}</h1>
        <p className="mt-1.5 text-sm text-muted-fg">{t("page.plan.subtitle")}</p>
      </div>

      {/* Plan settings — the knobs the planner actually reads. Auto keeps the
          old behaviour (capacity derived from real sessions); an explicit
          number, a longer horizon, or a shorter week reshape the plan live. */}
      <section className="space-y-3 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-[var(--shadow-card)]">
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("plan.settings")}</p>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("plan.capacity")}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPlannerDailyMinutes(null)}
                aria-pressed={plannerDailyMinutes === null}
                className={cn(
                  "tap-target rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest transition-colors",
                  plannerDailyMinutes === null ? "border-[#6366f1] bg-[#6366f1] text-white" : "border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:border-[#6366f1] hover:text-white"
                )}
              >
                {t("plan.capacity_auto")}
              </button>
              {CAPACITY_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPlannerDailyMinutes(m)}
                  aria-pressed={plannerDailyMinutes === m}
                  className={cn(
                    "tap-target rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums transition-colors",
                    plannerDailyMinutes === m ? "border-[#6366f1] bg-[#6366f1] text-white" : "border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:border-[#6366f1] hover:text-white"
                  )}
                >
                  {m}m
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("plan.horizon_setting")}</p>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={7}
                max={60}
                value={String(plannerHorizonDays)}
                onChange={(e) => setPlannerHorizonDays(Number(e.target.value) || plannerHorizonDays)}
                className="w-20"
              />
              <span className="text-[10px] uppercase tracking-widest text-muted-fg">{t("plan.days")}</span>
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg">{t("plan.study_days")}</p>
            <div className="flex items-center gap-1">
              {DAY_INITIALS.map((label, dow) => {
                const on = plannerStudyDays.includes(dow);
                return (
                  <button
                    key={dow}
                    type="button"
                    aria-label={DAY_LABELS[dow]}
                    aria-pressed={on}
                    onClick={() => {
                      if (on && plannerStudyDays.length === 1) return; // keep at least one
                      setPlannerStudyDays(on ? plannerStudyDays.filter((d) => d !== dow) : [...plannerStudyDays, dow]);
                    }}
                    className={cn(
                      "tap-target h-8 w-8 rounded-lg border text-[11px] font-bold transition-colors",
                      on ? "border-[#6366f1] bg-[#6366f1] text-white" : "border-[#1e293b] bg-[#0b0f17] text-muted-fg hover:border-[#6366f1] hover:text-white"
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard
          icon={<Clock size={15} />}
          label={t("plan.capacity")}
          value={`${plan.capacityPerDay}m`}
          hint={plan.capacitySource === "manual" ? t("plan.capacity_hint_manual") : t("plan.capacity_hint")}
        />
        <StatCard icon={<Zap size={15} />} label={t("plan.review")} value={`${plan.totals.reviewMinutes}m`} hint={t("plan.review_hint")} />
        <StatCard icon={<Flame size={15} />} label={t("plan.practice")} value={`${plan.totals.practiceMinutes}m`} hint={t("plan.practice_hint")} />
        <StatCard icon={<CircleDot size={15} />} label={t("plan.tasks")} value={`${plan.totals.taskMinutes}m`} hint={t("plan.tasks_hint")} />
      </div>

      <section className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("plan.horizon").replace("{n}", String(plan.days.length))}</p>
          <Button size="sm" variant="ghost" onClick={() => setModalOpen(true)}><Plus size={14} />{t("plan.add_task")}</Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
          {plan.days.map((d) => (
            <PlanDayCard key={d.date} day={d} exams={examDates.get(d.date) ?? []} />
          ))}
        </div>
        {plan.overloadDay && (
          <p className="rounded-xl border border-warning/40 bg-tertiary/10 px-4 py-2.5 text-xs font-bold text-tertiary">
            {t("plan.overloaded").replace("{date}", plan.overloadDay)}
          </p>
        )}
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-[var(--shadow-card)] space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{t("plan.weak_topics")}</p>
          {data.weakness.length === 0 && <p className="text-sm text-slate-400">{t("plan.no_weakness")}</p>}
          {data.weakness.map((w) => (
            <WeakRow key={`${w.topicId}-${w.label}`} w={w} />
          ))}
        </div>

        <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-[var(--shadow-card)] space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{t("plan.open_tasks")}</p>
          {data.tasks.filter((x) => x.status !== "done").length === 0 && (
            <p className="text-sm text-slate-400">{t("plan.no_tasks")}</p>
          )}
          {data.tasks.filter((x) => x.status !== "done").map((task) => (
            <div key={task.id} className="flex items-center justify-between rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3 py-2.5 hover:bg-[#131b2e] transition-colors">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-white">{task.title}</p>
                <p className="text-[10px] uppercase tracking-widest text-slate-400 font-mono">
                  {task.dueDate ? `${t("plan.due")} ${formatNumericDate(task.dueDate)} · ` : ""}
                  {task.estimateMin ? `${task.estimateMin}m` : t("plan.no_estimate")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button aria-label={t("plan.done")} onClick={() => moveTask(task.id, "done").then(reload)} className="text-slate-400 hover:text-emerald-400">
                  ✓
                </button>
                <button aria-label={t("plan.delete_task")} onClick={() => deleteTask(task.id).then(reload)} className="text-slate-400 hover:text-red-400">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t("plan.add_task")}>
        <div className="space-y-4">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("plan.task_title")} />
          <div className="grid grid-cols-2 gap-3">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            <Input type="number" min={5} value={estimate} onChange={(e) => setEstimate(e.target.value)} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={create} disabled={creating || !title.trim()}>{creating ? t("common.loading") : t("common.create")}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function StatCard({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint: string }) {
  return (
    <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-[var(--shadow-card)] flex flex-col justify-between">
      <div>
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">{icon}{label}</p>
        <p className="mt-2 text-3xl font-extrabold tracking-tight text-white font-mono">{value}</p>
      </div>
      <p className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{hint}</p>
    </div>
  );
}

function PlanDayCard({ day, exams }: { day: PlannerDay; exams: string[] }) {
  const t = useT();
  const [y, m, d] = day.date.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const total = day.totalMinutes;
  const intensity = total === 0 ? "bg-[#1e293b]" : total < 20 ? "bg-[#10b981]/40" : total < 45 ? "bg-[#10b981]" : total < 75 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className={cn("rounded-2xl border border-[#1e293b] bg-[#111827] space-y-2 p-3.5 shadow-sm hover:border-[#6366f1]/50 transition-all", exams.length > 0 && "border-[#6366f1]")}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 font-mono">
          {DAY_LABELS[date.getDay()]} {d}
        </p>
        <span className={cn("h-2 w-2 rounded-full", intensity)} />
      </div>
      {day.dueCount > 0 && <p className="text-[11px] font-bold text-white font-mono">{day.dueCount} {t("plan.due_cards")}</p>}
      {day.practiceMinutes > 0 && <p className="text-[11px] text-[#818cf8] font-mono">+{day.practiceMinutes}m {t("plan.practice_short")}</p>}
      {day.taskTitles.slice(0, 2).map((title) => (
        <p key={title} className="truncate text-[11px] text-slate-400">· {title}</p>
      ))}
      {exams.map((x) => (
        <p key={x} className="truncate text-[11px] font-bold text-[#818cf8]">★ {x}</p>
      ))}
    </div>
  );
}

function WeakRow({ w }: { w: WeaknessSignal }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-bold tracking-tight text-white">{w.label}</p>
        <p className="truncate text-[10px] uppercase tracking-widest text-slate-400 font-mono">{w.evidence}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {w.trend === "improving" ? <TrendingUp size={14} className="text-emerald-400" /> : w.trend === "worsening" ? <TrendingDown size={14} className="text-red-400" /> : null}
        <span className={cn(
          "rounded-full px-2 py-0.5 text-[10px] font-black font-mono",
          w.score >= 60 ? "bg-red-500/15 text-red-400" : w.score >= 35 ? "bg-amber-500/15 text-amber-400" : "bg-emerald-500/15 text-emerald-400"
        )}>
          {w.score}
        </span>
      </div>
    </div>
  );
}
