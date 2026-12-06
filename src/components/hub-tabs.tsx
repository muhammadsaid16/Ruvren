"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type LucideIcon,
  Timer,
  CalendarRange,
  Target,
  Headphones,
  Clock,
  FileQuestion,
  Library,
  Network,
  StickyNote,
} from "lucide-react";
import { useT, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// ─── Hub tab strips ────────────────────────────────────────────────
// Every page of a hub (Focus, Practice, Library) renders this same strip
// at the top, so switching between siblings never requires going "back"
// first — the navigation stays put while the content swaps beneath it.

type HubId = "focus" | "practice" | "library";

interface HubTab {
  href: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
}

const HUB_TABS: Record<HubId, readonly HubTab[]> = {
  focus: [
    { href: "/sessions", labelKey: "page.sessions", icon: Timer },
    { href: "/plan", labelKey: "nav.plan", icon: CalendarRange },
    { href: "/goals", labelKey: "nav.goals", icon: Target },
    { href: "/sounds", labelKey: "nav.spotify", icon: Headphones },
  ],
  practice: [
    { href: "/review", labelKey: "nav.review", icon: Clock },
    { href: "/exam", labelKey: "nav.exam", icon: FileQuestion },
  ],
  library: [
    { href: "/subjects", labelKey: "nav.library", icon: Library },
    { href: "/notes", labelKey: "nav.notes", icon: StickyNote },
    { href: "/graph", labelKey: "nav.graph", icon: Network },
  ],
};

const HUB_LABEL: Record<HubId, TranslationKey> = {
  focus: "nav.focus",
  practice: "nav.practice",
  library: "nav.library",
};

function tabIsActive(pathname: string | null | undefined, href: string) {
  if (!pathname) return false;
  const starts = (base: string) => pathname === base || pathname.startsWith(base + "/");
  if (href === "/sounds") return starts("/sounds") || pathname === "/spotify";
  if (href === "/subjects")
    return starts("/subjects") || starts("/flashcards") || starts("/bundles");
  return starts(href);
}

export function HubTabs({ hub }: { hub: HubId }) {
  const t = useT();
  const pathname = usePathname();
  const tabs = HUB_TABS[hub] || [];

  return (
    <nav
      aria-label={t(HUB_LABEL[hub] || "nav.practice")}
      className="mb-6 flex w-fit max-w-full scroll-px-1 items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-surface p-1.5 shadow-xs"
    >
      {tabs.map(({ href, labelKey, icon: Icon }) => {
        const active = tabIsActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors duration-150",
              active
                ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
                : "text-muted-fg hover:bg-muted hover:text-fg"
            )}
          >
            {Icon ? <Icon size={14} aria-hidden /> : null}
            {t(labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
