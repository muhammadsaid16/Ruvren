"use client";

import { useMemo } from "react";
import { useT } from "@/lib/i18n";
import { useNowMs } from "@/lib/clock";

// ─── Upcoming — goal deadlines near the top of the dashboard ──────
// Spec §1 "UPCOMING": real goal due dates (not derived due-card
// proxies only) with an add path. Falls back to the derived card
// queue when no goals carry dates.

import Link from "next/link";
import { Calendar, Plus } from "lucide-react";
import { ElementDot } from "@/components/element-dot";
import type { Translate } from "@/lib/i18n";

export interface UpcomingItem {
  id: string;
  title: string;
  dueDate: string | Date;
  subjectName?: string | null;
  subjectColor?: string | null;
  status?: string;
}

function fmtDue(d: Date | string, now: number, t: Translate): string {
  const time = new Date(d).getTime();
  const days = Math.ceil((time - now) / 86_400_000);
  if (days < 0) return t("due.overdue", { days: -days });
  if (days === 0) return t("due.today");
  if (days === 1) return t("due.tomorrow");
  if (days === 2) return t("due.inTwoDays");
  return t("due.inDays", { days });
}

export function Upcoming({ items }: { items: UpcomingItem[] }) {
  const t = useT();
  const now = useNowMs();

  const next = useMemo(() => {
    return items
      .filter((g) => !["done", "completed"].includes(String(g.status ?? "")))
      .filter((g) => new Date(g.dueDate).getTime() > 0) // epoch-0 = no due date
      .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
      .slice(0, 4);
  }, [items]);

  return (
    <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-lg">
      <p className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("dash.upcoming")}</p>
      {next.length === 0 ? (
        <div className="mt-3 flex flex-col items-start gap-2 py-2">
          <p className="text-sm text-muted-fg">{t("dash.noDeadlines")}</p>
          <Link
            href="/goals"
            className="inline-flex items-center gap-1.5 text-xs font-bold tracking-tight text-primary transition-opacity hover:opacity-80"
          >
            <Plus size={12} aria-hidden />{t("dash.addGoalDeadline")}</Link>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-[#1e293b]">
          {next.map((g) => {
            const dueTime = new Date(g.dueDate).getTime();
            const overdue = dueTime < now;
            return (
              <li key={g.id}>
                <Link href="/goals" className="group flex items-center gap-3 py-2.5">
                  <ElementDot
                    color={g.subjectColor}
                    fallback="var(--color-accent)"
                    className="h-2 w-2 shrink-0 rounded-full"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold tracking-tight">
                    {g.title}
                  </span>
                  {g.subjectName && (
                    <span className="hidden shrink-0 text-[11px] text-muted-fg sm:block">
                      {g.subjectName}
                    </span>
                  )}
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] tabular-nums ${
                      overdue
                        ? "border-danger/40 text-danger"
                        : "border-border text-muted-fg"
                    }`}
                  >
                    <Calendar size={10} aria-hidden />
                    {fmtDue(g.dueDate, now, t)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
