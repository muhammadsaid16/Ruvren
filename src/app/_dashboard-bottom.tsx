// @ts-nocheck
"use client";
import { container, item } from "./dashboard-motion";

import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart2,
  BookMarked,
  BookOpen,
  Brain,
  CalendarCheck,
  CalendarRange,
  ClipboardCheck,
  Clock,
  Compass,
  FileQuestion,
  Flame,
  FolderPlus,
  GraduationCap,
  Layers,
  Lock,
  Play,
  Plus,
  Quote,
  Sparkles,
  Target,
  Wand2,
  Zap,
  AlertTriangle,
  ChevronDown,
  CheckSquare,
} from "lucide-react";
import Link from "next/link";
import { Card, CountUp, StudyAllDueButton } from "@/components/dashboard-parts";
import { TopBar } from "@/components/topbar";
import { FocusZone } from "@/components/focus-zone";
import { DailyProgress } from "@/components/daily-progress";
import { ElementDot } from "@/components/element-dot";
import { AtRiskCardsList } from "@/components/dashboard/at-risk-cards-list";
import DueDecksList, { type DueCard } from "@/components/dashboard/due-decks-list";
import WeeklyExamBanner from "@/components/dashboard/weekly-exam-banner";
import { MemoryRetentionCard } from "@/components/memory-retention-card";
import { AiImportModal } from "@/components/ai-import-modal";
import { formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui";
import { OnboardingHero } from "@/components/onboarding-hero";
import { RuvrenLogo } from "@/components/ruvren-logo";

type DashboardBottomProps = { ctx: Record<string, any> };

export function DashboardBottom({ ctx }: DashboardBottomProps) {
  const { action, activeExams, allCards, bundlesList, completionRate, converterOpen, dueCards, goalCardsPerDay, goalCounts, goalMinutesPerDay, isAr, isFresh, loadStarter, notesList, nowMs, router, selectedNoteId, setConverterOpen, setSelectedNoteId, starterLoading, stats, studyTimeStr, t, todayData, topWeakness, upcomingTasks } = ctx;
  return (
    <>
      {/* BEGIN: BottomSection (Daily Insight, Retention Progress, Upcoming Tasks) */}
      <motion.section
        variants={container}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6"
      >
        {/* Card 1: Daily Insight */}
        <motion.div
          variants={item}
          className="lg:col-span-4 rounded-3xl bg-surface border border-border p-6 flex flex-col justify-between relative overflow-hidden shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Quote size={16} />
            </div>
            <span className="text-[10px] uppercase tracking-widest text-primary font-bold">
              {isAr ? "إضاءة يومية" : "Daily Insight"}
            </span>
          </div>
          <div className="relative z-10 my-4">
            <blockquote className="text-sm sm:text-base font-medium text-fg leading-snug">
              {isAr
                ? "«التعلم لا يُرهق العقل قط. اجعل كل يوم خطوة واعية نحو الإتقان والتميز.»"
                : "“Learning never exhausts the mind. Make every day a deliberate step forward toward mastery.”"}
            </blockquote>
            <p className="text-xs font-bold text-primary mt-3 tracking-wide">
              {isAr ? "— فلسفة رُفرن" : "— Ruvren Philosophy"}
            </p>
          </div>
          <div className="w-full rounded-2xl bg-muted/50 border border-border flex justify-between px-4 items-center py-2.5">
            <div className="flex items-center gap-1.5 text-xs text-muted-fg font-medium">
              <Sparkles size={14} className="text-primary" />
              <span>{isAr ? "واصل التقدم نحو أهدافك" : "Keep pushing forward"}</span>
            </div>
            <Compass size={18} className="text-primary" />
          </div>
        </motion.div>

        {/* Card 2: Retention Trajectory / Progress Chart */}
        <motion.div
          variants={item}
          className="lg:col-span-4 rounded-3xl bg-[#111827] border border-[#1e293b] p-6 flex flex-col justify-between shadow-lg"
        >
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-white tracking-tight">
                {isAr ? "كيف تعمل خوارزمية FSRS" : "How FSRS Memory Works"}
              </h2>
              <p className="text-[11px] text-slate-400">
                {isAr ? "منحنى استبقاء الذاكرة المتوقع" : "Projected retention curve"}
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#6366f1]/20 border border-[#6366f1]/30 text-[#818cf8] font-mono font-bold text-[10px]">
              {isAr ? "94% حد أقصى" : "94% Max"}
            </span>
          </div>

          <div className="my-2 flex h-24 items-end gap-2.5">
            {[
              { day: isAr ? "اليوم 1" : "Day 1", pct: 35 },
              { day: isAr ? "اليوم 3" : "Day 3", pct: 55 },
              { day: isAr ? "اليوم 7" : "Day 7", pct: 78 },
              { day: isAr ? "اليوم 14" : "Day 14", pct: 94 },
            ].map((b) => (
              <div key={b.day} className="flex flex-1 flex-col items-center gap-1">
                <span className="font-mono text-[10px] font-bold tabular-nums text-slate-300">{b.pct}%</span>
                <div className="flex h-16 w-full items-end rounded-lg bg-[#0b0f17] p-1">
                  <div
                    className={
                      b.pct === 94
                        ? "w-full rounded bg-[#10b981] shadow-[0_0_10px_rgba(16,185,129,0.5)]"
                        : "w-full rounded bg-gradient-to-t from-[#4f46e5] to-[#818cf8]"
                    }
                    style={{ height: `${b.pct}%` }}
                    role="img"
                    aria-label={`${b.day}: ${b.pct}% retention`}
                  />
                </div>
                <span className="text-[10px] font-semibold text-slate-400">{b.day}</span>
              </div>
            ))}
          </div>

          <div className="mt-3 pt-3 border-t border-[#1e293b] flex items-center justify-between text-xs text-slate-400">
            <span>{isAr ? "تكرار متباعد ذكي" : "FSRS spaced repetition"}</span>
            <span className="text-[#10b981] font-bold">
              {isAr ? "+18% استبقاء أقوى" : "+18% retention"}
            </span>
          </div>
        </motion.div>

        {/* Card 3: Upcoming Tasks */}
        <motion.div
          variants={item}
          className="lg:col-span-4 md:col-span-2 rounded-3xl bg-[#111827] border border-[#1e293b] p-6 flex flex-col justify-between shadow-lg"
        >
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <CalendarCheck size={18} className="text-[#818cf8]" />
                <span>{isAr ? "المهام القادمة" : "Upcoming Tasks"}</span>
              </h2>
              <Link
                href="/plan"
                className="text-xs font-bold text-[#818cf8] hover:text-white transition-colors flex items-center gap-1"
              >
                <span>{isAr ? "عرض الكل" : "View All"}</span>
                <ArrowRight size={13} className="rtl:rotate-180" />
              </Link>
            </div>

            <div className="space-y-2.5">
              {upcomingTasks.length > 0 ? (
                upcomingTasks.slice(0, 3).map((task) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#0b0f17]/70 hover:bg-[#0b0f17] border border-[#1e293b] transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        readOnly
                        className="w-4 h-4 rounded border-[#334155] bg-[#111827] text-[#6366f1] focus:ring-[#6366f1]/25 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 truncate">
                        <h3 className="text-xs font-bold text-white truncate">{task.title}</h3>
                        <p className="text-[10px] text-slate-400 truncate">
                          {task.estimateMin ? `~${task.estimateMin}${isAr ? "د" : "m"}` : isAr ? "مهمة" : "Task"} · {task.dueDate ? new Date(task.dueDate).toLocaleDateString(isAr ? "ar-EG" : undefined) : isAr ? "معلقة" : "Pending"}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <>
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#0b0f17]/70 border border-[#1e293b]">
                    <div className="flex items-center gap-2.5">
                      <CheckSquare size={15} className="text-[#818cf8]" />
                      <div>
                        <h3 className="text-xs font-bold text-slate-300">
                          {isAr ? "مراجعة الفصل 3 — الرياضيات" : "Review Chapter 3 — Mathematics"}
                        </h3>
                        <p className="text-[10px] text-slate-400">
                          {isAr ? "مجدولة · 7:00 م" : "Scheduled · 7:00 PM"}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#0b0f17]/70 border border-[#1e293b]">
                    <div className="flex items-center gap-2.5">
                      <CheckSquare size={15} className="text-[#10b981]" />
                      <div>
                        <h3 className="text-xs font-bold text-slate-300">
                          {isAr ? "حل 20 مسألة تدريبية" : "Solve 20 Practice Problems"}
                        </h3>
                        <p className="text-[10px] text-slate-400">
                          {isAr ? "غداً · 8:00 ص" : "Tomorrow · 8:00 AM"}
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <Link
            href="/plan"
            className="mt-3 w-full py-2 rounded-xl bg-[#0b0f17] hover:bg-[#1e293b] border border-[#1e293b] text-xs font-bold text-slate-300 hover:text-white transition-colors flex items-center justify-center gap-1.5"
          >
            <Plus size={14} className="text-[#818cf8]" />
            <span>{isAr ? "إضافة مهمة جديدة" : "Add New Task"}</span>
          </Link>
        </motion.div>
      </motion.section>
    </>
  );
}
