"use client";

import { useT } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { Flame } from "lucide-react";
import { computeStreak } from "@/lib/stats";
import type { ReviewLogRec } from "@/lib/db";
import { cn } from "@/lib/utils";

export function StatsStreakBadge({
  reviews,
  className,
}: {
  reviews: ReviewLogRec[];
  className?: string;
}) {
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const streak = computeStreak(reviews);

  if (streak === 0) {
    return (
      <div
        className={cn(
          "inline-flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-4 py-2 text-muted-fg shadow-sm",
          className
        )}
      >
        <span className="text-base">🔥</span>
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-fg">{t("ui.start_a_streak")}</span>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-xl border border-secondary/30 bg-secondary/10 px-4 py-2 text-secondary shadow-sm",
        className
      )}
    >
      <Flame size={15} className="text-secondary" />
      <span className="font-mono text-xs font-bold uppercase tracking-wider text-secondary">
        {isAr ? `سلسلة ${streak} ${streak === 1 ? "يوم" : "أيام"}` : `${streak} ${streak === 1 ? "DAY" : "DAYS"} STREAK`}
      </span>
    </div>
  );
}
