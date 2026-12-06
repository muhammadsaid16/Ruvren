"use client";

import Link from "next/link";
import { useT, type TranslationKey } from "@/lib/i18n";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  type LucideIcon,
  LayoutDashboard,
  Library,
  Timer,
  BarChart3,
  Clock,
  Settings,
  StickyNote,
  Network,
  Menu,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { isNavTabVisible } from "@/lib/navigation-tabs";

// Mobile bottom-nav (Obsidian): Home / Library / Review / Focus / More.
const primary: { id: string; href: string; label: TranslationKey; icon: LucideIcon }[] = [
  { id: "dashboard", href: "/", label: "nav.dashboard", icon: LayoutDashboard },
  { id: "subjects", href: "/subjects", label: "nav.library", icon: Library },
  { id: "review", href: "/review", label: "nav.review", icon: Clock },
  { id: "sessions", href: "/sessions", label: "nav.focus", icon: Timer },
];
const secondary: { id: string; href: string; label: TranslationKey; icon: LucideIcon }[] = [
  { id: "notes", href: "/notes", label: "nav.notes", icon: StickyNote },
  { id: "graph", href: "/graph", label: "nav.graph", icon: Network },
  { id: "stats", href: "/stats", label: "nav.stats", icon: BarChart3 },
  { id: "settings", href: "/settings", label: "nav.settings", icon: Settings },
];

// Parent-hub highlighting, mirroring the sidebar: demoted pages light up
// their hub (Exam → Review; Planner/Goals/Sounds → Focus; Graph → Library).
function isActive(pathname: string | null | undefined, href: string) {
  if (!pathname) return false;
  const starts = (base: string) => pathname === base || pathname.startsWith(base + "/");
  if (href === "/") return pathname === "/" || starts("/study");
  if (href === "/subjects")
    return (
      starts("/subjects") ||
      starts("/flashcards") ||
      starts("/bundles") ||
      starts("/notes") ||
      starts("/graph")
    );
  if (href === "/review") return starts("/review") || starts("/exam");
  if (href === "/sessions")
    return (
      starts("/sessions") || starts("/plan") || starts("/goals") || starts("/sounds") || pathname === "/spotify"
    );
  return starts(href);
}

export function BottomNav() {
  const pathname = usePathname();
  const t = useT();
  const { mobileMenuOpen, toggleMobileMenu, hiddenTabs } = useAppStore();

  const visiblePrimary = primary.filter((item) => isNavTabVisible(item.id, hiddenTabs));
  let items = visiblePrimary;
  if (items.length < 4) {
    const visibleSecondary = secondary.filter((item) => isNavTabVisible(item.id, hiddenTabs));
    const extra = visibleSecondary.filter((sItem) => !items.some((pItem) => pItem.id === sItem.id));
    items = [...items, ...extra].slice(0, 4);
  }

  if (mobileMenuOpen || pathname === "/focus") {
    return null;
  }

  return (
    <nav aria-label={t("nav.dashboard")} className="fixed inset-x-0 bottom-0 z-50 flex h-[calc(4.25rem+env(safe-area-inset-bottom))] items-stretch border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-label={t(label)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1.5 px-1 transition-colors duration-150",
              active ? "text-primary" : "text-muted-fg hover:bg-surface-hover hover:text-fg"
            )}
          >
            {active && (
              <motion.span
                layoutId="bottom-nav-pill"
                transition={{ type: "spring", stiffness: 500, damping: 40 }}
                className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-primary"
              />
            )}
            {Icon ? <Icon size={20} aria-hidden /> : null}
            <span className="max-w-full truncate text-[11px] font-medium">{t(label)}</span>
          </Link>
        );
      })}
      <button
        onClick={toggleMobileMenu}
        aria-label={t("ui.more") || "More"}
        aria-expanded={mobileMenuOpen}
        className={cn(
          "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 transition-colors duration-150",
          mobileMenuOpen ? "text-primary" : "text-muted-fg hover:bg-surface-hover hover:text-fg"
        )}
      >
        {mobileMenuOpen && (
          <motion.span
            layoutId="bottom-nav-pill"
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
            className="absolute inset-x-5 top-1.5 h-1 rounded-full bg-[#6366f1] shadow-[0_0_8px_rgba(99,102,241,0.8)]"
          />
        )}
        <Menu size={20} aria-hidden />
        <span className="text-[10px] font-semibold tracking-tight">{t("ui.more") || "More"}</span>
      </button>
    </nav>
  );
}
