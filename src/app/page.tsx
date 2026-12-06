"use client";
import { DashboardView } from "./_dashboard-view";

import { useCallback, useEffect, useState, startTransition } from "react";
import { useT } from "@/lib/i18n";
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
import { useRouter } from "next/navigation";
import { Card, CountUp, StudyAllDueButton } from "@/components/dashboard-parts";
import { TopBar } from "@/components/topbar";
import { FocusZone } from "@/components/focus-zone";
import { DailyProgress } from "@/components/daily-progress";
import { ElementDot } from "@/components/element-dot";
import { PageLoader } from "@/components/page-loader";
import { AtRiskCardsList } from "@/components/dashboard/at-risk-cards-list";
import DueDecksList, { type DueCard } from "@/components/dashboard/due-decks-list";
import WeeklyExamBanner from "@/components/dashboard/weekly-exam-banner";
import { MemoryRetentionCard } from "@/components/memory-retention-card";
import { getAllDueFlashcards, getAllFlashcards } from "@/lib/data/flashcards";
import { getAllNotes } from "@/lib/data/stats";
import { AiImportModal } from "@/components/ai-import-modal";
import { getSubjects } from "@/lib/data/subjects";
import { getBundles } from "@/lib/data/bundles";
import { db } from "@/lib/db";
import type { FlashcardRec } from "@/lib/db";
import { getDashboardStats, getTodayProgress, getGoals, getPlannerData } from "./actions";
import { formatDuration } from "@/lib/utils";
import { useLiveData } from "@/lib/use-live-data";
import { useAppStore } from "@/lib/store";
import { nextAction } from "@/lib/planner";
import { isDueCard } from "@/lib/review-queue";
import type { NextAction, WeaknessSignal } from "@/lib/contracts";
import { Button } from "@/components/ui";
import { evaluateStudyOSReminders } from "@/lib/notifications";
import { loadSampleData } from "@/lib/sample-data";
import { OnboardingHero } from "@/components/onboarding-hero";
import { RuvrenLogo } from "@/components/ruvren-logo";

type Stats = Awaited<ReturnType<typeof getDashboardStats>>;
type Today = Awaited<ReturnType<typeof getTodayProgress>>;

export default function DashboardPage() {
  const router = useRouter();
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const goalCardsPerDay = useAppStore((s) => s.goalCardsPerDay);
  const goalMinutesPerDay = useAppStore((s) => s.goalMinutesPerDay);
  const [stats, setStats] = useState<Stats | null>(null);
  const [today, setToday] = useState<Today | null>(null);
  const [goalCounts, setGoalCounts] = useState<{ active: number; total: number } | null>(null);
  // Daily Study Room inputs: the due queue (grouped by subject) and the full
  // card set behind the forgetting curve.
  const [dueCards, setDueCards] = useState<DueCard[]>([]);
  const [allCards, setAllCards] = useState<FlashcardRec[]>([]);
  // Pinned once per mount. Calling Date.now() inline in the JSX would make
  // the server HTML and the first client render disagree.
  const [nowMs] = useState(() => Date.now());
  const [starterLoading, setStarterLoading] = useState(false);
  const [notesList, setNotesList] = useState<Awaited<ReturnType<typeof getAllNotes>>>([]);
  const [bundlesList, setBundlesList] = useState<Awaited<ReturnType<typeof getBundles>>>([]);
  const [selectedNoteId, setSelectedNoteId] = useState("");
  const [converterOpen, setConverterOpen] = useState(false);

  const loadStarter = async () => {
    setStarterLoading(true);
    try {
      await loadSampleData();
      // useLiveData will auto-refresh all stats via Dexie hooks
    } finally {
      setStarterLoading(false);
    }
  };

  useEffect(() => {
    let stale = false;
    Promise.all([getAllNotes(), getBundles()])
      .then(([n, b]) => {
        if (stale) return;
        setNotesList(n);
        setBundlesList(b);
        if (n.length > 0) setSelectedNoteId((cur) => cur || n[0].id);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    let stale = false;
    (async () => {
      const [due, all] = await Promise.all([getAllDueFlashcards(), getAllFlashcards()]);
      if (stale) return;
      const subjects = await getSubjects();
      const bundles = await getBundles();
      const topics = await db.topics.toArray();
      const sName = new Map(subjects.map((s) => [s.id, s.name]));
      const bName = new Map(bundles.map((b) => [b.id, b.name]));
      const tName = new Map(topics.map((t) => [t.id, t.name]));
      setAllCards(all);
      setDueCards(
        due.map((c) => ({
          ...c,
          subjectName: c.subjectId ? sName.get(c.subjectId) ?? null : null,
          bundleName: c.bundleId ? bName.get(c.bundleId) ?? null : null,
          topicName: c.topicId ? tName.get(c.topicId) ?? null : null,
        }))
      );
    })().catch(() => {});
    return () => {
      stale = true;
    };
  }, []);

  // Realtime: one live query fan-outs to the same setState shape.
  const live = useLiveData(
    () => Promise.all([getDashboardStats(), getTodayProgress(), getGoals()]),
    []
  );
  const applyLive = useCallback((data: typeof live) => {
    if (!data) return;
    const [s, t, g] = data;
    startTransition(() => {
      setStats(s);
      setToday(t);
      setGoalCounts({ active: g.filter((x) => x.status === "in_progress").length, total: g.length });
    });
  }, []);
  useEffect(() => {
    applyLive(live);
  }, [live, applyLive]);

  // Study OS: the single Next Action from the shared priority engine
  // (due reviews > imminent exam > weakness practice > tasks).
  const [action, setAction] = useState<NextAction | null>(null);
  const [topWeakness, setTopWeakness] = useState<WeaknessSignal[]>([]);
  const [activeExams, setActiveExams] = useState<Awaited<ReturnType<typeof getPlannerData>>["exams"]>([]);
  const [upcomingTasks, setUpcomingTasks] = useState<{ id: string; title: string; dueDate: Date | string | null; estimateMin: number | null }[]>([]);

  useEffect(() => {
    let stale = false;
    getPlannerData().then((d) => {
      if (stale) return;
      const now = Date.now();
      const dueCards = d.cards.filter((c) => isDueCard(c, now));
      const oldestDue = dueCards.length
        ? Math.max(...dueCards.map((c) => (Date.now() - new Date(c.nextReview).getTime()) / 86_400_000))
        : null;
      const nextExam = d.exams
        .filter((e) => e.status === "in_progress")
        .map((e) => ({ title: e.title, dueDate: e.startedAt as Date | string | null }))
        .sort((a, b) => new Date(a.dueDate ?? 0).getTime() - new Date(b.dueDate ?? 0).getTime())[0] ?? null;
      setAction(
        nextAction({
          dueCount: dueCards.length,
          dueOldestDays: oldestDue,
          weakness: d.weakness,
          openTasks: d.tasks.filter((x) => x.status !== "done").map((x) => ({ id: x.id, title: x.title, dueDate: x.dueDate ?? null })),
          nextExam,
        })
      );
      setTopWeakness(d.weakness.filter((w) => w.score > 0).slice(0, 3));
      setActiveExams(d.exams.filter((e) => e.status === "in_progress").slice(0, 2));
      setUpcomingTasks(d.tasks.filter((x) => x.status !== "done").slice(0, 4).map((x) => ({ id: x.id, title: x.title, dueDate: x.dueDate ?? null, estimateMin: x.estimateMin ?? null })));

      // Local notifications for urgent Study OS reminders (with internal cooldown)
      evaluateStudyOSReminders({
        dueCardsCount: dueCards.length,
        upcomingExams: d.exams
          .filter((e) => e.status === "in_progress")
          .map((e) => ({ title: e.title, date: e.startedAt as Date | undefined })),
        overdueTasksCount: d.tasks.filter((t) => t.status !== "done" && t.dueDate && new Date(t.dueDate).getTime() < Date.now()).length,
      });
    });
    return () => {
      stale = true;
    };
  }, []);

  if (!stats) {
    return <PageLoader variant="dashboard" titleW="w-56" />;
  }

  // First-run takeover: with an empty library the dashboard body is replaced
  // by the onboarding hero (welcome + core loop + the two ways in), so a
  // brand-new user lands on something that explains the product instead of a
  // grid of zeros. The normal dashboard returns as soon as a subject exists.
  const isFresh = stats.totalSubjects === 0;

  const todayData = today ?? { cardsReviewedToday: 0, minutesToday: 0, streakDays: 0 };
  const completionRate = stats.totalFlashcards > 0
    ? Math.max(0, Math.min(100, Math.round(((stats.totalFlashcards - stats.dueCards) / stats.totalFlashcards) * 100)))
    : 0;
  const studyTimeStr = stats.totalMinutes > 0
    ? (stats.totalMinutes >= 60 ? `${(stats.totalMinutes / 60).toFixed(1)}h` : `${stats.totalMinutes}m`)
    : "0h";

  return <DashboardView ctx={{
    action,
    activeExams,
    allCards,
    bundlesList,
    completionRate,
    converterOpen,
    dueCards,
    goalCardsPerDay,
    goalCounts,
    goalMinutesPerDay,
    isAr,
    isFresh,
    loadStarter,
    notesList,
    nowMs,
    router,
    selectedNoteId,
    setConverterOpen,
    setSelectedNoteId,
    starterLoading,
    stats,
    studyTimeStr,
    t,
    todayData,
    topWeakness,
    upcomingTasks,
  }} />;
}
