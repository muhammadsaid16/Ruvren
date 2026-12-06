"use client";

import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/** One announcement per loading region; placeholder shapes stay out of the accessibility tree. */
export function LoadingRegion({ children, className }: { children: ReactNode; className?: string }) {
  const isAr = useAppStore((s) => s.lang === "ar");
  return (
    <div className={cn("loading-region min-w-0", className)}>
      <span role="status" className="sr-only">{isAr ? "جارٍ تحميل المحتوى…" : "Loading content…"}</span>
      <div aria-hidden="true" aria-busy="true">{children}</div>
    </div>
  );
}

export function CollectionSkeleton({ kind = "subjects", count = 6 }: { kind?: "subjects" | "notes" | "bundles"; count?: number }) {
  const notes = kind === "notes";
  return (
    <div className={cn(notes ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" : "auto-grid")}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cn("flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-6 shadow-[var(--shadow-card)]", notes ? "h-80" : "min-h-52")}>
          <div className="flex items-start justify-between gap-4">
            <Skeleton className={cn("shrink-0 rounded-xl", notes ? "size-10" : "size-14")} />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <div className="mt-5 space-y-3">
            <Skeleton className={cn("h-5", i % 2 ? "w-2/3" : "w-3/4")} />
            <Skeleton className="h-3 w-full" />
            {notes && <><Skeleton className="h-3 w-5/6" /><Skeleton className="h-3 w-3/5" /></>}
          </div>
          <div className="mt-auto flex items-center justify-between gap-3 pt-6">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StudySkeleton() {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-primary/20 bg-primary/5 p-6">
        <Skeleton className="size-11 rounded-xl" />
        <Skeleton className="mt-5 h-6 w-3/4" />
        <Skeleton className="mt-3 h-4 w-5/6" />
        <Skeleton className="mt-6 h-11 w-36 rounded-xl" />
      </div>
      <Skeleton className="h-4 w-32" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4">
          <Skeleton className="size-11 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-5/6" /></div>
          <Skeleton className="size-5 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function ReviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
        <div className="relative mx-auto size-56 sm:size-64">
          <Skeleton className="absolute inset-0 rounded-full" />
          <div className="absolute inset-6 flex flex-col items-center justify-center gap-3 rounded-full bg-surface"><Skeleton className="h-8 w-24" /><Skeleton className="h-3 w-20" /></div>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-4"><Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-24" /></div>
      </div>
      <div className="rounded-2xl border border-border bg-surface p-6">
        <Skeleton className="h-5 w-40" />
        <div className="mt-6 flex h-32 items-end gap-3">
          {[40, 65, 45, 85, 55, 70, 95].map((height, i) => <Skeleton key={i} className="flex-1 rounded-t-lg" style={{ height: `${height}%` }} />)}
        </div>
      </div>
    </div>
  );
}

export function DocumentSkeleton() {
  return (
    <div className="space-y-6">
      {[0, 1].map((section) => (
        <div key={section} className="space-y-4 rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <Skeleton className="mb-6 h-6 w-2/5" />
          {["w-full", "w-full", "w-5/6", "w-3/4"].map((width, i) => <Skeleton key={i} className={cn("h-4", width)} />)}
          <Skeleton className="mt-6 h-36 w-full rounded-xl" />
        </div>
      ))}
    </div>
  );
}
