"use client";

// ─── Onboarding Hero ──────────────────────────────────────────────
// Full-body dashboard takeover for a brand-new library (0 subjects).
// Answers Reddit's "no homepage explaining what the site is for": one
// welcome line, the three steps of the core loop, and exactly two CTAs
// (primary = create, secondary = load the sample deck). Renders inside
// the dashboard's motion container as a single `item` variant.
//
// Hierarchy: ONE filled primary in the whole view. The sample deck is
// deliberately the quieter secondary choice.

import Link from "next/link";
import { ArrowRight, FolderPlus, Sparkles, TrendingUp } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { Button } from "@/components/ui";
import { RuvrenLogo } from "@/components/ruvren-logo";

interface OnboardingHeroProps {
  loading: boolean;
  onLoadSample: () => void;
}

const STEPS = [
  { key: "hero.step1", icon: FolderPlus, href: "/subjects?new=subject" },
  { key: "hero.step2", icon: Sparkles, href: "/subjects" },
  { key: "hero.step3", icon: TrendingUp, href: "/flashcards?all=1" },
] as const;

export function OnboardingHero({ loading, onLoadSample }: OnboardingHeroProps) {
  const t = useT();
  const isAr = useAppStore((state) => state.lang === "ar");

  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-lg sm:p-8">
      {/* Warmth anchor: the brand mark, top-left, above the welcome line. */}
      <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#111827] border border-[#1e293b] drop-shadow-[0_2px_8px_rgba(0,102,255,0.35)]">
        <RuvrenLogo className="h-8 w-8 object-contain" id="onboarding-hero-logo" />
      </div>

      <h1 className="max-w-3xl text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
        {t("hero.title")}
      </h1>
      <p className="mt-3 max-w-2xl text-sm font-medium leading-relaxed text-muted-fg sm:text-base">
        {t("hero.subtitle")}
      </p>

      {/* 3 interactive numbered rows (1. Create Subject, 2. Add Flashcards with AI, 3. Beat the Forgetting Curve) */}
      <div className="mt-7 space-y-3">
        {STEPS.map((step, i) => (
          <Link
            key={step.key}
            href={step.href}
            className="group flex items-center justify-between rounded-xl border border-[#1e293b] bg-[#0b0f17] p-4 transition-all hover:border-[#6366f1]/60 hover:bg-[#131b2e]"
          >
            <div className="flex items-center gap-3.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6366f1] font-mono text-xs font-bold text-white shadow-md shadow-[#6366f1]/30">
                {i + 1}
              </span>
              <step.icon size={18} aria-hidden className="shrink-0 text-[#818cf8]" />
              <span className="text-sm font-bold tracking-tight text-white group-hover:text-[#818cf8] transition-colors">
                {t(step.key)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {i === 0 && (
                <span className="hidden sm:inline-flex rounded-full bg-[#6366f1]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#818cf8] uppercase tracking-wider">
                  {isAr ? "ابدأ من هنا" : "Start here"}
                </span>
              )}
              <ArrowRight size={16} className="rtl-flip text-muted-fg group-hover:text-white transition-colors" />
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[#1e293b] pt-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-xs font-medium text-muted-fg">
            {isAr ? "أنشئ مادتك الأولى، أو جرّب التطبيق ببيانات تجريبية." : "Create your first subject, or explore with sample data."}
          </p>
          <Link href="/notes" className="text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
            {isAr ? "لديك ملاحظات؟ افتحها هنا" : "Already have notes? Start here"}
          </Link>
        </div>
        <Button
          variant="secondary"
          size="md"
          onClick={onLoadSample}
          disabled={loading}
          loading={loading}
          className="w-full whitespace-nowrap sm:w-auto"
        >
          {loading ? t("hero.sampleLoading") : t("hero.ctaSample")}
        </Button>
      </div>
    </section>
  );
}
