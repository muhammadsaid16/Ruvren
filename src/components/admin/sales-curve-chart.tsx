"use client";

import { useState, useMemo } from "react";
import { formatMonthDay } from "@/lib/format";
import {
  TrendingUp,
  Calendar,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";
import { AdminOrder } from "@/lib/admin-data";
import { useAppStore } from "@/lib/store";

interface SalesCurveChartProps {
  orders: AdminOrder[];
}

type TimeFrame = "7d" | "30d" | "all";
type Currency = "EGP" | "USD";

export function SalesCurveChart({ orders }: SalesCurveChartProps) {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const [timeframe, setTimeframe] = useState<TimeFrame>("30d");
  const [currency, setCurrency] = useState<Currency>("EGP");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Filter orders by currency and valid status
  const relevantOrders = useMemo(() => {
    return orders.filter(
      (o) => o.currency === currency && (o.status === "APPROVED" || o.status === "PENDING")
    );
  }, [orders, currency]);

  // Generate days timeline
  const chartData = useMemo(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    let dayCount = 30;
    if (timeframe === "7d") dayCount = 7;
    else if (timeframe === "30d") dayCount = 30;
    else if (timeframe === "all") {
      if (relevantOrders.length > 0) {
        const earliest = relevantOrders.reduce((min, o) => {
          const t = new Date(o.createdAt).getTime();
          return t < min ? t : min;
        }, today.getTime());
        const diffDays = Math.ceil((today.getTime() - earliest) / (1000 * 60 * 60 * 24));
        dayCount = Math.max(diffDays + 2, 7);
      } else {
        dayCount = 30;
      }
    }

    const points: { dateStr: string; label: string; revenue: number; approvedCount: number; pendingCount: number }[] = [];

    for (let i = dayCount - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const dateKey = d.toISOString().split("T")[0];
      const label = formatMonthDay(d, isAr ? "ar-EG" : "en-US");

      // Find orders matching this date
      const daysOrders = relevantOrders.filter((o) => o.createdAt.startsWith(dateKey));
      const revenue = daysOrders
        .filter((o) => o.status === "APPROVED")
        .reduce((sum, o) => sum + (o.amount || 0), 0);
      const approvedCount = daysOrders.filter((o) => o.status === "APPROVED").length;
      const pendingCount = daysOrders.filter((o) => o.status === "PENDING").length;

      points.push({
        dateStr: dateKey,
        label,
        revenue,
        approvedCount,
        pendingCount,
      });
    }

    return points;
  }, [relevantOrders, timeframe, isAr]);

  // Aggregate Metrics for selected period
  const totalRevenue = useMemo(() => {
    return chartData.reduce((sum, d) => sum + d.revenue, 0);
  }, [chartData]);

  const totalSalesCount = useMemo(() => {
    return chartData.reduce((sum, d) => sum + d.approvedCount, 0);
  }, [chartData]);

  const avgOrderValue = totalSalesCount > 0 ? Math.round(totalRevenue / totalSalesCount) : 0;

  // Chart dimensions & SVG path generation
  const width = 800;
  const height = 240;
  const paddingX = 40;
  const paddingY = 30;
  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;

  const maxRevenue = useMemo(() => {
    const highest = Math.max(...chartData.map((d) => d.revenue), 0);
    if (highest === 0) return currency === "EGP" ? 1000 : 50;
    return Math.ceil(highest * 1.25); // 25% headroom
  }, [chartData, currency]);

  // Map data to SVG coordinates
  const coords = useMemo(() => {
    if (chartData.length === 0) return [];
    const stepX = chartWidth / (chartData.length - 1 || 1);

    return chartData.map((d, index) => {
      const x = paddingX + index * stepX;
      const normalizedY = d.revenue / maxRevenue;
      const y = paddingY + chartHeight * (1 - normalizedY);
      return { x, y, data: d };
    });
  }, [chartData, chartWidth, chartHeight, maxRevenue, paddingX, paddingY]);

  // Generate smooth cubic Bezier path
  const { pathD, areaD } = useMemo(() => {
    if (coords.length === 0) return { pathD: "", areaD: "" };
    if (coords.length === 1) {
      const p = coords[0];
      return {
        pathD: `M ${p.x} ${p.y}`,
        areaD: `M ${p.x} ${p.y} V ${height - paddingY} L ${p.x} ${height - paddingY} Z`,
      };
    }

    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    const tension = 0.2;

    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[i === 0 ? i : i - 1];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[i + 2] || p2;

      const cp1x = p1.x + (p2.x - p0.x) * tension;
      const cp1y = p1.y + (p2.y - p0.y) * tension;
      const cp2x = p2.x - (p3.x - p1.x) * tension;
      const cp2y = p2.y - (p3.y - p1.y) * tension;

      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }

    const lastX = coords[coords.length - 1].x;
    const firstX = coords[0].x;
    const bottomY = height - paddingY;
    const area = `${d} L ${lastX.toFixed(1)} ${bottomY} L ${firstX.toFixed(1)} ${bottomY} Z`;

    return { pathD: d, areaD: area };
  }, [coords, height, paddingY]);

  const activePoint = hoveredIndex !== null ? coords[hoveredIndex] : null;

  return (
    <div className="rounded-2xl border border-border bg-surface/30 p-6 shadow-xs backdrop-blur-xs">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border/60">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <TrendingUp size={16} />
            </div>
            <h2 className="text-base font-bold text-fg">
              {isAr ? "منحنى المبيعات والإيرادات 📈" : "Sales & Revenue Curve 📈"}
            </h2>
            <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-bold text-muted-fg border border-border">
              Dynamic Spline
            </span>
          </div>
          <p className="text-xs text-muted-fg mt-1">
            {isAr
              ? "متابعة تدفق الاشتراكات ونمو الإيرادات المالية مع فلاتر زمنية وعملات مزدوجة"
              : "Track subscription flow and financial revenue growth with timeframe and dual currency filters"}
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Currency Switcher */}
          <div className="flex items-center rounded-xl border border-border bg-surface/80 p-1 text-xs font-bold">
            <button
              onClick={() => setCurrency("EGP")}
              className={`rounded-lg px-3 py-1 transition-all ${
                currency === "EGP"
                  ? "bg-primary text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              EGP ({isAr ? "الجنيه" : "Pound"})
            </button>
            <button
              onClick={() => setCurrency("USD")}
              className={`rounded-lg px-3 py-1 transition-all ${
                currency === "USD"
                  ? "bg-primary text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              USD ({isAr ? "الدولار" : "Dollar"})
            </button>
          </div>

          {/* Timeframe Switcher */}
          <div className="flex items-center rounded-xl border border-border bg-surface/80 p-1 text-xs font-bold">
            <button
              onClick={() => setTimeframe("7d")}
              className={`rounded-lg px-2.5 py-1 transition-all ${
                timeframe === "7d"
                  ? "bg-primary text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              {isAr ? "7 أيام" : "7 Days"}
            </button>
            <button
              onClick={() => setTimeframe("30d")}
              className={`rounded-lg px-2.5 py-1 transition-all ${
                timeframe === "30d"
                  ? "bg-primary text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              {isAr ? "30 يوماً" : "30 Days"}
            </button>
            <button
              onClick={() => setTimeframe("all")}
              className={`rounded-lg px-2.5 py-1 transition-all ${
                timeframe === "all"
                  ? "bg-primary text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              {isAr ? "الكل" : "All Time"}
            </button>
          </div>
        </div>
      </div>

      {/* Snapshot Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-5">
        <div className="rounded-xl border border-border/70 bg-surface/40 p-3.5">
          <span className="text-[11px] font-bold text-muted-fg">
            {isAr ? "إيرادات الفترة المحددة" : "Selected Period Revenue"}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-bold text-fg">
              {totalRevenue.toLocaleString()} {currency}
            </span>
            {totalRevenue > 0 && (
              <span className="inline-flex items-center text-[10px] font-bold text-emerald-400">
                <ArrowUpRight size={12} />
                <span>{isAr ? "نشط" : "Active"}</span>
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-border/70 bg-surface/40 p-3.5">
          <span className="text-[11px] font-bold text-muted-fg">
            {isAr ? "الاشتراكات المكتملة" : "Completed Subscriptions"}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-bold text-fg">
              {totalSalesCount}
            </span>
            <span className="text-[10px] text-muted-fg">
              {isAr ? "اشتراك معتمد" : "Approved"}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-border/70 bg-surface/40 p-3.5">
          <span className="text-[11px] font-bold text-muted-fg">
            {isAr ? "متوسط قيمة العملية (AOV)" : "Average Order Value (AOV)"}
          </span>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-bold text-fg">
              {avgOrderValue.toLocaleString()} {currency}
            </span>
            <span className="text-[10px] text-muted-fg">
              {isAr ? "لكل مشترك" : "Per subscriber"}
            </span>
          </div>
        </div>
      </div>

      {/* Curve Visualization Viewport */}
      <div className="relative mt-4 w-full select-none">
        <div className="w-full overflow-hidden rounded-xl border border-border/60 bg-bg/50 p-2 sm:p-4">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-52 sm:h-64 overflow-visible"
          >
            <defs>
              {/* Spline Area Gradient */}
              <linearGradient id="salesAreaGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--primary, #3b82f6)" stopOpacity="0.32" />
                <stop offset="60%" stopColor="var(--primary, #3b82f6)" stopOpacity="0.08" />
                <stop offset="100%" stopColor="var(--primary, #3b82f6)" stopOpacity="0.00" />
              </linearGradient>

              {/* Stroke Line Gradient */}
              <linearGradient id="salesStrokeGradient" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="50%" stopColor="var(--primary, #3b82f6)" />
                <stop offset="100%" stopColor="#818cf8" />
              </linearGradient>

              {/* Grid pattern if needed */}
              <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>

            {/* Horizontal Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = paddingY + chartHeight * (1 - ratio);
              const val = Math.round(maxRevenue * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={paddingX}
                    y1={y}
                    x2={width - paddingX}
                    y2={y}
                    stroke="currentColor"
                    className="text-border/50"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text
                    x={paddingX - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fill="currentColor"
                    className="text-muted-fg font-mono select-none"
                  >
                    {val.toLocaleString()}
                  </text>
                </g>
              );
            })}

            {/* Smooth Spline Area Fill */}
            {areaD && (
              <path
                d={areaD}
                fill="url(#salesAreaGradient)"
                className="transition-all duration-300"
              />
            )}

            {/* Smooth Spline Stroke Line */}
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke="url(#salesStrokeGradient)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#glow)"
                className="transition-all duration-300"
              />
            )}

            {/* Baseline for 0 revenue if empty */}
            {totalRevenue === 0 && (
              <line
                x1={paddingX}
                y1={height - paddingY}
                x2={width - paddingX}
                y2={height - paddingY}
                stroke="var(--primary, #3b82f6)"
                strokeWidth="2"
                strokeDasharray="6 6"
                className="opacity-40 animate-pulse"
              />
            )}

            {/* Vertical Hover Crosshair */}
            {activePoint && (
              <g>
                <line
                  x1={activePoint.x}
                  y1={paddingY}
                  x2={activePoint.x}
                  y2={height - paddingY}
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  className="text-primary/70"
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="6"
                  className="fill-primary stroke-white stroke-2 shadow-lg"
                />
              </g>
            )}

            {/* Interactive invisible hover columns across data points */}
            {coords.map((pt, idx) => {
              const colWidth = chartWidth / coords.length;
              return (
                <rect
                  key={idx}
                  x={pt.x - colWidth / 2}
                  y={paddingY}
                  width={colWidth}
                  height={chartHeight}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                />
              );
            })}

            {/* X-Axis Date Labels */}
            {coords.map((pt, idx) => {
              // Show spaced labels to avoid overlap
              const stride = coords.length > 20 ? 5 : coords.length > 10 ? 3 : 1;
              if (idx % stride !== 0 && idx !== coords.length - 1) return null;

              return (
                <text
                  key={idx}
                  x={pt.x}
                  y={height - paddingY + 16}
                  textAnchor="middle"
                  fontSize="9"
                  fill="currentColor"
                  className="text-muted-fg font-mono select-none"
                >
                  {pt.data.label}
                </text>
              );
            })}
          </svg>

          {/* Floating Tooltip when hovering over a point */}
          {activePoint && (
            <div
              style={{
                left: `${(activePoint.x / width) * 100}%`,
                top: `${(activePoint.y / height) * 100}%`,
              }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-[120%] z-20 whitespace-nowrap rounded-xl border border-border bg-surface/95 px-3 py-2 shadow-xl backdrop-blur-md text-start"
            >
              <div className="flex items-center gap-1.5 text-[10px] text-muted-fg font-mono">
                <Calendar size={11} />
                <span>{activePoint.data.dateStr}</span>
              </div>
              <div className="mt-1 flex items-baseline gap-1 font-mono text-xs font-bold text-fg">
                <span>{activePoint.data.revenue.toLocaleString()}</span>
                <span className="text-[10px] text-primary">{currency}</span>
              </div>
              <div className="mt-0.5 text-[10px] text-muted-fg">
                {activePoint.data.approvedCount} {isAr ? "اشتراك معتمد" : "approved"}
                {activePoint.data.pendingCount > 0 && (
                  <span className="text-amber-400 ms-1">
                    ({activePoint.data.pendingCount} {isAr ? "قيد المراجعة" : "pending"})
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Empty State Overlay when Revenue is 0 */}
          {totalRevenue === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
              <div className="rounded-2xl border border-border/80 bg-surface/90 p-4 shadow-lg backdrop-blur-md max-w-sm">
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary mb-2">
                  <Sparkles size={18} />
                </div>
                <h4 className="text-xs font-bold text-fg">
                  {isAr
                    ? `لا توجد مبيعات في الفترة المحددة (${currency})`
                    : `No sales in selected period (${currency})`}
                </h4>
                <p className="text-[11px] text-muted-fg mt-1">
                  {isAr
                    ? "سيبدأ المنحنى البياني بالتشكل تلقائياً فور اعتماد أول عملية اشتراك للطلاب."
                    : "The chart curve will automatically form once the first student subscription is approved."}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
