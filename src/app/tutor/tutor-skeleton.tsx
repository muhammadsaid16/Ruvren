import { Skeleton } from "@/components/ui";
import { LoadingRegion } from "@/components/loading-skeletons";
import "./tutor.css";

export function TutorSkeleton() {
  return (
    <LoadingRegion className="tutor-workspace mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6">
      <div className="mb-5 flex items-center justify-between gap-4"><Skeleton className="h-11 w-56 rounded-xl" /><Skeleton className="h-11 w-28 rounded-xl" /></div>
      <div className="rounded-3xl border border-border bg-surface p-5 sm:p-8">
        <div className="flex justify-between gap-4 border-b border-border pb-5"><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-24" /></div>
        <div className="mx-auto max-w-3xl space-y-5 py-10">
          <Skeleton className="size-14 rounded-2xl" />
          <Skeleton className="h-3 w-48" /><Skeleton className="h-10 w-4/5" /><Skeleton className="h-10 w-3/5" />
          <Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" />
          <div className="grid gap-3 sm:grid-cols-3">{[0, 1, 2].map(i => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
        </div>
        <Skeleton className="mx-auto h-36 w-full max-w-3xl rounded-2xl" />
      </div>
    </LoadingRegion>
  );
}
