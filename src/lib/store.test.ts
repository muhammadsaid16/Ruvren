import { describe, expect, it, beforeEach } from "vitest";
import { useAppStore } from "@/lib/store";
import {
  UI_OPACITY_DEFAULT,
  UI_OPACITY_MIN,
  FOCUS_TIMER_OPACITY_DEFAULT,
  FOCUS_TIMER_OPACITY_MAX,
  FOCUS_TIMER_OPACITY_MIN,
} from "@/lib/ui-opacity";

describe("store wallpaperRotation", () => {
  beforeEach(() => {
    useAppStore.setState({ wallpaperRotation: 0 });
  });

  it("defaults to upright", () => {
    expect(useAppStore.getState().wallpaperRotation).toBe(0);
  });

  it("stores the four quarter turns as given", () => {
    for (const deg of [0, 90, 180, 270]) {
      useAppStore.getState().setWallpaperRotation(deg);
      expect(useAppStore.getState().wallpaperRotation).toBe(deg);
    }
  });

  it("wraps values past a full turn", () => {
    useAppStore.getState().setWallpaperRotation(450);
    expect(useAppStore.getState().wallpaperRotation).toBe(90);
  });

  it("normalises a negative angle", () => {
    useAppStore.getState().setWallpaperRotation(-90);
    expect(useAppStore.getState().wallpaperRotation).toBe(270);
  });

  it("snaps a drifted value to the nearest quarter turn", () => {
    useAppStore.getState().setWallpaperRotation(88);
    expect(useAppStore.getState().wallpaperRotation).toBe(90);
  });
});

describe("store uiOpacity", () => {
  beforeEach(() => {
    useAppStore.setState({ uiOpacity: UI_OPACITY_DEFAULT });
  });

  it("defaults to fully opaque", () => {
    expect(useAppStore.getState().uiOpacity).toBe(UI_OPACITY_DEFAULT);
  });

  it("clamps below the floor, the way a slider drag would feed it", () => {
    useAppStore.getState().setUiOpacity(0.1);
    expect(useAppStore.getState().uiOpacity).toBe(UI_OPACITY_MIN);
  });

  it("stores in-range values as given", () => {
    useAppStore.getState().setUiOpacity(0.8);
    expect(useAppStore.getState().uiOpacity).toBeCloseTo(0.8);
  });

  it("round-trips back to fully opaque", () => {
    useAppStore.getState().setUiOpacity(0.6);
    useAppStore.getState().setUiOpacity(1);
    expect(useAppStore.getState().uiOpacity).toBe(1);
  });
});

describe("store focusTimerOpacity", () => {
  beforeEach(() => {
    useAppStore.setState({ focusTimerOpacity: FOCUS_TIMER_OPACITY_DEFAULT });
  });

  it("defaults to 40% glass backdrop", () => {
    expect(useAppStore.getState().focusTimerOpacity).toBe(FOCUS_TIMER_OPACITY_DEFAULT);
  });

  it("clamps to [0, 0.9] and rounds float step noise", () => {
    useAppStore.getState().setFocusTimerOpacity(-0.2);
    expect(useAppStore.getState().focusTimerOpacity).toBe(FOCUS_TIMER_OPACITY_MIN);

    useAppStore.getState().setFocusTimerOpacity(1.2);
    expect(useAppStore.getState().focusTimerOpacity).toBe(FOCUS_TIMER_OPACITY_MAX);

    useAppStore.getState().setFocusTimerOpacity(0.25);
    expect(useAppStore.getState().focusTimerOpacity).toBe(0.25);
  });
});

describe("store hiddenTabs", () => {
  beforeEach(() => {
    useAppStore.setState({ hiddenTabs: [] });
  });

  it("defaults to an empty hidden tabs array", () => {
    expect(useAppStore.getState().hiddenTabs).toEqual([]);
  });

  it("toggles tab visibility on and off", () => {
    useAppStore.getState().toggleTabVisibility("notes");
    expect(useAppStore.getState().hiddenTabs).toContain("notes");

    useAppStore.getState().toggleTabVisibility("notes");
    expect(useAppStore.getState().hiddenTabs).not.toContain("notes");
  });

  it("never allows locked settings tab to be hidden", () => {
    useAppStore.getState().toggleTabVisibility("settings");
    expect(useAppStore.getState().hiddenTabs).not.toContain("settings");

    useAppStore.getState().setTabVisibility("settings", false);
    expect(useAppStore.getState().hiddenTabs).not.toContain("settings");
  });

  it("resets tab visibility cleanly", () => {
    useAppStore.getState().setTabVisibility("notes", false);
    useAppStore.getState().setTabVisibility("graph", false);
    expect(useAppStore.getState().hiddenTabs.length).toBe(2);

    useAppStore.getState().resetTabsVisibility();
    expect(useAppStore.getState().hiddenTabs).toEqual([]);
  });

  it("sanitizes tabs when calling setHiddenTabs", () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useAppStore.getState().setHiddenTabs(["notes", "settings", "invalid" as any]);
    expect(useAppStore.getState().hiddenTabs).toContain("notes");
    expect(useAppStore.getState().hiddenTabs).not.toContain("settings");
  });
});

describe("store Dexie wallpaper & preference persistence", () => {
  it("persists wallpaper and recovers from Dexie even when localStorage is wiped", async () => {
    useAppStore.getState().setWallpaper("static", "bg-10");
    useAppStore.getState().setWallpaperOpacity(0.85);

    expect(useAppStore.getState().wallpaperType).toBe("static");
    expect(useAppStore.getState().wallpaperId).toBe("bg-10");

    // Allow Dexie write to settle
    await new Promise((r) => setTimeout(r, 60));

    // Simulate mobile phone refresh where localStorage was wiped
    if (typeof localStorage !== "undefined") {
      localStorage.clear();
    }

    // Reset in-memory store to default
    useAppStore.setState({
      wallpaperType: "live",
      wallpaperId: "knowledge-flow",
    });

    // Hydrate restores from Dexie
    await useAppStore.getState().hydrateFromStorage();
    await new Promise((r) => setTimeout(r, 60));

    expect(useAppStore.getState().wallpaperType).toBe("static");
    expect(useAppStore.getState().wallpaperId).toBe("bg-10");
  });

  it("persists showTopbarAnnouncement to Dexie and recovers after simulated mobile wipe", async () => {
    useAppStore.getState().setShowTopbarAnnouncement(false);
    expect(useAppStore.getState().showTopbarAnnouncement).toBe(false);

    await new Promise((r) => setTimeout(r, 60));

    if (typeof localStorage !== "undefined") {
      localStorage.clear();
    }

    // Reset store to default
    useAppStore.setState({ showTopbarAnnouncement: true });
    expect(useAppStore.getState().showTopbarAnnouncement).toBe(true);

    // Hydrate restores from Dexie
    await useAppStore.getState().hydrateFromStorage();
    await new Promise((r) => setTimeout(r, 60));

    expect(useAppStore.getState().showTopbarAnnouncement).toBe(false);
  });
});
