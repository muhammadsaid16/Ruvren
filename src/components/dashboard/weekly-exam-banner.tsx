"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Target, Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { getDexieSetting, setDexieSetting } from "@/lib/dexie-storage";
import {
  loadExamCandidates,
  readLastWeeklyExamAt,
  startWeeklyExam,
  weeklyExamStatus,
  writeLastWeeklyExamAt,
} from "@/lib/weekly-exam";
import { showToast } from "@/components/toast";

/**
 * The Weekly Review Exam banner.
 *
 * The trigger is 7 days since the last exam (never-taken counts as due, so
 * the feature is discoverable). The paper is sampled by Algorithm #1 and
 * persisted as an ExamRec BEFORE navigating, so a refresh mid-exam loses
 * nothing and the chosen cards are never carried in a query string.
 */
export default function WeeklyExamBanner() {
  const t = useT();
  const router = useRouter();
  const [due, setDue] = useState<boolean | null>(null);
  const [poolSize, setPoolSize] = useState(0);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let stale = false;
    (async () => {
      const [last, cands] = await Promise.all([readLastWeeklyExamAt(getDexieSetting), loadExamCandidates()]);
      if (stale) return;
      setDue(weeklyExamStatus(last).due && cands.length > 0);
      setPoolSize(cands.length);
    })().catch(() => {
      if (!stale) setDue(false);
    });
    return () => {
      stale = true;
    };
  }, []);

  if (due === null || !due) return null;

  const take = async () => {
    setStarting(true);
    try {
      const paper = await startWeeklyExam();
      if (!paper) {
        showToast(t("home.weeklyExamUnavailable"), "danger");
        return;
      }
      // Stamped at start, not completion: an abandoned exam still consumed the
      // week's slot, otherwise a student who keeps closing the tab would be
      // nagged forever.
      writeLastWeeklyExamAt(setDexieSetting);
      setDue(false);
      router.push(`/exam?examId=${encodeURIComponent(paper.examId)}`);
    } catch {
      showToast(t("home.weeklyExamUnavailable"), "danger");
    } finally {
      setStarting(false);
    }
  };

  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-400 mb-1">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {t("nav.exam")}
          </span>
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <Target size={18} className="shrink-0 text-emerald-400" />
            {t("home.weeklyExamTitle")}
          </h2>
          <p className="mt-1 text-xs text-muted-fg">
            {t("home.weeklyExamBody", { count: Math.min(18, poolSize) })}
          </p>
        </div>
        <button
          type="button"
          onClick={take}
          disabled={starting}
          className="flex shrink-0 items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-900 transition-all hover:bg-emerald-400 active:scale-95 disabled:opacity-60 shadow-md shadow-emerald-500/20"
        >
          {starting ? <Loader2 size={15} className="animate-spin" /> : <Target size={15} />}
          {t("home.weeklyExamCta")}
        </button>
      </div>
    </section>
  );
}