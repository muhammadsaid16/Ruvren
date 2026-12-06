"use client";

// ─── Trust pages shell (/about, /privacy, /terms) ─────────────────
// Shared client view for the three legitimacy pages. Mirrors the
// Settings page header pattern (eyebrow + title + subtitle card) and
// keeps every body block at a comfortable reading measure (<=65ch).
// Content is fully bilingual through i18n; each page shows exactly one
// filled primary CTA (the same "Open Ruvren" label everywhere, so
// there is never a duplicate CTA intent).

import Link from "next/link";
import { Info, Scale, ShieldCheck } from "lucide-react";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui";
import type { TranslationKey } from "@/lib/i18n";

export type LegalPageId = "about" | "privacy" | "terms";

interface LegalPageProps {
  page: LegalPageId;
}

const SECTIONS: Record<LegalPageId, Array<{ title: TranslationKey; body: TranslationKey }>> = {
  about: [
    { title: "about.s1Title", body: "about.s1Body" },
    { title: "about.s2Title", body: "about.s2Body" },
    { title: "about.s3Title", body: "about.s3Body" },
    { title: "about.s4Title", body: "about.s4Body" },
  ],
  privacy: [
    { title: "privacy.s1Title", body: "privacy.s1Body" },
    { title: "privacy.s2Title", body: "privacy.s2Body" },
    { title: "privacy.s3Title", body: "privacy.s3Body" },
    { title: "privacy.s4Title", body: "privacy.s4Body" },
    { title: "privacy.s5Title", body: "privacy.s5Body" },
  ],
  terms: [
    { title: "terms.s1Title", body: "terms.s1Body" },
    { title: "terms.s2Title", body: "terms.s2Body" },
    { title: "terms.s3Title", body: "terms.s3Body" },
    { title: "terms.s4Title", body: "terms.s4Body" },
    { title: "terms.s5Title", body: "terms.s5Body" },
    { title: "terms.s6Title", body: "terms.s6Body" },
  ],
};

const ICONS: Record<LegalPageId, typeof Info> = {
  about: Info,
  privacy: ShieldCheck,
  terms: Scale,
};

const SIBLINGS: Record<LegalPageId, LegalPageId[]> = {
  about: ["privacy", "terms"],
  privacy: ["about", "terms"],
  terms: ["about", "privacy"],
};

export function LegalPage({ page }: LegalPageProps) {
  const t = useT();
  const Icon = ICONS[page];

  return (
    <div className="page-gutter mx-auto max-w-3xl space-y-6 pb-16 pt-6 md:pt-10">
      <header className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-lg md:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#6366f1]/30 bg-[#6366f1]/10 text-[#818cf8]">
            <Icon size={18} aria-hidden />
          </span>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-fg">
            {t(`legal.${page}`)}
          </p>
        </div>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-white md:text-3xl">
          {t(`${page}.title`)}
        </h1>
        <p className="mt-2 max-w-[65ch] text-sm font-medium leading-relaxed text-muted-fg">
          {t(`${page}.subtitle`)}
        </p>
      </header>

      <div className="space-y-4">
        {SECTIONS[page].map((s) => (
          <section
            key={s.title}
            className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-lg md:p-6"
          >
            <h2 className="text-base font-bold tracking-tight text-white md:text-lg">
              {t(s.title)}
            </h2>
            <p className="mt-2 max-w-[65ch] text-sm font-medium leading-relaxed text-muted-fg">
              {t(s.body)}
            </p>
          </section>
        ))}
      </div>

      <footer className="flex flex-col gap-4 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 shadow-lg sm:flex-row sm:items-center sm:justify-between md:p-6">
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold" aria-label={t(`${page}.title`)}>
          {SIBLINGS[page].map((id) => (
            <Link
              key={id}
              href={`/${id}`}
              className="text-[#818cf8] transition-colors hover:underline"
            >
              {t(`legal.${id}`)}
            </Link>
          ))}
        </nav>
        <Link href="/" className="w-full sm:w-auto">
          <Button size="md" className="w-full whitespace-nowrap sm:w-auto">
            {t("about.cta")}
          </Button>
        </Link>
      </footer>
    </div>
  );
}
