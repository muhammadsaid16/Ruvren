// @ts-nocheck
"use client";
import { DashboardBottom } from "./_dashboard-bottom";
import { SPRING, container, item } from "./dashboard-motion";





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

type DashboardViewProps = { ctx: Record<string, any> };

export function DashboardView({ ctx }: DashboardViewProps) {
  const { action, activeExams, allCards, bundlesList, completionRate, converterOpen, dueCards, goalCardsPerDay, goalCounts, goalMinutesPerDay, isAr, isFresh, loadStarter, notesList, nowMs, router, selectedNoteId, setConverterOpen, setSelectedNoteId, starterLoading, stats, studyTimeStr, t, todayData, topWeakness, upcomingTasks } = ctx;
  return  (
    // `data-testid="dashboard-ready"` is the deterministic ready state: this
    // element exists only after the IndexedDB read behind `stats` resolved and
    // React rendered the dashboard, so an automated run has one thing to wait
    // for instead of a fixed sleep on top of the loader above.
    <div className="page-gutter space-y-6" data-testid="dashboard-ready" data-hydrated="true">
      <TopBar dueCards={stats.dueCards} />

      {/* BEGIN: Stitch Workspace Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="relative overflow-hidden rounded-3xl bg-surface border border-border shadow-xl p-6 sm:p-8 lg:p-10"
      >
        <div className="absolute -top-24 -left-20 w-96 h-96 bg-[#6366f1]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 right-1/4 w-80 h-80 bg-[#38bdf8]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5 text-start">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary/15 border border-primary/30 text-primary text-xs font-semibold backdrop-blur-sm">
              <Lock size={14} className="text-primary" />
              <span>{isAr ? "منصة التعلّم المتكاملة" : "Comprehensive Learning Platform"}</span>
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-fg leading-tight">
              {isAr ? "مرحباً بك في " : "Welcome to "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-[#818cf8] to-info">
                {isAr ? "روفـرن" : "Ruvren"}
              </span>
            </h1>
            <p className="text-muted-fg text-sm sm:text-base leading-relaxed max-w-xl font-normal">
              {isAr
                ? "مساحتك الذكية للمذاكرة والتنظيم. تعمل بالكامل داخل متصفحك. ملاحظات، بطاقات ذكية واختبارات — كلها في مكان واحد متكامل."
                : "Your smart workspace for studying and organizing. Runs entirely inside your browser. Notes, smart flashcards, and quizzes — all gathered in one cohesive place."}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href={isFresh ? "/subjects" : "/study"}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-primary hover:bg-primary/90 text-on-color font-semibold text-sm shadow-[var(--shadow-card)] shadow-primary/30 hover:shadow-primary/50 transition-all transform hover:-translate-y-0.5"
              >
                <span>{isFresh ? (isAr ? "ابدأ الآن" : "Start Now") : (isAr ? "ابدأ جلسة مذاكرة اليوم" : "Start today's study session")}</span>
                <ArrowRight size={16} />
              </Link>
              <Link
                href="/subjects"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-muted hover:bg-surface-hover border border-border text-fg text-sm font-semibold transition-all hover:border-border-strong"
              >
                <Play size={14} className="fill-current text-primary" />
                <span>{isAr ? "استكشف المكتبة" : "Explore Library"}</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center lg:justify-end relative py-4">
            <div className="relative w-full max-w-[460px] h-[310px] flex items-center justify-center select-none">
              {/* Bottom Ambient Glow & Reflection Pedestal */}
              <div className="absolute -bottom-6 w-80 h-20 bg-gradient-to-r from-[#6366f1]/25 via-[#38bdf8]/25 to-[#10b981]/20 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute bottom-1 w-72 h-6 rounded-full bg-gradient-to-r from-transparent via-[#6366f1]/20 to-transparent border-t border-[#6366f1]/30 blur-[1px] pointer-events-none" />

              {/* Stack Card 3 (Back Layer - Tilted Right) */}
              <div
                className="absolute w-44 h-56 rounded-2xl bg-[#111827]/70 border border-[#1e293b] shadow-xl transform rotate-6 translate-x-5 -translate-y-1 pointer-events-none transition-transform"
                style={{
                  backgroundImage: "radial-gradient(circle at 50% 30%, rgba(99,102,241,0.12), transparent 70%)"
                }}
              />

              {/* Stack Card 2 (Middle Layer - Tilted Left) */}
              <div
                className="absolute w-46 h-58 rounded-2xl bg-[#131b2e]/85 border border-[#6366f1]/30 shadow-2xl transform -rotate-3 -translate-x-3 translate-y-1 pointer-events-none transition-transform"
                style={{
                  backgroundImage: "radial-gradient(circle at 50% 30%, rgba(56,189,248,0.12), transparent 70%)"
                }}
              />

              {/* Stack Card 1 (Main Foreground Hero Card) */}
              <motion.div
                whileHover={{ scale: 1.02, rotate: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                className="relative z-10 w-52 h-64 rounded-2xl bg-surface border border-primary/40 backdrop-blur-xl shadow-xl shadow-primary/10 flex flex-col justify-between p-4 overflow-hidden group cursor-pointer"
              >
                {/* Subtle sheen highlight across top */}
                <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                <div className="absolute -top-12 -right-12 w-28 h-28 bg-primary/10 rounded-full blur-2xl pointer-events-none" />

                {/* Card Top Row: FSRS Status Badge + Retention */}
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-secondary/15 border border-secondary/30 text-secondary font-mono text-[10px] font-bold">
                    <span className="h-1.5 w-1.5 rounded-full bg-secondary animate-pulse" />
                    FSRS v5
                  </span>
                  <span className="font-mono text-[10px] font-bold text-primary bg-primary/10 border border-primary/20 rounded-md px-1.5 py-0.5">
                    94% RET
                  </span>
                </div>

                {/* Card Center: Ruvren Holographic Logo */}
                <div className="flex flex-col items-center justify-center my-auto py-1">
                  <div className="relative w-16 h-16 flex items-center justify-center drop-shadow-[0_4px_12px_rgba(37,99,235,0.12)] group-hover:scale-105 transition-transform duration-300">
                    <div className="absolute inset-0 bg-primary/10 rounded-2xl blur-md -z-10 group-hover:bg-primary/15 transition-colors" />
                    <RuvrenLogo className="w-14 h-14 object-contain" id="hero-stitch-logo" />
                  </div>
                  <span className="mt-2 text-xs font-extrabold tracking-widest text-fg uppercase font-mono">
                    RUV<span className="text-primary">REN</span>
                  </span>
                  <span className="text-[9px] font-medium tracking-wider text-muted-fg uppercase">{isAr ? "محرك الذاكرة" : "Memory Engine"}</span>
                </div>

                {/* Card Bottom Row: Interval & Memory Bar */}
                <div className="space-y-1.5 pt-1.5 border-t border-border">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-muted-fg">{isAr ? "فترة التكرار" : "Memory Interval"}</span>
                    <span className="text-secondary font-bold">{isAr ? "+4.5 يوم" : "+4.5 Days"}</span>
                  </div>
                  <div className="flex gap-1 h-1.5 w-full">
                    <div className="flex-1 rounded-full bg-secondary" />
                    <div className="flex-1 rounded-full bg-secondary" />
                    <div className="flex-1 rounded-full bg-secondary" />
                    <div className="flex-1 rounded-full bg-primary" />
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* BEGIN: QuickStatsRow (4 Bento Cards) */}
      <motion.section
        variants={container}
        initial="hidden"
        animate="show"
        aria-label="Key Statistics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* Metric 1: Completion Rate */}
        <motion.div variants={item}>
          <div className="relative overflow-hidden rounded-2xl bg-card border border-border p-5 shadow-[var(--shadow-card)] hover:border-primary/50 transition-all">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
                <BarChart2 size={20} />
              </div>
              <Link
                href="/stats"
                aria-label={isAr ? "تفاصيل نسبة الإنجاز" : "Completion Details"}
                className="w-7 h-7 rounded-full bg-muted hover:bg-surface-hover border border-border flex items-center justify-center text-muted-fg hover:text-fg transition-colors"
              >
                <ArrowRight size={13} className="-rotate-45" />
              </Link>
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="text-3xl font-extrabold text-fg tracking-tight font-mono">{completionRate}%</div>
                <div className="text-xs font-semibold text-muted-fg mt-1">{isAr ? "نسبة الإنجاز" : "Completion Rate"}</div>
              </div>
              <div className="w-24 h-10 opacity-80">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 100 40">
                  <path d="M0,35 Q20,10 40,30 T80,15 T100,5" fill="none" stroke="currentColor" className="text-primary" strokeLinecap="round" strokeWidth="2.5" />
                </svg>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Metric 2: Day Streak */}
        <motion.div variants={item}>
          <div className="relative overflow-hidden rounded-2xl bg-card border border-border p-5 shadow-[var(--shadow-card)] hover:border-secondary/50 transition-all">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-secondary/15 border border-secondary/30 flex items-center justify-center text-secondary">
                <Flame size={20} />
              </div>
              <Link
                href="/stats"
                aria-label={isAr ? "تفاصيل أيام التتابع" : "Streak Details"}
                className="w-7 h-7 rounded-full bg-muted hover:bg-surface-hover border border-border flex items-center justify-center text-muted-fg hover:text-fg transition-colors"
              >
                <ArrowRight size={13} className="-rotate-45" />
              </Link>
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="text-3xl font-extrabold text-fg tracking-tight font-mono">
                  {todayData.streakDays}
                </div>
                <div className="text-xs font-semibold text-muted-fg mt-1">
                  {todayData.streakDays > 0 ? (isAr ? "أيام التتابع" : "Day Streak") : (isAr ? "تتابع (ابدأ اليوم)" : "Streak (Start Today)")}
                </div>
              </div>
              <div className="w-24 h-10 opacity-80">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 100 40">
                  <path d="M0,32 Q25,38 50,20 T100,10" fill="none" stroke="currentColor" className="text-secondary" strokeLinecap="round" strokeWidth="2.5" />
                </svg>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Metric 3: Cards to Review */}
        <motion.div variants={item}>
          <div className="relative overflow-hidden rounded-2xl bg-card border border-border p-5 shadow-[var(--shadow-card)] hover:border-info/50 transition-all">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-info/15 border border-info/30 flex items-center justify-center text-info">
                <BookOpen size={20} />
              </div>
              <Link
                href="/review"
                aria-label={isAr ? "مراجعة البطاقات" : "Review Cards"}
                className="w-7 h-7 rounded-full bg-muted hover:bg-surface-hover border border-border flex items-center justify-center text-muted-fg hover:text-fg transition-colors"
              >
                <ArrowRight size={13} className="-rotate-45" />
              </Link>
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="text-3xl font-extrabold text-fg tracking-tight font-mono">{stats.dueCards}</div>
                <div className="text-xs font-semibold text-muted-fg mt-1">{isAr ? "بطاقات للمراجعة" : "Cards to Review"}</div>
              </div>
              <div className="w-24 h-10 opacity-80">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 100 40">
                  <path d="M0,35 C30,35 40,10 70,25 S90,5 100,20" fill="none" stroke="currentColor" className="text-info" strokeLinecap="round" strokeWidth="2.5" />
                </svg>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Metric 4: Study Time */}
        <motion.div variants={item}>
          <div className="relative overflow-hidden rounded-2xl bg-card border border-border p-5 shadow-[var(--shadow-card)] hover:border-amber-500/50 transition-all">
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Clock size={20} />
              </div>
              <Link
                href="/sessions"
                aria-label={isAr ? "سجل وقت المذاكرة" : "Time Logs"}
                className="w-7 h-7 rounded-full bg-muted hover:bg-surface-hover border border-border flex items-center justify-center text-muted-fg hover:text-fg transition-colors"
              >
                <ArrowRight size={13} className="-rotate-45" />
              </Link>
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <div>
                <div className="text-3xl font-extrabold text-fg tracking-tight font-mono">{studyTimeStr}</div>
                <div className="text-xs font-semibold text-muted-fg mt-1">{isAr ? "وقت المذاكرة" : "Study Time"}</div>
              </div>
              <div className="w-24 h-10 opacity-80">
                <svg className="w-full h-full overflow-visible" viewBox="0 0 100 40">
                  <path d="M0,28 Q20,38 45,22 T80,12 T100,25" fill="none" stroke="currentColor" className="text-amber-500" strokeLinecap="round" strokeWidth="2.5" />
                </svg>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.section>

      {/* BEGIN: MiddleSection (Quick Start & Smart Study Tools) */}
      <motion.section
        variants={container}
        initial="hidden"
        animate="show"
        className="grid grid-cols-1 lg:grid-cols-12 gap-6"
      >
        {/* Left Column (5 Cols): Note-to-Flashcards / Quick Start Dropzone */}
        <motion.div
          variants={item}
          className="lg:col-span-5 bg-[#111827] rounded-3xl border border-[#1e293b] p-6 flex flex-col justify-between relative overflow-hidden shadow-[var(--shadow-card)]"
        >
          <div className="absolute -right-16 -top-16 w-60 h-60 bg-[#6366f1]/10 rounded-full blur-3xl pointer-events-none" />
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
              <span>{isAr ? "البدء السريع ومحوّل الملاحظات" : "Quick Start & Note Converter"}</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {isAr ? "اختر ملاحظة لتوليد بطاقات استذكار بالذكاء الاصطناعي أو ابدأ مادة جديدة" : "Pick a note to draft flashcards with AI or start a new subject"}
            </p>
          </div>

          <div className="my-5 space-y-4">
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                {isAr ? "اختر ملاحظة دراسية" : "Select Study Note"}
              </label>
              <div className="relative">
                <select
                  value={selectedNoteId}
                  onChange={(e) => setSelectedNoteId(e.target.value)}
                  disabled={notesList.length === 0}
                  className="h-11 w-full appearance-none rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3.5 pe-10 text-sm font-medium text-white outline-none transition-colors focus:border-[#6366f1] focus:ring-2 focus:ring-[#6366f1]/25 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {notesList.length === 0 ? (
                    <option value="">{isAr ? "لا توجد ملاحظات بعد — اضغط لإنشاء أول ملاحظة" : "No notes yet — Tap to create your first note"}</option>
                  ) : (
                    notesList.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title || (isAr ? "ملاحظة بدون عنوان" : "Untitled note")}
                      </option>
                    ))
                  )}
                </select>
                <ChevronDown className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {notesList.length === 0 ? (
                <Link
                  href="/notes"
                  className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#6366f1] hover:bg-[#4f46e5] px-4 text-xs font-bold text-white shadow-[var(--shadow-card)] shadow-[#6366f1]/30 transition-all"
                >
                  <Plus size={16} /> {isAr ? "إنشاء أول ملاحظة" : "Create First Note"}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setConverterOpen(true)}
                  disabled={!selectedNoteId}
                  className="w-full inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#6366f1] hover:bg-[#4f46e5] px-4 text-xs font-bold text-white shadow-[var(--shadow-card)] shadow-[#6366f1]/30 transition-all disabled:opacity-50"
                >
                  <Sparkles size={16} /> {isAr ? "توليد البطاقات" : "Generate Flashcards"}
                </button>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-[#1e293b] flex items-center justify-between">
            <Link
              href="/subjects"
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1e293b] hover:bg-[#27354f] text-[#818cf8] text-xs font-semibold transition-all"
            >
              <FolderPlus size={14} />
              <span>{isAr ? "مادة جديدة" : "New Subject"}</span>
            </Link>
            <Link
              href="/notes"
              className="text-xs text-slate-400 hover:text-white transition-colors flex items-center gap-1 font-medium"
            >
              <span>{isAr ? `كل الملاحظات (${notesList.length})` : `All Notes (${notesList.length})`}</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          {converterOpen && selectedNoteId && (
            <AiImportModal
              kind="note"
              sourceId={selectedNoteId}
              sourceName={notesList.find((n) => n.id === selectedNoteId)?.title ?? "Note"}
              availableBundles={bundlesList}
              onClose={() => setConverterOpen(false)}
            />
          )}
        </motion.div>

        {/* Right Column (7 Cols): Smart Study Tools Bento */}
        <motion.div
          variants={item}
          className="lg:col-span-7 bg-[#111827] rounded-3xl border border-[#1e293b] p-6 flex flex-col justify-between shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
              <span>{isAr ? "أدوات المذاكرة الذكية" : "Smart Study Tools"}</span>
              <Sparkles size={16} className="text-[#818cf8]" />
            </h2>
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              {isAr ? "حزمة الاسترجاع الفعّال" : "Active Recall Suite"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Tool 1 */}
            <div
              onClick={() => {
                if (notesList.length > 0) {
                  setSelectedNoteId(notesList[0].id);
                  setConverterOpen(true);
                } else {
                  router.push("/notes");
                }
              }}
              className="p-4 rounded-2xl bg-[#0b0f17]/80 hover:bg-[#131b2e] border border-[#1e293b] hover:border-[#6366f1]/50 transition-all flex items-center justify-between group cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#6366f1]/15 border border-[#6366f1]/30 flex items-center justify-center text-[#818cf8] group-hover:scale-105 transition-transform">
                  <Wand2 size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white leading-tight">
                    {isAr ? "مولّد البطاقات" : "Flashcard Generator"}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isAr ? "من ملاحظاتك مباشرة" : "From your raw notes"}
                  </p>
                </div>
              </div>
              <div className="w-6 h-6 rounded-full bg-[#111827] border border-[#1e293b] flex items-center justify-center text-slate-400 group-hover:text-[#818cf8] group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-all">
                <ArrowRight size={13} className="rtl:rotate-180" />
              </div>
            </div>

            {/* Tool 2 */}
            <Link
              href="/review"
              className="p-4 rounded-2xl bg-[#0b0f17]/80 hover:bg-[#131b2e] border border-[#1e293b] hover:border-[#38bdf8]/50 transition-all flex items-center justify-between group cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#38bdf8]/15 border border-[#38bdf8]/30 flex items-center justify-center text-[#38bdf8] group-hover:scale-105 transition-transform">
                  <Layers size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white leading-tight">
                    {isAr ? "بطاقات ذكية" : "Smart Flashcards"}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isAr ? "تكرار متباعد ذكي" : "Spaced repetition mode"}
                  </p>
                </div>
              </div>
              <div className="w-6 h-6 rounded-full bg-[#111827] border border-[#1e293b] flex items-center justify-center text-slate-400 group-hover:text-[#38bdf8] group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-all">
                <ArrowRight size={13} className="rtl:rotate-180" />
              </div>
            </Link>

            {/* Tool 3 */}
            <Link
              href="/exam"
              className="p-4 rounded-2xl bg-[#0b0f17]/80 hover:bg-[#131b2e] border border-[#1e293b] hover:border-[#10b981]/50 transition-all flex items-center justify-between group cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#10b981]/15 border border-[#10b981]/30 flex items-center justify-center text-[#10b981] group-hover:scale-105 transition-transform">
                  <ClipboardCheck size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white leading-tight">
                    {isAr ? "اختبارات وتدريبات" : "Quizzes & Tests"}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isAr ? "اختبر فهمك واستيعابك" : "Test comprehension"}
                  </p>
                </div>
              </div>
              <div className="w-6 h-6 rounded-full bg-[#111827] border border-[#1e293b] flex items-center justify-center text-slate-400 group-hover:text-[#10b981] group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-all">
                <ArrowRight size={13} className="rtl:rotate-180" />
              </div>
            </Link>

            {/* Tool 4 */}
            <Link
              href="/notes"
              className="p-4 rounded-2xl bg-[#0b0f17]/80 hover:bg-[#131b2e] border border-[#1e293b] hover:border-amber-500/50 transition-all flex items-center justify-between group cursor-pointer shadow-sm"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 group-hover:scale-105 transition-transform">
                  <BookMarked size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white leading-tight">
                    {isAr ? "ملخصات ذكية" : "AI Summaries"}
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {isAr ? "النقاط الجوهرية في ثوانٍ" : "Key points in seconds"}
                  </p>
                </div>
              </div>
              <div className="w-6 h-6 rounded-full bg-[#111827] border border-[#1e293b] flex items-center justify-center text-slate-400 group-hover:text-amber-400 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-all">
                <ArrowRight size={13} className="rtl:rotate-180" />
              </div>
            </Link>
          </div>
        </motion.div>
      </motion.section>

      <DashboardBottom ctx={ctx} />

      <motion.div variants={container} initial="hidden" animate="show">
        {isFresh ? (
          <motion.div variants={item} className="mb-6">
            <OnboardingHero loading={starterLoading} onLoadSample={loadStarter} />
          </motion.div>
        ) : (
          <>
            {action && (
              <motion.div variants={item} className="mb-6">
                <Link href={action.href} className="group block">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1e293b] bg-[#111827] px-6 py-4 shadow-[var(--shadow-card)] hover:border-[#6366f1]/60 hover:bg-[#131b2e] transition-all">
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#6366f1]/15 text-[#818cf8]">
                        {action.kind === "due_reviews" ? <Zap size={17} /> : action.kind === "exam_prep" ? <FileQuestion size={17} /> : action.kind === "weak_practice" ? <GraduationCap size={17} /> : action.kind === "task" ? <Target size={17} /> : <CalendarRange size={17} />}
                      </span>
                      <div>
                        <p className="text-sm font-bold tracking-tight text-white">{action.title}</p>
                        <p className="text-xs text-muted-fg">{action.detail}{action.minutes > 0 ? ` · ~${action.minutes}m` : ""}</p>
                      </div>
                    </div>
                    <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#818cf8] transition-transform group-hover:translate-x-0.5">
                      {t("dash.next_action")} <ArrowRight size={14} />
                    </span>
                  </div>
                </Link>
              </motion.div>
            )}

            {stats.dueCards > 0 && (
              <motion.div variants={item} className="mb-6">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/30 bg-primary/10 px-6 py-4 shadow-sm">
                  <div className="flex items-center gap-3">
                    <Zap size={20} className="text-primary" aria-hidden />
                    <p className="text-sm font-bold tracking-tight text-fg">
                      {stats.dueCards} {t("dash.dueReady")}
                    </p>
                  </div>
                  <StudyAllDueButton />
                </div>
              </motion.div>
            )}
          </>
        )}

        {!isFresh && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 cq">
          {/* Left Column (Focus & Immediate Activity) */}
          <div className="space-y-6">
            <motion.div variants={item}>
              <WeeklyExamBanner />
            </motion.div>
            <motion.div variants={item}>
              <FocusZone />
            </motion.div>
            <motion.div variants={item}>
              {/* Replaces ContinueStudying: what is actually due today,
                  grouped by subject. */}
              <DueDecksList cards={dueCards} />
            </motion.div>
            {activeExams.length > 0 && (
              <motion.div variants={item}>
                <Card className="!p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#6366f1]/15 text-[#818cf8]">
                        <FileQuestion size={15} />
                      </span>
                      <p className="text-xs font-bold uppercase tracking-widest text-fg">{t("dash.activeExams")}</p>
                    </div>
                    <Link href="/exam" className="text-[11px] font-bold text-[#818cf8] hover:underline">
                      {t("dash.viewAll")}
                    </Link>
                  </div>
                  <div className="space-y-2">
                    {activeExams.map((ex) => (
                      <div key={ex.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3 shadow-inner">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{ex.title}</p>
                          <p className="text-[11px] text-muted-fg">
                            {t("dash.questionsCount", { count: ex.questionCount })} · {ex.timeLimitSec ? t("dash.minutesDuration", { count: Math.round(ex.timeLimitSec / 60) }) : t("dash.untimed")}
                          </p>
                        </div>
                        <Link href="/exam">
                          <Button size="sm" variant="secondary" className="h-7 text-xs px-2.5">
                            {t("dash.resume")}
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                </Card>
              </motion.div>
            )}
            <motion.div variants={item}>
              <p className="mb-4 text-xs font-bold uppercase tracking-widest text-muted-fg">
                {t("dash.recentSessions")}
              </p>
              {stats.recentSessions.length === 0 ? (
                <Card className="py-12 text-center">
                  <Sparkles size={28} aria-hidden className="mx-auto mb-3 text-primary" />
                  <p className="text-sm text-muted-fg">
                    {t("dash.noSessions")}
                  </p>
                </Card>
              ) : (
                <div className="divide-y divide-[#1e293b] overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] shadow-[var(--shadow-card)]">
                  {stats.recentSessions.map((session) => (
                    <div
                      key={session.id}
                      className="group flex items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-[#131b2e]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <ElementDot
                          color={session.subject?.color}
                          fallback="#908fa0"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold tracking-tight">
                            {session.title}
                          </p>
                          <p className="text-[11px] uppercase tracking-widest text-muted-fg">
                            {session.subject?.name ?? t("ui.general")}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest ${
                            session.completed
                              ? "bg-secondary/10 text-secondary"
                              : "bg-flow/10 text-flow"
                          }`}
                        >
                          {session.completed ? t("ui.done") : t("ui.active")}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-muted-fg">
                          {formatDuration(session.durationMin)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
            {stats.subjectBreakdown.length > 0 && (
              <motion.div variants={item}>
                <div className="flex items-center justify-between mb-4">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("ui.subjects")}</p>
                  <Link href="/subjects" className="text-[11px] font-bold text-[#818cf8] hover:underline">
                    {t("dash.viewAll")}
                  </Link>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {stats.subjectBreakdown.slice(0, 4).map((s) => (
                    <Link key={s.id} href="/subjects" aria-label={`Open ${s.name}`}>
                      <Card hover className="relative overflow-hidden !p-5">
                        <ElementDot
                          color={s.color}
                          className="absolute inset-y-0 start-0 w-1 rounded-full"
                        />
                        <p className="truncate ps-2 font-semibold tracking-tight">{s.name}</p>
                        <p className="mt-2 ps-2 font-mono text-xs tabular-nums text-muted-fg">
                          {t("dash.cardsCount", { count: s.cardCount })} ·{" "}
                          {s.dueCount > 0 ? (
                            <span className="font-bold text-primary">{t("dash.cardsDueStat", { count: s.dueCount })}</span>
                          ) : (
                            t("dash.clear")
                          )}
                        </p>
                      </Card>
                    </Link>
                  ))}
                </div>
              </motion.div>
            )}
          </div>

          {/* Right Column (Progress, Analytics & Overview) */}
          <div className="space-y-6">
            <motion.div variants={item}>
              <DailyProgress
                data={{
                  cardsReviewed: todayData.cardsReviewedToday,
                  // The student's own targets (Settings-driven), not hardcoded —
                  // one source of truth for "what does today look like".
                  cardsGoal: goalCardsPerDay,
                  minutesToday: todayData.minutesToday,
                  minutesGoal: goalMinutesPerDay,
                  streakDays: todayData.streakDays,
                }}
              />
            </motion.div>
            <motion.div variants={item} className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                {
                  label: t("dash.tabs.subjects"),
                  value: stats.totalSubjects,
                  icon: BookOpen,
                  // Empty state = next action (audit 3.1): each stat card
                  // becomes a step in the setup checklist, not a dead zero.
                  emptyCta: t("dash.addSubject"),
                  emptyHref: "/subjects",
                },
                {
                  label: t("dash.tabs.topics"),
                  value: stats.totalTopics,
                  icon: Layers,
                  emptyCta: t("ui.create_a_topic"),
                  emptyHref: "/subjects",
                },
                {
                  label: t("dash.tabs.cards"),
                  value: stats.totalFlashcards,
                  icon: Brain,
                  emptyCta: t("ui.make_flashcards"),
                  emptyHref: "/subjects",
                },
                {
                  label: t("dash.studyTime"),
                  value: stats.totalMinutes > 0 ? formatDuration(stats.totalMinutes) : "0m",
                  icon: Clock,
                  // Value is a string once non-zero; show CTA only when truly empty.
                  emptyCta: t("dash.startStudying"),
                  emptyHref: "/sessions",
                },
              ].map((s) => {
                const isEmpty =
                  typeof s.value === "number" ? s.value === 0 : s.value === "0m";
                return isEmpty ? (
                  <Link key={s.label} href={s.emptyHref}>
                    <Card hover className="flex h-full flex-col gap-3 p-5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-container/15 text-primary">
                        <s.icon size={17} aria-hidden />
                      </span>
                      <span className="font-mono text-xl font-bold tabular-nums leading-none lg:text-2xl">
                        0
                      </span>
                      <span className="text-xs font-bold tracking-tight text-primary">
                        {s.emptyCta}
                      </span>
                    </Card>
                  </Link>
                ) : (
                  <Card key={s.label} hover className="flex h-full flex-col gap-3 p-5 !p-5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-container/15 text-primary">
                      <s.icon size={17} aria-hidden />
                    </span>
                    <span className="font-mono text-xl font-bold tabular-nums leading-none lg:text-2xl">
                      {typeof s.value === "number" ? <CountUp value={s.value} /> : s.value}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                      {s.label}
                    </span>
                  </Card>
                );
              })}
            </motion.div>
            <motion.div variants={item}>
              {/* Memory health: the decay projection and overall recall,
                  then the cards closest to oblivion. */}
              <MemoryRetentionCard cards={allCards} nowMs={nowMs} />
            </motion.div>
            <motion.div variants={item}>
              {/* Time-to-forget risk inspection: the cards closest to oblivion,
                  reviewable on the spot without leaving the dashboard. */}
              <AtRiskCardsList />
            </motion.div>
            {topWeakness.length > 0 && (
              <motion.div variants={item}>
                <Card className="!p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#6366f1]/15 text-[#818cf8]">
                        <AlertTriangle size={15} />
                      </span>
                      <p className="text-xs font-bold uppercase tracking-widest text-fg">{t("dash.weakAreas")}</p>
                    </div>
                    <Link href="/plan" className="text-[11px] font-bold text-[#818cf8] hover:underline">
                      {t("dash.planDrills")}
                    </Link>
                  </div>
                  <div className="space-y-2">
                    {topWeakness.map((w) => (
                      <div key={w.topicId ?? w.label} className="flex items-center justify-between gap-3 rounded-xl border border-[#1e293b] bg-[#0b0f17] p-3 shadow-inner">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{w.label}</p>
                          <p className="text-[11px] text-muted-fg truncate">{w.evidence}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="rounded-full bg-[#6366f1]/15 px-2 py-0.5 text-[10px] font-bold text-[#818cf8]">
                            {t("dash.risk", { score: w.score })}
                          </span>
                          <Link href={`/exam?practice=true&topicId=${w.topicId ?? ""}`}>
                            <Button size="sm" variant="secondary" className="h-7 text-xs px-2.5">
                              {t("dash.drill")}
                            </Button>
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </motion.div>
            )}
            <motion.div variants={item}>
              <Link href="/goals" aria-label={t("dash.openGoals")}>
                <Card hover className="flex flex-wrap items-center justify-between gap-4 !p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-container/15 text-primary">
                      <Target size={17} aria-hidden />
                    </span>
                    <div>
                      <p className="font-semibold tracking-tight">{t("dash.goals")}</p>
                      <p className="text-[11px] uppercase tracking-widest text-muted-fg">
                        {t("dash.longTermVision")}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-muted-fg">
                    {goalCounts
                      ? goalCounts.total === 0
                        ? t("dash.startPlanning")
                        : t("dash.goalsActiveTotal", { active: goalCounts.active, total: goalCounts.total })
                      : "…"}
                  </span>
                </Card>
              </Link>
            </motion.div>
          </div>
        </div>
        )}
      </motion.div>
    </div>
  );
}
