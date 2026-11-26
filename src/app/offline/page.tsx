"use client";

// Offline fallback (served by the SW when a page isn't cached).
// Client component so it localizes; the SW serves the cached shell so
// the store/hook are available.

import Link from "next/link";
import { useT } from "@/lib/i18n";
import { RuvrenLogo } from "@/components/ruvren-logo";

export default function OfflinePage() {
  const t = useT();
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center p-8 text-center">
      <RuvrenLogo className="mb-6 h-14 w-14" />
      <div className="mb-6 rounded-2xl border border-[#1e293b] bg-[#111827] px-8 py-4 shadow-lg">
        <span className="text-4xl lg:text-6xl font-black tracking-tighter text-white">
          {t("offline.badge")}
        </span>
      </div>
      <p className="max-w-md text-sm uppercase tracking-widest text-muted-fg">
        {t("offline.body")}
      </p>
      <Link
        href="/"
        className="mt-8 inline-block rounded-xl bg-[#6366f1] px-6 py-3 text-sm font-bold uppercase tracking-widest text-white shadow-lg shadow-[#6366f1]/25 transition-transform hover:scale-105"
      >
        {t("offline.goHome")}
      </Link>
    </div>
  );
}
