"use client";

// ─── Memory Retention & Forgetting Curve (Stats §retention) ──────
// Three pieces, all driven by the pure engine in lib/stats/retention-engine:
//   1. Overall average retention (big number).
//   2. Health buckets: strong / due-soon / at-risk counts.
//   3. A lightweight SVG projection of average recall over the next 30 days
//      if nothing is reviewed — the classic decay curve.

import { useMemo } from "react";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { Card } from "@/components/ui";
import {
  cardRetention,
  projectRetention,
  summarizeRetention,
  type RetentionCard,
} from "@/lib/stats/retention-engine";
import type { FlashcardRec } from "@/lib/db";

function toRetentionCards(cards: FlashcardRec[]): RetentionCard[] {
  return cards.map((c) => ({
    id: c.id,
    fsrsStability: c.fsrsStability ?? null,
    lastReview: c.lastReview ? new Date(c.lastReview).getTime() : null,
    reviewCount: c.reviewCount ?? 0,
  }));
}

const BUCKET_COLORS = {
  strong: "var(--color-grow, #22c55e)",
  dueSoon: "var(--color-warning, #eab308)",
  atRisk: "var(--color-danger, #ef4444)",
} as const;

function ForgettingCurveSvg({ points, isAr = false }: { points: { day: number; r: number }[]; isAr?: boolean }) {
  const W = 560;
  const H = 180;
  const PAD_X = 30;
  const PAD_Y = 18;
  if (points.length < 2) return null;

  const x = (day: number) => PAD_X + (day / points[points.length - 1].day) * (W - PAD_X * 2);
  const y = (r: number) => H - PAD_Y - r * (H - PAD_Y * 2);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.day).toFixed(1)},${y(p.r).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points[points.length - 1].day).toFixed(1)},${H - PAD_Y} L${PAD_X},${H - PAD_Y} Z`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={isAr ? "منحنى النسيان المتوقع" : "Projected forgetting curve"}>
      {/* 90% target line */}
      <line x1={PAD_X} y1={y(0.9)} x2={W - PAD_X} y2={y(0.9)} stroke="currentColor" strokeDasharray="4 4" className="text-muted-fg/40" strokeWidth="1" />
      <text x={W - PAD_X - 46} y={y(0.9) - 4} fontSize="9" className="fill-muted-fg/60" >90%</text>
      {/* 80% risk line */}
      <line x1={PAD_X} y1={y(0.8)} x2={W - PAD_X} y2={y(0.8)} stroke={BUCKET_COLORS.atRisk} strokeOpacity="0.35" strokeDasharray="4 4" strokeWidth="1" />
      <text x={W - PAD_X - 46} y={y(0.8) - 4} fontSize="9" className="fill-muted-fg/60">80%</text>

      <path d={area} fill="currentColor" className="text-primary/10" />
      <path d={line} fill="none" stroke="currentColor" className="text-primary" strokeWidth="2" strokeLinecap="round" />

      {/* Day axis labels */}
      {[0, 10, 20, 30].map((d) => (
        <text key={d} x={x(d)} y={H - 4} fontSize="9" textAnchor="middle" className="fill-muted-fg/60">
          {d === 0 ? (isAr ? "اليوم" : "today") : isAr ? `+${d}ي` : `+${d}d`}
        </text>
      ))}
      {/* Y axis labels */}
      <text x={4} y={y(1) + 4} fontSize="9" className="fill-muted-fg/60">100%</text>
      <text x={4} y={y(0) + 4} fontSize="9" className="fill-muted-fg/60">0%</text>
    </svg>
  );
}

export function MemoryRetentionCard({ cards, nowMs }: { cards: FlashcardRec[]; nowMs: number }) {
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";

  const retentionCards = useMemo(() => toRetentionCards(cards), [cards]);
  const perCard = useMemo(
    () => retentionCards.map((c) => cardRetention(c, nowMs)),
    [retentionCards, nowMs]
  );
  const summary = useMemo(() => summarizeRetention(perCard), [perCard]);
  const projection = useMemo(() => projectRetention(retentionCards, nowMs, 30, 1), [retentionCards, nowMs]);

  if (summary.trackable === 0) {
    return (
      <Card className="mt-6 !p-5">
        <p className="font-semibold tracking-tight">{t("stats.retention.title")}</p>
        <p className="mt-1 text-xs text-muted-fg">{t("stats.retention.empty")}</p>
      </Card>
    );
  }

  const buckets = [
    { key: "strong", label: t("stats.retention.strong"), count: summary.strong, color: BUCKET_COLORS.strong },
    { key: "dueSoon", label: t("stats.retention.dueSoon"), count: summary.dueSoon, color: BUCKET_COLORS.dueSoon },
    { key: "atRisk", label: t("stats.retention.atRisk"), count: summary.atRisk, color: BUCKET_COLORS.atRisk },
  ] as const;

  return (
    <Card className="mt-6 !p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold tracking-tight">{t("stats.retention.title")}</p>
          <p className="text-[11px] uppercase tracking-widest text-muted-fg">{t("stats.retention.subtitle")}</p>
        </div>
        <div className="text-end">
          <p className="font-mono text-3xl font-bold">{Math.round(summary.average * 100)}%</p>
          <p className="text-[10px] uppercase tracking-widest text-muted-fg">
            {t("stats.retention.avgExpected", { count: summary.trackable })}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto] md:items-center">
        <div>{projection.length > 1 && <ForgettingCurveSvg points={projection} isAr={isAr} />}</div>
        <div className="grid grid-cols-3 gap-2 md:w-64">
          {buckets.map((b) => (
            <div key={b.key} className="rounded-xl border border-border bg-muted/30 p-3 text-center">
              <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: b.color }}>
                {b.label}
              </span>
              <p className="mt-1 font-mono text-xl font-bold">{b.count}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-[10px] uppercase tracking-widest text-muted-fg/60">
        {t("stats.retention.caption", { days: 30 })}
      </p>
    </Card>
  );
}
