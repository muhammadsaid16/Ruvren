import { describe, expect, it } from "vitest";
import type { NavTabGroup } from "./navigation-tabs";
import {
  ALL_NAV_TABS,
  NAV_TAB_GROUPS,
  LOCKED_TAB_IDS,
  filterVisibleNavGroups,
  isNavTabVisible,
  getMinimalistHiddenTabs,
} from "./navigation-tabs";

describe("navigation-tabs registry", () => {
  it("defines all core tabs with unique ids and valid hrefs", () => {
    const ids = ALL_NAV_TABS.map((t) => t.id);
    const uniqueIds = new Set(ids);
    expect(ids.length).toBe(uniqueIds.size);
    // Flat 7 top-level destinations (notes and graph are housed inside Library HubTabs)
    expect(ids).toHaveLength(7);
    expect(ids).toContain("dashboard");
    expect(ids).toContain("tutor");
    expect(ids).toContain("subjects");
    expect(ids).toContain("review");
    expect(ids).toContain("sessions");
    expect(ids).toContain("stats");
    expect(ids).toContain("settings");
    expect(ids).not.toContain("notes");
    expect(ids).not.toContain("graph");
    expect(ALL_NAV_TABS.every((t) => t.href.startsWith("/") || t.href === "/")).toBe(true);
  });

  it("locks settings so it can never be hidden", () => {
    expect(LOCKED_TAB_IDS).toContain("settings");
    const settingsTab = ALL_NAV_TABS.find((t) => t.id === "settings");
    expect(settingsTab?.locked).toBe(true);
    expect(isNavTabVisible("settings", ["settings"])).toBe(true);
  });

  it("evaluates visibility correctly for normal tabs", () => {
    expect(isNavTabVisible("sessions", [])).toBe(true);
    expect(isNavTabVisible("sessions", ["sessions"])).toBe(false);
    expect(isNavTabVisible("stats", ["sessions"])).toBe(true);
  });

  it("filters the single nav group and omits empty groups", () => {
    // The simplified nav is one flat group; hiding a tab removes only that item
    const filtered = filterVisibleNavGroups(NAV_TAB_GROUPS, ["sessions"]);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].items).toHaveLength(NAV_TAB_GROUPS[0].items.length - 1);

    // A group with no visible items (nothing locked) is dropped entirely
    const sessionsOnly: NavTabGroup[] = [
      { headingKey: "nav.main", items: ALL_NAV_TABS.filter((t) => t.id === "sessions") },
    ];
    expect(filterVisibleNavGroups(sessionsOnly, ["sessions"])).toHaveLength(0);

    // When nothing is hidden, the group exists untouched
    const all = filterVisibleNavGroups(NAV_TAB_GROUPS, []);
    expect(all.length).toBe(NAV_TAB_GROUPS.length);
  });

  it("retains locked items even if present in hidden list", () => {
    const filtered = filterVisibleNavGroups(NAV_TAB_GROUPS, ["settings"]);
    const group = filtered.find((g) => g.headingKey === "nav.main");
    expect(group).toBeDefined();
    expect(group?.items.some((i) => i.id === "settings")).toBe(true);
  });

  it("generates correct minimalist preset hidden tabs", () => {
    const hidden = getMinimalistHiddenTabs();
    expect(hidden).not.toContain("dashboard");
    expect(hidden).not.toContain("subjects");
    expect(hidden).not.toContain("review");
    expect(hidden).not.toContain("settings");
    expect(hidden).toContain("tutor");
    expect(hidden).toContain("sessions");
    expect(hidden).toContain("stats");
    // Demoted features are no longer top-level tabs
    expect(hidden).not.toContain("notes");
    expect(hidden).not.toContain("graph");
    expect(hidden).not.toContain("exam");
    expect(hidden).not.toContain("sounds");
  });
});
