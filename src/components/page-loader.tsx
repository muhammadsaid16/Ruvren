"use client";

import { Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";
import { tFor } from "@/lib/i18n";
import type { TranslationKey } from "@/lib/i18n";
import { CollectionSkeleton, DocumentSkeleton, LoadingRegion, ReviewSkeleton, StudySkeleton } from "@/components/loading-skeletons";
import { HubTabs } from "@/components/hub-tabs";

/* ─── Full-page themed loader ─────────────────────────────────────
   Rendered by every route's loading.tsx. Client component so the
   loader can localize (lang from the store); theming comes from
   CSS variables on [data-theme], which the no-flash <head> script
   sets before hydration, so the loader is already in the right
   theme the instant it paints. */

export type LoaderVariant =
  | "generic"   // root fallback — branded full-page loader, route-agnostic
  | "dashboard"
  | "notes"
  | "subjects"
  | "study"
  | "review"
  | "document"
  | "grid"      // subjects, notes
  | "grid4"     // bundles
  | "flashcards"
  | "sessions"
  | "settings"
  | "kanban"    // goals
  | "cards"     // bundles/[id]/cards
  | "stats"     // stats
  | "plan"      // planner
  | "exam";     // exam setup

function HeaderRow({ titleW = "w-48" }: { titleW?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-5 md:p-6 shadow-sm">
      <div className="min-w-0 flex-1 space-y-3">
        <Skeleton className="h-3 w-28 rounded-full" />
        <Skeleton className={cn("h-8", titleW)} />
        <Skeleton className="h-3.5 w-64" />
      </div>
      <Skeleton className="h-10 w-36 rounded-xl" />
    </div>
  );
}

/* ─── Variant bodies (mirror each page's real layout) ──────────── */

function GenericBody() {
  return (
    <div className="space-y-6">
      <HeaderRow />
      <div className="min-h-72 rounded-2xl border border-border bg-surface p-6 sm:p-8">
        <Skeleton className="h-5 w-48" />
        <div className="mt-6 space-y-4">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  );
}

function DashboardBody() {
  return (
    <div className="space-y-6">
      {/* 1. TopBar Skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
        <div className="space-y-1.5">
          <Skeleton className="h-6 w-44 rounded-lg" />
          <Skeleton className="h-3.5 w-28 rounded-md" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="hidden sm:block h-10 w-64 rounded-xl border border-border" />
          <Skeleton className="h-10 w-10 rounded-xl border border-border" />
          <Skeleton className="h-10 w-28 rounded-full border border-border" />
        </div>
      </div>

      {/* 2. Hero Workspace Banner Skeleton */}
      <div className="relative overflow-hidden rounded-3xl border border-border bg-surface p-6 sm:p-8 lg:p-10 shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Hero Content (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            <Skeleton className="h-6 w-52 rounded-full border border-primary/20" />
            <div className="space-y-2">
              <Skeleton className="h-9 sm:h-11 w-4/5 rounded-xl" />
              <Skeleton className="h-9 sm:h-11 w-3/5 rounded-xl" />
            </div>
            <div className="space-y-2 pt-1 max-w-xl">
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-5/6 rounded-md" />
              <Skeleton className="h-4 w-2/3 rounded-md" />
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-3">
              <Skeleton className="h-11 w-40 rounded-full" />
              <Skeleton className="h-11 w-32 rounded-full border border-border" />
            </div>
          </div>

          {/* Right Hero 3D Card Stack (5 Cols) */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            <div className="relative w-full max-w-[380px] h-[260px] flex items-center justify-center select-none">
              {/* Back Card (Layer 3) */}
              <div className="absolute w-44 h-56 rounded-2xl border border-border rotate-6 translate-x-5 -translate-y-1 opacity-40 skeleton" />
              {/* Mid Card (Layer 2) */}
              <div className="absolute w-46 h-58 rounded-2xl border border-primary/20 -rotate-3 -translate-x-3 translate-y-1 opacity-60 skeleton" />
              {/* Front Main Card (Layer 1) */}
              <div className="relative z-10 w-52 h-64 rounded-2xl border border-primary/30 bg-surface-raised p-4 flex flex-col justify-between shadow-sm">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-14 rounded-md" />
                </div>
                <div className="flex flex-col items-center justify-center my-auto py-2 gap-2">
                  <Skeleton className="h-14 w-14 rounded-2xl" />
                  <Skeleton className="h-3 w-20 rounded-md" />
                  <Skeleton className="h-2 w-16 rounded-sm" />
                </div>
                <div className="space-y-2 pt-2 border-t border-border">
                  <div className="flex justify-between">
                    <Skeleton className="h-2.5 w-16 rounded-sm" />
                    <Skeleton className="h-2.5 w-12 rounded-sm" />
                  </div>
                  <Skeleton className="h-1.5 w-full rounded-full" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Four Bento Metric Cards Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="relative overflow-hidden rounded-2xl bg-surface border border-border p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <Skeleton className="h-7 w-7 rounded-full" />
            </div>
            <div className="flex items-baseline justify-between pt-1">
              <div className="space-y-1.5">
                <Skeleton className="h-8 w-16 rounded-lg" />
                <Skeleton className="h-3 w-24 rounded-md" />
              </div>
              <Skeleton className="h-8 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* 4. Middle Section: Note Converter (5 Cols) & Smart Tools (7 Cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column (5 Cols) */}
        <div className="lg:col-span-5 bg-surface rounded-3xl border border-border p-6 shadow-sm space-y-5 flex flex-col justify-between">
          <div className="space-y-1">
            <Skeleton className="h-5 w-48 rounded-lg" />
            <Skeleton className="h-3 w-64 rounded-md" />
          </div>
          <div className="my-2 space-y-3">
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-24 rounded-md" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </div>
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
          <div className="flex items-center justify-between border-t border-border pt-3">
            <Skeleton className="h-7 w-28 rounded-full" />
            <Skeleton className="h-4 w-20 rounded-md" />
          </div>
        </div>

        {/* Right Column (7 Cols): 4 Smart Tool Cards */}
        <div className="lg:col-span-7 bg-surface rounded-3xl border border-border p-6 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <Skeleton className="h-5 w-40 rounded-lg" />
            <Skeleton className="h-3 w-28 rounded-md" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 rounded-2xl border border-border bg-surface-raised flex items-center justify-between">
                <div className="flex items-center gap-3.5">
                  <Skeleton className="h-10 w-10 rounded-xl shrink-0" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-28 rounded-md" />
                    <Skeleton className="h-3 w-20 rounded-md" />
                  </div>
                </div>
                <Skeleton className="h-6 w-6 rounded-full shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. Bottom Section: Daily Insight (4 Cols), FSRS Retention (4 Cols), Upcoming Tasks (4 Cols) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6">
        {/* Daily Insight (4 Cols) */}
        <div className="lg:col-span-4 rounded-3xl bg-surface border border-border p-6 shadow-sm flex flex-col justify-between min-h-[220px]">
          <div className="flex items-center justify-between">
            <Skeleton className="h-8 w-8 rounded-full" />
            <Skeleton className="h-3 w-20 rounded-full" />
          </div>
          <div className="space-y-2 my-3">
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-4/5 rounded-md" />
            <Skeleton className="h-3 w-24 rounded-md mt-2" />
          </div>
          <Skeleton className="h-10 w-full rounded-2xl border border-border" />
        </div>

        {/* FSRS Retention Curve (4 Cols) */}
        <div className="lg:col-span-4 rounded-3xl bg-surface border border-border p-6 shadow-sm flex flex-col justify-between min-h-[220px]">
          <div className="flex items-center justify-between mb-1">
            <div className="space-y-1">
              <Skeleton className="h-4 w-36 rounded-md" />
              <Skeleton className="h-3 w-28 rounded-md" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="my-2 flex h-24 items-end gap-2.5">
            {[35, 55, 78, 94].map((pct, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <Skeleton className="h-2.5 w-6 rounded-sm" />
                <div className="flex h-16 w-full items-end rounded-lg border border-border p-1">
                  <Skeleton className="w-full rounded" style={{ height: `${pct}%` }} />
                </div>
                <Skeleton className="h-2.5 w-8 rounded-sm" />
              </div>
            ))}
          </div>
          <div className="border-t border-border pt-3 flex items-center justify-between">
            <Skeleton className="h-3 w-28 rounded-md" />
            <Skeleton className="h-3 w-20 rounded-md" />
          </div>
        </div>

        {/* Upcoming Tasks (4 Cols) */}
        <div className="lg:col-span-4 md:col-span-2 rounded-3xl bg-surface border border-border p-6 shadow-sm flex flex-col justify-between min-h-[220px]">
          <div className="flex items-center justify-between mb-1">
            <Skeleton className="h-4 w-32 rounded-md" />
            <Skeleton className="h-3 w-16 rounded-md" />
          </div>
          <div className="space-y-2 my-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2.5 p-2.5 rounded-xl border border-border">
                <Skeleton className="h-4 w-4 rounded shrink-0" />
                <div className="space-y-1 flex-1">
                  <Skeleton className="h-3.5 w-40 rounded-md" />
                  <Skeleton className="h-2.5 w-24 rounded-sm" />
                </div>
              </div>
            ))}
          </div>
          <Skeleton className="h-9 w-full rounded-xl border border-border" />
        </div>
      </div>
    </div>
  );
}

function GridBody({ cols4 = false }: { cols4?: boolean }) {
  return (
    <div
      className={cn(
        "grid gap-4",
        cols4
          ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
      )}
    >
      {Array.from({ length: cols4 ? 8 : 6 }).map((_, i) => (
        <div
          key={i}
          className="flex h-56 flex-col justify-between rounded-2xl border border-border bg-surface p-6 shadow-sm"
        >
          <div className="flex items-start justify-between">
            <Skeleton className="h-11 w-11 rounded-xl" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="space-y-2 mt-auto">
            <Skeleton className="h-5 w-3/4 rounded-md" />
            <Skeleton className="h-3 w-1/2 rounded-md" />
            <Skeleton className="h-2.5 w-1/3 rounded-md" />
          </div>
          <div className="mt-4 flex gap-2">
            <Skeleton className="h-8 flex-1 rounded-lg" />
            <Skeleton className="h-8 flex-1 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

function FlashcardsBody() {
  return (
    <div className="space-y-6">
      {/* 3 Top metric cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-20 rounded-md" />
              <Skeleton className="h-7 w-7 rounded-lg" />
            </div>
            <Skeleton className="mt-3 h-8 w-16 rounded-md" />
            <Skeleton className="mt-1 h-3 w-28 rounded-md" />
          </div>
        ))}
      </div>

      {/* Tabs / filters */}
      <div className="flex flex-wrap items-center gap-3">
        <Skeleton className="h-10 w-64 rounded-xl border border-border" />
        <Skeleton className="h-10 w-32 rounded-xl border border-border" />
        <div className="ms-auto flex gap-2">
          <Skeleton className="h-10 w-28 rounded-xl" />
        </div>
      </div>

      {/* Cards grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="flex min-h-[200px] flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-4 rounded" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="my-4 space-y-2">
              <Skeleton className="h-4 w-4/5 rounded-md" />
              <Skeleton className="h-4 w-3/5 rounded-md" />
              <Skeleton className="h-3 w-2/5 rounded-md" />
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3">
              <Skeleton className="h-3 w-16 rounded-md" />
              <Skeleton className="h-7 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SessionsBody() {
  return (
    <div className="space-y-8">
      {/* Pomodoro builder card */}
      <div className="rounded-2xl border border-border bg-surface p-6 md:p-8 shadow-sm">
        <div className="flex flex-col items-center justify-center py-4">
          <Skeleton className="h-36 w-36 rounded-full border-4 border-border mb-4" />
          <Skeleton className="h-8 w-32 rounded-full mb-6" />
          <div className="flex flex-wrap justify-center gap-2 mb-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-20 rounded-full border border-border" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-1">
              <Skeleton className="h-3 w-16 rounded-md" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>

      {/* History */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <Skeleton className="h-5 w-36 mb-4 rounded-md" />
        <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="h-3 w-3 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-40 rounded-md" />
                  <Skeleton className="h-3 w-28 rounded-md" />
                </div>
              </div>
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SettingsBody() {
  return (
    <div className="space-y-6">
      {/* Theme selection card */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <Skeleton className="h-5 w-32 rounded-md" />
          <Skeleton className="h-3 w-24 rounded-md" />
        </div>
        <div className="grid grid-cols-2 gap-4 max-w-md">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="flex h-24 flex-col justify-between rounded-xl border border-border bg-surface-raised p-3">
              <div className="flex gap-1.5">
                <Skeleton className="h-4 w-4 rounded-full" />
                <Skeleton className="h-4 w-4 rounded-full" />
              </div>
              <Skeleton className="h-3 w-16 rounded-md" />
            </div>
          ))}
        </div>
      </div>

      {/* Preferences panels */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-4">
          <Skeleton className="h-5 w-36 rounded-md" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between py-2 border-b border-border last:border-0">
              <div className="space-y-1">
                <Skeleton className="h-4 w-32 rounded-md" />
                <Skeleton className="h-3 w-48 rounded-md" />
              </div>
              <Skeleton className="h-6 w-11 rounded-full" />
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-4">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-12 w-full rounded-xl border border-border" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

function StatsBody() {
  return (
    <div className="space-y-6">
      {/* Header skeleton matching src/app/stats/page.tsx */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-5 w-44 rounded-full" />
          <Skeleton className="h-8 w-56 rounded-xl" />
          <Skeleton className="h-3.5 w-72 rounded-md" />
        </div>
        <Skeleton className="h-10 w-44 rounded-xl" />
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-sm min-h-[110px]">
            <Skeleton className="h-2.5 w-20 rounded-md" />
            <Skeleton className="my-2 h-8 w-16 rounded-md" />
            <Skeleton className="h-2.5 w-28 rounded-md" />
          </div>
        ))}
      </div>

      {/* Charts row: Daily activity + Focus distribution */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-32 rounded-md" />
            <Skeleton className="h-4 w-20 rounded-md" />
          </div>
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-36 rounded-md" />
            <Skeleton className="h-4 w-24 rounded-md" />
          </div>
          <Skeleton className="h-48 w-full rounded-xl" />
        </div>
      </div>

      {/* 52-week Heatmap */}
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-4 w-28 rounded-md" />
        </div>
        <div className="flex gap-1 overflow-x-auto py-2">
          {Array.from({ length: 26 }).map((_, col) => (
            <div key={col} className="flex flex-col gap-1 shrink-0">
              {Array.from({ length: 7 }).map((_, row) => (
                <Skeleton key={row} className="h-3.5 w-3.5 rounded-sm" />
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Forecast & Retention */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-4">
          <Skeleton className="h-5 w-40 rounded-md" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-4">
          <Skeleton className="h-5 w-40 rounded-md" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </div>

      {/* Hardest Cards Table */}
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-8 w-32 rounded-xl" />
        </div>
        <Skeleton className="h-3 w-64 rounded-md" />
        <div className="space-y-2 pt-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-border bg-surface-raised">
              <Skeleton className="h-4 w-2/3 rounded-md" />
              <Skeleton className="h-7 w-20 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CardsBody() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-xl" />
          <Skeleton className="h-6 w-48 rounded-md" />
        </div>
        <Skeleton className="h-10 w-32 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex min-h-[200px] flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-4 rounded" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <div className="my-4 space-y-2">
              <Skeleton className="h-4 w-3/4 rounded-md" />
              <Skeleton className="h-4 w-1/2 rounded-md" />
            </div>
            <Skeleton className="h-8 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

function KanbanBody() {
  const colHeights = [3, 2, 1];
  return (
    <>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
            <Skeleton className="h-2.5 w-12 rounded-md" />
            <Skeleton className="mt-2 h-8 w-10 rounded-md" />
          </div>
        ))}
      </div>
      <div className="mb-6 flex items-center justify-between">
        <Skeleton className="h-9 w-56 rounded-full" />
        <Skeleton className="h-3 w-20 rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {colHeights.map((n, ci) => (
          <div key={ci} className="min-h-[200px] rounded-2xl border border-border bg-surface p-3.5 shadow-sm">
            <div className="mb-3 flex items-center gap-2 px-1">
              <Skeleton className="h-2 w-2 rounded-full" />
              <Skeleton className="h-3 w-20 rounded-md" />
              <Skeleton className="h-4 w-6 rounded-full" />
            </div>
            <div className="space-y-2">
              {Array.from({ length: n }).map((_, i) => (
                <div key={i} className="rounded-2xl border border-border bg-surface-raised p-4 shadow-sm">
                  <Skeleton className="h-3 w-16 rounded-full" />
                  <Skeleton className="mt-2 h-4 w-3/4 rounded-md" />
                  <Skeleton className="mt-2 h-3 w-1/2 rounded-md" />
                  <Skeleton className="mt-3 h-1 w-full rounded-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function PlannerBody() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <Skeleton className="h-3 w-20 rounded-md" />
            <Skeleton className="mt-2 h-7 w-16 rounded-md" />
            <Skeleton className="mt-1 h-3 w-28 rounded-md" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <Skeleton className="h-5 w-40 mb-4 rounded-md" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-border bg-surface-raised p-3 flex flex-col justify-between">
              <Skeleton className="h-3 w-12 rounded-md" />
              <Skeleton className="h-5 w-8 rounded-full" />
              <Skeleton className="h-2 w-14 rounded-md" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-3">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-3 w-48 rounded-md" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm space-y-3">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-3 w-48 rounded-md" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

function ExamBody() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6 rounded-2xl border border-border bg-surface p-6 shadow-sm">
        <div className="space-y-2">
          <Skeleton className="h-3 w-24 rounded-md" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3 w-32 rounded-md" />
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-24 rounded-full" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Skeleton className="h-3 w-20 rounded-md" />
            <Skeleton className="h-11 w-full rounded-xl" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3 w-20 rounded-md" />
            <div className="flex gap-1.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-11 flex-1 rounded-xl" />
              ))}
            </div>
          </div>
        </div>
        <Skeleton className="h-12 w-full rounded-xl" />
      </div>
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-3">
          <Skeleton className="h-4 w-32 rounded-md" />
          <Skeleton className="h-3 w-48 rounded-md" />
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm space-y-3">
          <Skeleton className="h-4 w-28 rounded-md" />
          <Skeleton className="h-3 w-40 rounded-md" />
        </div>
      </div>
    </div>
  );
}

const LABELS: Record<LoaderVariant, { key: TranslationKey }> = {
  notes: { key: "page.notes" },
  subjects: { key: "nav.library" },
  study: { key: "loader.page" },
  review: { key: "nav.review" },
  document: { key: "page.notes" },
  generic: { key: "loader.generic" },
  dashboard: { key: "loader.dashboard" },
  grid: { key: "loader.page" },
  grid4: { key: "page.bundles" },
  flashcards: { key: "page.flashcards" },
  sessions: { key: "sessions.title" },
  settings: { key: "settings.title" },
  kanban: { key: "goals.title" },
  cards: { key: "loader.cards" },
  stats: { key: "stats.title" },
  plan: { key: "page.plan" },
  exam: { key: "page.exam" },
};

export function PageLoader({
  variant,
  titleW,
  testId,
}: {
  variant: LoaderVariant;
  titleW?: string;
  testId?: string;
}) {
  const lang = useAppStore((s) => s.lang);
  return (
    <div className={cn("page-gutter space-y-6", (variant === "study" || variant === "review") && "!max-w-3xl", variant === "document" && "!max-w-4xl")} data-loader={testId} aria-label={tFor(lang, LABELS[variant].key)}>
      {(["notes", "subjects", "grid", "grid4", "cards", "flashcards"] as LoaderVariant[]).includes(variant) && <HubTabs hub="library" />}
      {(["sessions", "plan", "kanban"] as LoaderVariant[]).includes(variant) && <HubTabs hub="focus" />}
      {(variant === "review" || variant === "exam") && <HubTabs hub="practice" />}
      <LoadingRegion>
      {variant !== "generic" && variant !== "dashboard" && variant !== "stats" && <HeaderRow titleW={titleW} />}
      {(variant === "notes" || variant === "subjects") && <div className="mb-6 flex flex-wrap gap-3"><Skeleton className="h-11 w-72 rounded-xl" /><Skeleton className="h-11 w-28 rounded-xl" /></div>}
      {variant === "notes" && <CollectionSkeleton kind="notes" />}
      {variant === "subjects" && <CollectionSkeleton />}
      {variant === "study" && <StudySkeleton />}
      {variant === "review" && <ReviewSkeleton />}
      {variant === "document" && <DocumentSkeleton />}
      {variant === "generic" && <GenericBody />}
      {variant === "dashboard" && <DashboardBody />}
      {variant === "grid" && <GridBody />}
      {variant === "grid4" && <GridBody cols4 />}
      {variant === "flashcards" && <FlashcardsBody />}
      {variant === "sessions" && <SessionsBody />}
      {variant === "settings" && <SettingsBody />}
      {variant === "kanban" && <KanbanBody />}
      {variant === "plan" && <PlannerBody />}
      {variant === "exam" && <ExamBody />}
      {variant === "cards" && <CardsBody />}
      {variant === "stats" && <StatsBody />}
      </LoadingRegion>
    </div>
  );
}
