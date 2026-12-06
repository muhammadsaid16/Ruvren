"use client";

import { useState, useEffect, useMemo, startTransition } from "react";
import {
  Users,
  Eye,
  Calendar,
  Sparkles,
  TrendingUp,
  Flame,
  Globe2,
  Clock,
  Activity,
  Compass,
} from "lucide-react";
import { AnalyticsSummary, VisitPoint } from "@/lib/analytics";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type TimeFrame = "today" | "7d" | "14d" | "30d";
type MetricType = "views" | "visitors";

export function TrafficCurveChart() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";

  const [timeframe, setTimeframe] = useState<TimeFrame>("today");
  const [metric, setMetric] = useState<MetricType>("views");
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    startTransition(() => {
      setLoading(true);
    });
    fetch(`/api/admin/analytics?timeframe=${timeframe}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!alive) return;
        if (json?.ok) {
          setData(json);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [timeframe]);

  const timeline = useMemo<VisitPoint[]>(() => {
    return data?.timeline || [];
  }, [data]);

  // Chart rendering math
  const width = 800;
  const height = 240;
  const paddingX = 40;
  const paddingY = 30;
  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;

  const maxVal = useMemo(() => {
    if (timeline.length === 0) return 100;
    const max = Math.max(
      ...timeline.map((d) => (metric === "views" ? d.views : d.uniqueVisitors)),
      10
    );
    return Math.ceil(max * 1.25);
  }, [timeline, metric]);

  const points = useMemo(() => {
    if (timeline.length === 0) return [];
    const step = chartWidth / (timeline.length - 1 || 1);

    return timeline.map((d, i) => {
      const val = metric === "views" ? d.views : d.uniqueVisitors;
      const x = paddingX + i * step;
      const y = paddingY + chartHeight - (val / maxVal) * chartHeight;
      return { x, y, val, ...d };
    });
  }, [timeline, chartWidth, chartHeight, paddingX, paddingY, maxVal, metric]);

  // Build SVG smooth Bezier path
  const { pathD, fillD } = useMemo(() => {
    if (points.length === 0) return { pathD: "", fillD: "" };
    if (points.length === 1) {
      return {
        pathD: `M ${points[0].x} ${points[0].y}`,
        fillD: `M ${points[0].x} ${points[0].y} L ${points[0].x} ${height - paddingY} Z`,
      };
    }

    let d = `M ${points[0].x} ${points[0].y}`;

    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cpX1 = p0.x + (p1.x - p0.x) / 2;
      const cpY1 = p0.y;
      const cpX2 = p0.x + (p1.x - p0.x) / 2;
      const cpY2 = p1.y;

      d += ` C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${p1.x} ${p1.y}`;
    }

    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    const fill = `${d} L ${lastPoint.x} ${height - paddingY} L ${firstPoint.x} ${height - paddingY} Z`;

    return { pathD: d, fillD: fill };
  }, [points, height, paddingY]);

  const activePoint = hoveredIndex !== null && points[hoveredIndex] ? points[hoveredIndex] : null;

  return (
    <div className="rounded-2xl border border-border bg-surface/30 p-5 md:p-6 shadow-sm space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/20">
            <Globe2 size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-fg">
                {isAr ? "رسم بياني لزيارات ونشاط المستخدمين" : "Visitor Traffic & Activity Curve"}
              </h2>
              <span className="rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold text-cyan-400 flex items-center gap-1">
                <Flame size={11} />
                {timeframe === "today"
                  ? isAr ? "زوار اليوم مباشرة" : "TODAY'S PULSE"
                  : isAr ? "نشاط حي" : "LIVE PULSE"}
              </span>
            </div>
            <p className="text-xs text-muted-fg mt-0.5">
              {timeframe === "today"
                ? isAr
                  ? "تتبع حركة ومشاهدات زوار اليوم بالساعات، مع سجل النشاط المباشر."
                  : "Track today's visitor flow hour-by-hour with live session feed."
                : isAr
                ? "تتبع أعداد المشاهدات اليومية، والزوار الفريدين، والصفحات الأكثر تفاعلاً."
                : "Track daily pageviews, unique visitors, and top visited learning modules."}
            </p>
          </div>
        </div>

        {/* View and Timeframe Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Toggle */}
          <div className="inline-flex rounded-xl border border-border/80 bg-bg/80 p-1 text-xs shadow-inner">
            <button
              type="button"
              onClick={() => setMetric("views")}
              className={cn(
                "rounded-lg px-2.5 py-1 font-semibold transition-all flex items-center gap-1",
                metric === "views"
                  ? "bg-cyan-500 text-slate-950 shadow-xs font-bold"
                  : "text-muted-fg hover:text-fg"
              )}
            >
              <Eye size={12} />
              <span>{isAr ? "المشاهدات" : "Pageviews"}</span>
            </button>
            <button
              type="button"
              onClick={() => setMetric("visitors")}
              className={cn(
                "rounded-lg px-2.5 py-1 font-semibold transition-all flex items-center gap-1",
                metric === "visitors"
                  ? "bg-cyan-500 text-slate-950 shadow-xs font-bold"
                  : "text-muted-fg hover:text-fg"
              )}
            >
              <Users size={12} />
              <span>{isAr ? "الزوار الفريدين" : "Unique Visitors"}</span>
            </button>
          </div>

          {/* Timeframe selector: Today / 7D / 14D / 30D */}
          <div className="inline-flex rounded-xl border border-border/80 bg-bg/80 p-1 text-xs shadow-inner">
            {(["today", "7d", "14d", "30d"] as TimeFrame[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={cn(
                  "rounded-lg px-2.5 py-1 font-bold transition-all",
                  timeframe === tf
                    ? "bg-primary text-on-primary shadow-xs"
                    : "text-muted-fg hover:text-fg"
                )}
              >
                {tf === "today"
                  ? isAr ? "اليوم" : "Today"
                  : tf === "7d"
                  ? isAr ? "7 أيام" : "7D"
                  : tf === "14d"
                  ? isAr ? "14 يوم" : "14D"
                  : isAr ? "30 يوم" : "30D"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border/70 bg-bg/60 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-muted-fg flex items-center gap-1">
            <Eye size={12} className="text-cyan-400" />
            <span>{timeframe === "today" ? (isAr ? "مشاهدات اليوم" : "Today's Pageviews") : (isAr ? "إجمالي المشاهدات" : "Total Pageviews")}</span>
          </span>
          <div className="font-mono text-xl sm:text-2xl font-black text-fg">
            {(data?.totalViews || 0).toLocaleString()}
          </div>
          <span className="text-[10px] text-muted-fg block">
            {timeframe === "today"
              ? isAr ? "على مدار ساعات اليوم" : "Across 24 hours today"
              : isAr ? `خلال آخر ${timeframe === "7d" ? "7 أيام" : timeframe === "14d" ? "14 يوم" : "30 يوم"}` : "In selected period"}
          </span>
        </div>

        <div className="rounded-xl border border-border/70 bg-bg/60 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-muted-fg flex items-center gap-1">
            <Users size={12} className="text-purple-400" />
            <span>{timeframe === "today" ? (isAr ? "زوار اليوم الفريدين" : "Today's Unique Visitors") : (isAr ? "الزوار الفريدين" : "Unique Visitors")}</span>
          </span>
          <div className="font-mono text-xl sm:text-2xl font-black text-fg">
            {(data?.uniqueVisitors || 0).toLocaleString()}
          </div>
          <span className="text-[10px] text-muted-fg block">
            {timeframe === "today" ? (isAr ? "طلاب مختلفين اليوم" : "Distinct students today") : (isAr ? "مستخدمين مختلفين" : "Distinct callers")}
          </span>
        </div>

        <div className="rounded-xl border border-border/70 bg-bg/60 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-muted-fg flex items-center gap-1">
            <TrendingUp size={12} className="text-emerald-400" />
            <span>{timeframe === "today" ? (isAr ? "معدل الذروة / ساعة" : "Peak Hourly Views") : (isAr ? "المتوسط اليومي" : "Daily Average")}</span>
          </span>
          <div className="font-mono text-xl sm:text-2xl font-black text-emerald-400">
            {timeframe === "today"
              ? `${Math.max(...(timeline.map((t) => t.views)), 0).toLocaleString()}`
              : `${(data?.dailyAvgViews || 0).toLocaleString()}`}
            <span className="text-xs font-normal text-muted-fg">
              {timeframe === "today" ? (isAr ? " في الساعة" : " / hr") : (isAr ? " / يوم" : " / day")}
            </span>
          </div>
          <span className="text-[10px] text-muted-fg block">
            {timeframe === "today" ? (isAr ? "أعلى ساعة تفاعلاً اليوم" : "Highest active hour") : (isAr ? "معدل الزيارات اليومية" : "Avg views per day")}
          </span>
        </div>

        <div className="rounded-xl border border-border/70 bg-bg/60 p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-muted-fg flex items-center gap-1">
            <Sparkles size={12} className="text-amber-400" />
            <span>{isAr ? "الميزة الأكثر تفاعلاً" : "Top Study Feature"}</span>
          </span>
          <div className="font-mono text-sm sm:text-base font-bold text-amber-300 truncate">
            {data?.pages?.[0] ? (isAr ? data.pages[0].labelAr : data.pages[0].labelEn) : "/subjects"}
          </div>
          <span className="text-[10px] text-muted-fg block truncate">
            {data?.pages?.[0] ? `${data.pages[0].percentage}% من الحركة (${data.pages[0].views} زيارة)` : (isAr ? "أعلى إقبال" : "Top engagement")}
          </span>
        </div>
      </div>

      {/* SVG Interactive Curve Graphic */}
      <div className="relative rounded-2xl border border-border/80 bg-bg/90 p-3 pt-6 overflow-hidden">
        {loading && (
          <div className="absolute inset-0 bg-bg/60 backdrop-blur-xs flex items-center justify-center z-20 text-xs text-muted-fg">
            {isAr ? "جاري تحميل بيانات الزيارات..." : "Loading traffic analytics..."}
          </div>
        )}

        {/* Hover Tooltip Overlay */}
        {activePoint && (
          <div
            className="pointer-events-none absolute z-20 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs shadow-xl backdrop-blur-md transition-all duration-75"
            style={{
              left: Math.min(Math.max(activePoint.x - 60, 10), width - 140),
              top: Math.max(activePoint.y - 65, 10),
            }}
          >
            <div className="font-semibold text-fg text-[11px] border-b border-border/50 pb-1 mb-1">
              {timeframe === "today" ? `🕒 ${activePoint.label} (${activePoint.dateStr})` : `📅 ${activePoint.label} (${activePoint.dateStr})`}
            </div>
            <div className="space-y-0.5 font-mono text-[11px]">
              <div className="flex items-center justify-between gap-3 text-cyan-400 font-bold">
                <span>{isAr ? "مشاهدات:" : "Views:"}</span>
                <span>{activePoint.views}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-purple-400">
                <span>{isAr ? "زوار فريدين:" : "Unique:"}</span>
                <span>{activePoint.uniqueVisitors}</span>
              </div>
            </div>
          </div>
        )}

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-48 sm:h-60 overflow-visible"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="trafficGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.35" />
                <stop offset="70%" stopColor="#06b6d4" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id="trafficLineGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#06b6d4" />
                <stop offset="50%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#a855f7" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
              const y = paddingY + chartHeight * (1 - ratio);
              const val = Math.round(maxVal * ratio);
              return (
                <g key={idx}>
                  <line
                    x1={paddingX}
                    y1={y}
                    x2={width - paddingX}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity={0.08}
                    strokeDasharray={idx === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={paddingX - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-muted-fg text-[9px] font-mono select-none"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Area Fill */}
            {fillD && <path d={fillD} fill="url(#trafficGradient)" />}

            {/* Smooth Curve Line */}
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke="url(#trafficLineGrad)"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Active Vertical Ruler line */}
            {activePoint && (
              <line
                x1={activePoint.x}
                y1={paddingY}
                x2={activePoint.x}
                y2={height - paddingY}
                stroke="#38bdf8"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                className="opacity-70"
              />
            )}

            {/* Data Points with interactive hover areas */}
            {points.map((p, i) => (
              <g
                key={i}
                className="cursor-pointer group"
                onMouseEnter={() => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                {/* Large transparent touch/hover target */}
                <rect
                  x={p.x - 10}
                  y={0}
                  width={20}
                  height={height}
                  fill="transparent"
                />

                {/* Visible Point Dot */}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hoveredIndex === i ? 6 : 3}
                  className={cn(
                    "transition-all duration-150",
                    hoveredIndex === i
                      ? "fill-cyan-300 stroke-cyan-500 stroke-2"
                      : "fill-cyan-400/80 group-hover:fill-cyan-300"
                  )}
                />
              </g>
            ))}

            {/* X Axis Date / Hour Labels */}
            {points
              .filter((_, i) => {
                if (timeframe === "today") return i % 3 === 0 || i === points.length - 1;
                const mod = timeframe === "30d" ? 5 : timeframe === "14d" ? 2 : 1;
                return i % mod === 0 || i === points.length - 1;
              })
              .map((p, idx) => (
                <text
                  key={idx}
                  x={p.x}
                  y={height - paddingY + 16}
                  textAnchor="middle"
                  className="fill-muted-fg text-[10px] font-mono select-none"
                >
                  {p.label}
                </text>
              ))}
          </svg>
        </div>
      </div>

      {/* Top Visited Pages Breakdown */}
      {data?.pages && data.pages.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-bg/50 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-border/50 pb-2">
            <span className="text-xs font-bold text-fg flex items-center gap-1.5">
              <Calendar size={13} className="text-primary" />
              <span>
                {timeframe === "today"
                  ? (isAr ? "أكثر صفحات وميزات المنصة زيارة اليوم" : "Today's Top Visited Modules & Pages")
                  : (isAr ? "أكثر صفحات وميزات المنصة زيارة" : "Top Visited Modules & Pages")}
              </span>
            </span>
            <span className="text-[10px] text-muted-fg font-mono">
              {isAr ? "ترتيب تنازلي حسب المشاهدات" : "Ranked by traffic"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {data.pages.map((p, idx) => (
              <div
                key={p.path}
                className="flex flex-col gap-1.5 rounded-lg border border-border/50 bg-surface/30 p-2.5 hover:bg-surface/50 transition-colors"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-fg flex items-center gap-1.5 truncate">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary/15 text-[9px] font-bold text-primary shrink-0">
                      {idx + 1}
                    </span>
                    <span className="truncate">{isAr ? p.labelAr : p.labelEn}</span>
                    <code className="text-[10px] text-muted-fg font-mono">({p.path})</code>
                  </span>
                  <span className="font-mono text-xs font-bold text-cyan-400 shrink-0">
                    {p.views.toLocaleString()} {isAr ? "زيارة" : "views"}
                  </span>
                </div>

                {/* Progress bar */}
                <div className="h-1.5 w-full bg-surface-hover rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-primary rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(4, p.percentage))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Today's Live Visitors Activity Stream */}
      {data?.recentLogs && data.recentLogs.length > 0 && (
        <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/10 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500"></span>
              </span>
              <span className="text-xs font-bold text-fg flex items-center gap-1.5">
                <Activity size={14} className="text-cyan-400" />
                <span>{isAr ? "سجل نشاط زوار اليوم المباشر" : "Today's Live Visitors Feed"}</span>
              </span>
            </div>
            <span className="text-[10px] font-mono text-cyan-400/90 bg-cyan-500/10 border border-cyan-500/30 px-2 py-0.5 rounded-full">
              {isAr ? `${data.recentLogs.length} حركة مسجلة` : `${data.recentLogs.length} events logged`}
            </span>
          </div>

          <div className="divide-y divide-border/30 max-h-72 overflow-y-auto pr-1">
            {data.recentLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-center justify-between py-2 px-1 text-xs hover:bg-surface/40 rounded-lg transition-colors gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-surface text-cyan-400 border border-border/70 shrink-0">
                    <Compass size={12} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-fg text-xs truncate">
                      {isAr ? log.labelAr : log.labelEn}
                    </div>
                    <div className="text-[10px] text-muted-fg font-mono flex items-center gap-2">
                      <span>{log.path}</span>
                      <span>•</span>
                      <span className="text-purple-400">{log.anonVisitor}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-[11px] font-mono text-muted-fg shrink-0 bg-bg/80 border border-border/50 px-2 py-0.5 rounded-md">
                  <Clock size={11} className="text-cyan-400" />
                  <span>{log.timeFormatted}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

