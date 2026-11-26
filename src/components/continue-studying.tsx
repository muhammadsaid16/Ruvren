"use client";

import { useT } from "@/lib/i18n";

// ─── Continue Studying — resume the last touched thread ──────────
// Spec §1: "What am I currently working on?" — the dashboard should
// surface the most recent session's subject/topic as a one-click
// resume path, not make the user re-orient from scratch.

import Link from "next/link";
import { RotateCw } from "lucide-react";
import { ElementDot } from "@/components/element-dot";

export interface ContinueTarget {
  title: string;
  subjectName: string | null;
  subjectColor: string | null;
  minutes: number;
  when: string; // relative, e.g. "2h ago"
}

export function ContinueStudying({ target }: { target: ContinueTarget | null }) {
  const t = useT();
  return (
    <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-lg">
      <p className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("dash.continueStudying")}</p>
      {target ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <ElementDot
              color={target.subjectColor}
              fallback="var(--color-accent)"
              className="h-8 w-1 shrink-0 rounded-full"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight">
                {target.title}
              </p>
              <p className="text-[11px] text-muted-fg">
                {target.subjectName ?? t("ui.general")} · {target.minutes}m · {target.when}
              </p>
            </div>
          </div>
          <Link
            href="/sessions"
            aria-label={`Resume ${target.title}`}
            className="inline-flex items-center gap-2 rounded-full border border-[#1e293b] bg-[#0b0f17] px-4 py-2 text-xs font-bold text-fg transition-colors hover:border-[#6366f1]"
          >
            <RotateCw size={13} aria-hidden />{t("dash.resume")}</Link>
        </div>
      ) : (
        <div className="mt-3 flex flex-col items-start gap-2 py-2">
          <p className="text-sm text-muted-fg">{t("dash.noActive")}</p>
          <Link
            href="/sessions"
            className="text-xs font-bold tracking-tight text-primary transition-opacity hover:opacity-80"
          >{t("dash.startFirst")}</Link>
        </div>
      )}
    </div>
  );
}
