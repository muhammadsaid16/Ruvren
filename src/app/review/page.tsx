"use client";
import { useMemo, useState } from "react";
import { formatDayMonthYear, formatMonthYear, formatMonthDay } from "@/lib/format";
import Link from "next/link";
import { LoadingRegion, ReviewSkeleton } from "@/components/loading-skeletons";
import { useT } from "@/lib/i18n";
import { HubTabs } from "@/components/hub-tabs";
import { useAppStore } from "@/lib/store";
import { useLiveData } from "@/lib/use-live-data";
import { getStudySessions, getSubjects } from "@/app/actions";
import { usePomodoro } from "@/lib/pomodoro";
import {
  getStudyTimeStats,
  formatHMS,
  formatHuman,
  rangeBounds,
  type RangeKey,
  type StudySessionLike,
} from "@/lib/review-stats";
import { ChevronLeft, ChevronRight, Clock, Play, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { adaptColor } from "@/lib/adapt-color";

type SessionRow = Awaited<ReturnType<typeof getStudySessions>>[number];
type SubjectRow = Awaited<ReturnType<typeof getSubjects>>[number];

function Donut({
  totalSeconds,
  breakdown,
  label,
}: {
  totalSeconds: number;
  breakdown: { percentage: number; color: string; name: string }[];
  label: string;
}) {
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const theme = useAppStore((s) => s.theme);
  const R = 72,
    C = 88,
    STROKE = 18;
  const circ = 2 * Math.PI * R;
  // segment geometry — running offset via reduce (no mutable reassign, eslint-clean)
  const segments = breakdown.slice(0, 12).map((b, i, arr) => {
    const prior = arr.slice(0, i).reduce((acc, x) => acc + (x.percentage / 100) * circ, 0);
    const len = (b.percentage / 100) * circ;
    return { ...b, dash: `${Math.max(0, len - 1)} ${circ}`, offset: prior };
  });
  return (
    <div className="relative mx-auto flex h-[220px] w-[220px] items-center justify-center sm:h-[260px] sm:w-[260px]">
      <svg viewBox={`0 0 ${C * 2} ${C * 2}`} className="absolute inset-0 h-full w-full -rotate-90" role="img" aria-hidden>
        <circle cx={C} cy={C} r={R} fill="none" stroke="currentColor" className="text-border/60" strokeWidth={STROKE} />
        {segments.map((s, i) => (
          <circle
            key={i}
            cx={C}
            cy={C}
            r={R}
            fill="none"
            stroke={adaptColor(s.color, theme)}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={s.dash}
            strokeDashoffset={-s.offset}
            style={{ transition: reducedMotion ? undefined : "stroke-dasharray 600ms ease, stroke-dashoffset 600ms ease" }}
          />
        ))}
      </svg>
      <div className="relative z-10 text-center">
        <div className="font-mono text-2xl font-bold tracking-tight text-fg sm:text-3xl">{formatHMS(totalSeconds).slice(0, 5)}</div>
        <div className="text-[10px] font-bold uppercase tracking-widest text-muted-fg">{label}</div>
      </div>
    </div>
  );
}

export default function ReviewPage() {
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const theme = useAppStore((s) => s.theme);
  const pomo = usePomodoro();
  const [range, setRange] = useState<RangeKey>("week");
  const [anchor, setAnchor] = useState(() => new Date());

  const live = useLiveData(() => Promise.all([getStudySessions(1000), getSubjects()]), []);
  const sessions: SessionRow[] | undefined = live?.[0];
  const subjects: SubjectRow[] = useMemo(() => live?.[1] ?? [], [live]);

  const stats = useMemo(() => {
    if (!sessions) return null;
    return getStudyTimeStats(sessions as StudySessionLike[], range, anchor, subjects);
  }, [sessions, subjects, range, anchor]);

  const bounds = rangeBounds(range, anchor);

  const canNext = useMemo(() => {
    if (range === "all") return false;
    if (!bounds) return false;
    const next = new Date(anchor);
    if (range === "day") next.setDate(next.getDate() + 1);
    else if (range === "week") next.setDate(next.getDate() + 7);
    else next.setMonth(next.getMonth() + 1);
    const nb = rangeBounds(range, next);
    if (!nb) return false;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return nb.start.getTime() <= todayStart.getTime();
  }, [anchor, range, bounds]);

  function shift(dir: -1 | 1) {
    const n = new Date(anchor);
    if (range === "day") n.setDate(n.getDate() + dir);
    else if (range === "week") n.setDate(n.getDate() + dir * 7);
    else if (range === "month") n.setMonth(n.getMonth() + dir);
    setAnchor(n);
  }

  function periodLabel() {
    if (range === "all") return t("review.allTime");
    if (!bounds) return "";
    const locale = lang === "ar" ? "ar-EG" : "en-US";
    if (range === "day") return formatDayMonthYear(bounds.start, locale);
    if (range === "month") return formatMonthYear(bounds.start, locale);
    const s = formatMonthDay(bounds.start, locale);
    const e = formatMonthDay(bounds.end, locale);
    return `${s} – ${e}`;
  }

  const isEmpty = stats != null && stats.totalSeconds === 0;

  return (
    <div className="page-gutter !max-w-3xl">
      <HubTabs hub="practice" />
      <div className="mb-6 flex items-center justify-between rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-[var(--shadow-card)]">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
            {t("nav.practice")}
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">{t("review.title")}</h1>
          <p className="mt-1 text-sm text-muted-fg">{t("review.subtitle")}</p>
        </div>
        <Link href="/settings" aria-label={t("nav.settings")} className="rounded-full p-2 text-muted-fg hover:bg-[#1e293b] hover:text-white transition-colors">
          <Settings2 size={18} />
        </Link>
      </div>

      <div className="flex gap-1 rounded-full border border-[#1e293b] bg-[#111827] p-1 shadow-[var(--shadow-card)]" role="tablist" aria-label={t("review.subtitle")}>
        {(["day", "week", "month", "all"] as RangeKey[]).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={range === k}
            onClick={() => setRange(k)}
            className={cn(
              "flex-1 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-all",
              range === k ? "bg-[#6366f1] text-white shadow-md shadow-[#6366f1]/25" : "text-muted-fg hover:text-white"
            )}
          >
            {t(`review.range.${k}`)}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <button
          onClick={() => shift(-1)}
          disabled={range === "all"}
          aria-label={t("review.prev")}
          className="rounded-xl border border-[#1e293b] bg-[#111827] p-2 text-muted-fg hover:text-white hover:border-[#6366f1]/50 disabled:opacity-30 transition-colors"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="text-sm font-bold text-white tracking-tight" aria-live="polite">{periodLabel()}</span>
        <button
          onClick={() => shift(1)}
          disabled={!canNext}
          aria-label={t("review.next")}
          className="rounded-xl border border-[#1e293b] bg-[#111827] p-2 text-muted-fg hover:text-white hover:border-[#6366f1]/50 disabled:opacity-30 transition-colors"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {pomo.active && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[#6366f1]/30 bg-[#111827] px-4 py-3 shadow-[var(--shadow-card)]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#10b981]" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#818cf8]">{t("review.currentlyStudying")}</span>
          <span className="text-sm font-semibold text-white">{pomo.title || subjects.find((s) => s.id === pomo.subjectId)?.name || t("review.uncategorized")}</span>
          <span className="ms-auto font-mono text-sm font-bold text-[#10b981]">{formatHMS(pomo.workSeconds)}</span>
        </div>
      )}

      {!stats ? (
        <LoadingRegion className="mt-6"><ReviewSkeleton /></LoadingRegion>
      ) : isEmpty ? (
        <div className="mt-10 rounded-2xl border border-[#1e293b] bg-[#111827] p-8 text-center shadow-[var(--shadow-card)]">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#1e293b] bg-[#6366f1]/10 text-[#6366f1] shadow-inner">
            <Clock size={28} />
          </div>
          <p className="font-bold text-white text-base">{t("review.empty")}</p>
          <p className="mt-1 text-xs text-muted-fg">{t("review.emptyHint")}</p>
          <Link href="/sessions" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#6366f1] hover:bg-[#4f46e5] px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-[#6366f1]/25 active:scale-95 transition-all">
            <Play size={14} className="fill-current" />
            {t("review.startSession")}
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-6 rounded-2xl border border-[#1e293b] bg-[#111827] p-6 md:p-8 shadow-[var(--shadow-card)]">
            <Donut totalSeconds={stats.totalSeconds} breakdown={stats.breakdown} label={t("review.totalTime")} />
            <p className="sr-only">
              {`${t("review.totalTime")}: ${formatHuman(stats.totalSeconds, lang)}. ${stats.breakdown
                .map((b) => `${b.name} ${b.percentage}%`)
                .join(". ")}.`}
            </p>
          </div>

          <div className="mt-6 divide-y divide-[#1e293b] overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] shadow-[var(--shadow-card)]">
            {stats.breakdown.map((b) => {
              const subject = subjects.find((s) => s.id === b.id);
              const tint = adaptColor(b.color, theme);
              const content = (
                <>
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: tint }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">{b.name}</span>
                  <span className="text-xs text-muted-fg">{b.percentage}%</span>
                  <span className="font-mono text-sm font-semibold text-fg">{formatHMS(b.seconds)}</span>
                </>
              );
              return subject ? (
                <Link key={b.id} href="/subjects" className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-hover">
                  {content}
                </Link>
              ) : (
                <div key={b.id} className="flex items-center gap-3 px-4 py-3.5">
                  {content}
                </div>
              );
            })}
          </div>

          {(range === "week" || range === "month") && stats.daily.length > 0 && (
            <div className="mt-6 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-[var(--shadow-card)]">
              <div className="mb-3 text-[11px] font-bold uppercase tracking-wider text-muted-fg">{t("review.dailyActivity")}</div>
              <div className="flex items-end gap-2 sm:gap-3" style={{ height: 96 }}>
                {stats.daily.map((d) => {
                  const max = Math.max(1, ...stats.daily.map((x) => x.seconds));
                  const h = max ? (d.seconds / max) * 100 : 0;
                  return (
                    <div
                      key={d.date}
                      title={`${d.date} ${formatHuman(d.seconds, lang)}`}
                      className="group relative flex h-full flex-1 flex-col items-center justify-end"
                    >
                      <div className="flex h-full w-full max-w-[36px] items-end rounded-md border border-[#1e293b] bg-[#0b0f17] p-0.5 transition-all">
                        <div
                          className="w-full rounded-[4px] bg-gradient-to-t from-[#6366f1]/70 to-[#6366f1] shadow-xs transition-all duration-500 group-hover:brightness-110"
                          style={{
                            height: `${Math.max(d.seconds ? 8 : 0, h)}%`,
                            opacity: d.seconds ? 1 : 0,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between font-mono text-[10px] text-muted-fg/60">
                <span>{stats.daily[0]?.date.slice(5)}</span>
                <span>{stats.daily[stats.daily.length - 1]?.date.slice(5)}</span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
