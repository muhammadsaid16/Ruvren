"use client";

import { useT } from "@/lib/i18n";

// ─── Dashboard parts: re-exports + review CTA ──────────────────────

export { Card } from "@/components/ui";
export { CountUp } from "@/components/count-up";

import Link from "next/link";
import { PlayCircle } from "lucide-react";

// Review CTA used in the due-cards alert banner.
export function StudyAllDueButton() {
  const t = useT();
  return (
    <Link
      href="/subjects?tab=study"
      className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#6366f1] px-4 text-xs font-bold uppercase tracking-widest text-white shadow-lg shadow-[#6366f1]/30 transition-all hover:bg-[#4f46e5] hover:-translate-y-0.5"
    >
      <PlayCircle size={15} aria-hidden />
      {t("dash.reviewNow")}
    </Link>
  );
}
