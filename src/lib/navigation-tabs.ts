import type { LucideIcon } from "lucide-react";
import type { TranslationKey } from "@/lib/i18n";
import {
  LayoutDashboard,
  Library,
  Timer,
  Settings,
  BarChart3,
  Clock,
  Sparkles,
} from "lucide-react";

export interface NavTabItem {
  id: string;
  href: string;
  labelKey: TranslationKey;
  descKey: TranslationKey;
  icon: LucideIcon;
  locked?: boolean;
}

export interface NavTabGroup {
  headingKey: TranslationKey;
  items: NavTabItem[];
}

// Flat navigation (simplified for everyday study).
// Power features — Exam, Planner, Goals, Knowledge Graph, Sounds — are
// deliberately NOT top-level: they have prominent entry points inside
// their hubs (Review, Focus, Library) instead.
export const ALL_NAV_TABS: NavTabItem[] = [
  // Home
  {
    id: "dashboard",
    href: "/",
    labelKey: "nav.dashboard",
    descKey: "nav.desc.dashboard",
    icon: LayoutDashboard,
  },
  // AI Tutor (Ruvren Socratic Engine)
  {
    id: "tutor",
    href: "/tutor",
    labelKey: "nav.tutor",
    descKey: "nav.desc.tutor",
    icon: Sparkles,
  },
  // Learn
  {
    id: "subjects",
    href: "/subjects",
    labelKey: "nav.library",
    descKey: "nav.desc.library",
    icon: Library,
  },
  // Practice
  {
    id: "review",
    href: "/review",
    labelKey: "nav.review",
    descKey: "nav.desc.review",
    icon: Clock,
  },
  // Focus
  {
    id: "sessions",
    href: "/sessions",
    labelKey: "nav.sessions",
    descKey: "nav.desc.sessions",
    icon: Timer,
  },
  // Insights
  {
    id: "stats",
    href: "/stats",
    labelKey: "nav.stats",
    descKey: "nav.desc.stats",
    icon: BarChart3,
  },
  // System
  {
    id: "settings",
    href: "/settings",
    labelKey: "nav.settings",
    descKey: "nav.desc.settings",
    icon: Settings,
    locked: true,
  },
];

export const NAV_TAB_GROUPS: NavTabGroup[] = [
  {
    headingKey: "nav.main",
    items: ALL_NAV_TABS,
  },
];

export const LOCKED_TAB_IDS: readonly string[] = ["settings"];

/**
 * Filter navigation groups based on hidden tab IDs.
 * Groups whose items are all hidden are removed.
 */
export function filterVisibleNavGroups(
  groups: NavTabGroup[],
  hiddenTabs: readonly string[]
): NavTabGroup[] {
  const hiddenSet = new Set(hiddenTabs);
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.locked || !hiddenSet.has(item.id)),
    }))
    .filter((group) => group.items.length > 0);
}

/** Check if a tab is currently visible */
export function isNavTabVisible(tabId: string, hiddenTabs: readonly string[]): boolean {
  if (LOCKED_TAB_IDS.includes(tabId)) return true;
  return !hiddenTabs.includes(tabId);
}

/** Minimalist preset: only Dashboard, Library, and Review remain visible */
export const MINIMALIST_VISIBLE_TABS: readonly string[] = ["dashboard", "subjects", "review", "settings"];

export function getMinimalistHiddenTabs(): string[] {
  const keep = new Set(MINIMALIST_VISIBLE_TABS);
  return ALL_NAV_TABS.filter((tab) => !keep.has(tab.id)).map((tab) => tab.id);
}
