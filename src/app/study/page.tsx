"use client";

import Link from "next/link";
import { PageLoader } from "@/components/page-loader";
import { useMemo } from "react";
import { ArrowRight, BookOpen, Brain, CalendarDays, CheckSquare, Clock3, Layers3, Sparkles } from "lucide-react";
import { getAllNotes, getPlannerData } from "@/app/actions";
import { useAppStore } from "@/lib/store";
import { useLiveData } from "@/lib/use-live-data";
import { isDueCard } from "@/lib/review-queue";
import { useNowMs } from "@/lib/clock";
import { getDexieSetting } from "@/lib/dexie-storage";
import { NOTE_RECALL_RECORDS_KEY, type NoteRecallRecord } from "@/components/note-recall-practice";

type NoteRecallMap = Record<string, NoteRecallRecord>;

type StudyBlock = {
  id: string;
  title: string;
  detail: string;
  href: string;
  count?: number;
  Icon: typeof BookOpen;
};

export default function StudySessionPage() {
  const isAr = useAppStore((state) => state.lang === "ar");
  const now = useNowMs();
  const live = useLiveData(async () => {
    const [planner, notes, recalls] = await Promise.all([
      getPlannerData(),
      getAllNotes(),
      getDexieSetting<NoteRecallMap>(NOTE_RECALL_RECORDS_KEY, {}),
    ]);
    return { planner, notes, recalls: recalls ?? {} };
  }, []);

  const blocks = useMemo(() => {
    if (!live) return [];
    const dueCount = live.planner.cards.filter((card) => isDueCard(card, now)).length;
    const dueNotes = live.notes
      .filter((note) => (live.recalls[note.id]?.nextReviewAt ?? 0) <= now && Boolean(note.content?.trim()))
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned));
    const weakTopics = live.planner.weakness
      .filter((weakness) => weakness.score > 0)
      .sort((a, b) => b.score - a.score);
    const openTasks = live.planner.tasks.filter((task) => task.status !== "done");
    const items: StudyBlock[] = [];

    if (dueCount > 0) {
      items.push({
        id: "due-reviews",
        title: isAr ? "ابدأ بالبطاقات المستحقة" : "Clear due flashcards",
        detail: isAr ? `${dueCount} بطاقة تنتظر المراجعة` : `${dueCount} cards are ready for review`,
        href: "/flashcards?all=1",
        count: dueCount,
        Icon: BookOpen,
      });
    }

    const unfinishedExam = live.planner.exams.find((exam) => exam.status === "in_progress");
    if (unfinishedExam) {
      items.push({
        id: `resume-exam-${unfinishedExam.id}`,
        title: isAr ? "استكمل الاختبار المفتوح" : "Resume your open exam",
        detail: unfinishedExam.title,
        href: `/exam?examId=${encodeURIComponent(unfinishedExam.id)}`,
        Icon: Layers3,
      });
    }

    if (dueNotes.length > 0) {
      const note = dueNotes[0];
      items.push({
        id: "note-recall",
        title: isAr ? "اختبر تذكّرك للملاحظات" : "Recall from your notes",
        detail: dueNotes.length === 1
          ? note.title
          : isAr ? `${dueNotes.length} ملاحظة جاهزة للاسترجاع` : `${dueNotes.length} notes are ready for recall`,
        href: `/notes/${encodeURIComponent(note.id)}`,
        count: dueNotes.length,
        Icon: Brain,
      });
    }

    if (weakTopics.length > 0) {
      const weakness = weakTopics[0];
      items.push({
        id: "weak-topic",
        title: isAr ? "تدرّب على أضعف موضوع" : "Strengthen your weakest topic",
        detail: `${weakness.label} · ${weakness.evidence}`,
        href: weakness.topicId ? `/subjects?topicId=${encodeURIComponent(weakness.topicId)}` : "/subjects",
        count: weakTopics.length,
        Icon: Sparkles,
      });
    }

    if (openTasks.length > 0) {
      const task = openTasks[0];
      items.push({
        id: "planned-task",
        title: isAr ? "أكمل المهمة التالية" : "Continue your next task",
        detail: task.title,
        href: "/plan",
        count: openTasks.length,
        Icon: CheckSquare,
      });
    }

    if (items.length === 0 && live.planner.cards.length > 0) {
      items.push({
        id: "free-practice",
        title: isAr ? "جلسة تدريب مفتوحة" : "Start an open practice session",
        detail: isAr ? "راجع مكتبتك أو أنشئ اختبارًا قصيرًا." : "Explore your library or build a short practice exam.",
        href: "/exam",
        Icon: Layers3,
      });
    }

    return items;
  }, [live, isAr, now]);

  if (!live) {
    return <PageLoader variant="study" testId="study-data" />;
  }

  const firstBlock = blocks[0];
  const hasLibrary = live.planner.cards.length > 0 || live.notes.length > 0 || live.planner.tasks.length > 0;

  return (
    <div className="page-gutter !max-w-3xl space-y-6">
      <header>
        <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-primary">
          <Clock3 size={13} aria-hidden />{isAr ? "جلسة اليوم" : "TODAY'S STUDY SESSION"}
        </p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl">
          {isAr ? "خطة مذاكرتك في مكان واحد" : "A clear path for your next study session"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-fg">
          {isAr
            ? "رتّبنا الخطوات من المراجعات المستحقة إلى نقاط الضعف والمهام، اعتمادًا على بيانات مكتبتك الحالية."
            : "Your next steps bring together due reviews, recall practice, weak topics, and open tasks from your library."}
        </p>
      </header>

      {firstBlock ? (
        <section className="rounded-2xl border border-primary/30 bg-primary/10 p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-on-color">
              <firstBlock.Icon size={20} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary">{isAr ? "ابدأ هنا" : "START HERE"}</p>
              <h2 className="mt-1 text-lg font-bold text-fg">{firstBlock.title}</h2>
              <p className="mt-1 text-sm text-muted-fg">{firstBlock.detail}</p>
              <Link href={firstBlock.href} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-color transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                {isAr ? "ابدأ الآن" : "Start this step"}<ArrowRight size={15} className="rtl-flip" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-border bg-surface p-6 text-center">
          <CalendarDays size={28} className="mx-auto text-primary" aria-hidden />
          <h2 className="mt-3 text-lg font-bold text-fg">
            {hasLibrary ? (isAr ? "أنت منتهٍ من خطوات اليوم" : "You're caught up for today") : (isAr ? "ابدأ ببناء مكتبتك" : "Start by building your library")}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-fg">
            {hasLibrary
              ? (isAr ? "لا توجد مراجعات أو ملاحظات مستحقة أو مهام مفتوحة الآن." : "No due reviews, recall sessions, or open tasks are waiting right now.")
              : (isAr ? "أضف مادة أو ملاحظات أو بطاقات، وسنرتب لك خطوات مذاكرتك هنا." : "Add a subject, notes, or flashcards and your study steps will show up here.")}
          </p>
          {!hasLibrary && <Link href="/subjects" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-color">{isAr ? "افتح المكتبة" : "Open your library"}</Link>}
        </section>
      )}

      {blocks.length > 1 && (
        <section aria-labelledby="study-steps-title" className="space-y-3">
          <h2 id="study-steps-title" className="text-sm font-bold text-fg">{isAr ? "باقي خطوات الجلسة" : "Then, keep going"}</h2>
          {blocks.slice(1).map((block, index) => (
            <Link key={block.id} href={block.href} className="group flex min-h-[76px] items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-primary/40 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted text-primary"><block.Icon size={17} aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-fg">{index + 2}. {block.title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted-fg">{block.detail}</span>
              </span>
              {block.count && block.count > 1 && <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold tabular-nums text-muted-fg">{block.count}</span>}
              <ArrowRight size={15} className="shrink-0 text-muted-fg transition group-hover:translate-x-0.5 rtl-flip" aria-hidden />
            </Link>
          ))}
        </section>
      )}

      <div className="flex flex-wrap gap-3 border-t border-border pt-4">
        <Link href="/plan" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-fg hover:border-primary/40">
          <CalendarDays size={15} aria-hidden />{isAr ? "افتح المخطط" : "Open planner"}
        </Link>
        <Link href="/sessions" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-semibold text-fg hover:border-primary/40">
          <Clock3 size={15} aria-hidden />{isAr ? "ابدأ مؤقّت تركيز" : "Open focus timer"}
        </Link>
      </div>
    </div>
  );
}
