"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Layers, Play, Sparkles } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import type { FlashcardRec } from "@/lib/db";
import { cn } from "@/lib/utils";
import { isDueCard } from "@/lib/review-queue";

/** A due card plus the denormalised label needed to render it without N
 *  more queries (subject name, topic/bundle badge). */
export interface DueCard extends FlashcardRec {
  subjectName: string | null;
  bundleName: string | null;
  topicName: string | null;
}

export interface SubjectGroup {
  key: string;
  name: string;
  cards: DueCard[];
}

/**
 * Group due cards by SUBJECT, matching how a student actually thinks about
 * their day ("Biology: 12 cards due") rather than by deck hierarchy.
 * Orphaned cards (no subject) land in a single "General" group instead of
 * being dropped.
 *
 * Sorted by urgency: the group with the most overdue cards comes first, since
 * that is where the decay is worst.
 */
export function groupDueBySubject(cards: readonly DueCard[]): SubjectGroup[] {
  const bySubject = new Map<string, SubjectGroup>();
  for (const card of cards) {
    const key = card.subjectId ?? "__general__";
    let g = bySubject.get(key);
    if (!g) {
      g = { key, name: card.subjectName ?? "", cards: [] };
      bySubject.set(key, g);
    }
    g.cards.push(card);
  }
  const groups = [...bySubject.values()];
  for (const g of groups) {
    // Most-overdue first inside the group, so "Show More" leads with the
    // cards closest to being forgotten.
    g.cards.sort((a, b) => new Date(a.nextReview).getTime() - new Date(b.nextReview).getTime());
  }
  const overdue = (g: SubjectGroup) =>
    g.cards.filter((c) => isDueCard(c, Date.now())).length;
  groups.sort((a, b) => overdue(b) - overdue(a) || b.cards.length - a.cards.length);
  return groups;
}

/** Days a card has been overdue (0 when due today or not yet due). */
function overdueDays(card: DueCard, now: number): number {
  const d = (now - new Date(card.nextReview).getTime()) / 86_400_000;
  return d > 0 ? d : 0;
}

export default function DueDecksList({ cards }: { cards: DueCard[] }) {
  const t = useT();
  const isAr = useAppStore((s) => s.lang) === "ar";
  // One expanded subject at a time: opening a second collapses the first, so
  // the section cannot grow without bound.
  const [expanded, setExpanded] = useState<string | null>(null);
  // Pinned once per mount: Date.now() inline in render would desync SSR and
  // the hydration pass, and would make every re-read a new value.
  const [now] = useState(() => Date.now());

  const groups = useMemo(() => groupDueBySubject(cards), [cards]);
  const totalDue = useMemo(
    () => cards.filter((c) => isDueCard(c, now)).length,
    [cards, now]
  );

  if (totalDue === 0) {
    return (
      <section className="rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-lg">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Sparkles size={16} className="text-emerald-400" />
          {t("home.allCaughtUpTitle")}
        </div>
        <p className="mt-1.5 text-xs text-muted-fg">{t("home.allCaughtUpBody")}</p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-[#1e293b] bg-[#111827] shadow-lg">
      <header className="flex items-center justify-between border-b border-[#1e293b] px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Layers size={15} className="text-emerald-400" />
          {t("home.dueToday")}
        </h2>
        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-400">
          {totalDue}
        </span>
      </header>

      <ul className="divide-y divide-[#1e293b]">
        {groups.map((g) => {
          const isOpen = expanded === g.key;
          const overdue = g.cards.filter((c) => isDueCard(c, now)).length;
          return (
            <li key={g.key}>
              <div className="flex items-center gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : g.key)}
                  aria-expanded={isOpen}
                  className="flex min-w-0 flex-1 items-center gap-2 text-start"
                >
                  <ChevronDown
                    size={14}
                    className={cn("shrink-0 text-muted-fg transition-transform", isOpen && "rotate-180")}
                  />
                  <span className="truncate text-sm font-semibold text-white">
                    {g.key === "__general__" || !g.name ? t("home.generalGroup") : g.name}
                  </span>
                  <span className="shrink-0 rounded-full border border-[#1e293b] bg-[#0b0f17] px-2 py-0.5 font-mono text-[10px] font-bold text-muted-fg">
                    {isAr ? `${overdue} مستحق` : `${overdue} due`}
                  </span>
                </button>

                <a
                  href={`/subjects?ids=${encodeURIComponent(g.cards.map((c) => c.id).join(","))}`}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-900 transition-colors hover:bg-emerald-400 shadow-sm"
                >
                  <Play size={12} />
                  {t("home.startReview")}
                </a>
              </div>

              {isOpen && (
                <ul className="space-y-1 border-t border-[#1e293b] bg-[#0b0f17] px-4 py-3">
                  {g.cards.map((c) => {
                    const days = overdueDays(c, now);
                    return (
                      <li key={c.id} className="flex items-start justify-between gap-3">
                        <span className="min-w-0 flex-1 truncate text-xs text-fg/80">{c.front}</span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {(c.topicName || c.bundleName) && (
                            <span className="max-w-[9rem] truncate rounded bg-border/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-fg">
                              {c.topicName ?? c.bundleName}
                            </span>
                          )}
                          {days > 0 && (
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold",
                                days > 7 ? "bg-red-500/15 text-red-500" : "bg-amber-500/15 text-amber-500"
                              )}
                            >
                              {isAr ? `متأخر ${Math.floor(days)} يوم` : `${Math.floor(days)}d late`}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
