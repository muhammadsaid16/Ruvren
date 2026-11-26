import { describe, it, expect, beforeEach } from "vitest";
import {
  recordPageView,
  getAnalyticsStats,
} from "./analytics";

describe("Analytics Engine", () => {
  beforeEach(() => {
    delete globalThis.__mockVisits;
  });

  it("starts clean and formats empty stats correctly", async () => {
    const stats = await getAnalyticsStats("30d");
    expect(stats.timeline.length).toBe(30);
    expect(stats.totalViews).toBe(0);
    expect(stats.uniqueVisitors).toBe(0);
    expect(stats.dailyAvgViews).toBe(0);
    expect(stats.pages.length).toBe(0);
  });

  it("records new pageviews and increments metrics", async () => {
    const initialStats = await getAnalyticsStats("7d");
    const initialViews = initialStats.totalViews;

    await recordPageView("/review", "192.168.1.100", "Mozilla/5.0 Test");
    await recordPageView("/review", "192.168.1.100", "Mozilla/5.0 Test");
    await recordPageView("/exam", "10.0.0.5", "Chrome/120");

    const updatedStats = await getAnalyticsStats("7d");
    expect(updatedStats.totalViews).toBe(initialViews + 3);
  });

  it("ignores admin and api routes from visitor analytics", async () => {
    const initialStats = await getAnalyticsStats("7d");
    const initialViews = initialStats.totalViews;

    await recordPageView("/admin/orders", "192.168.1.1", "AdminBrowser");
    await recordPageView("/api/admin/auth/login", "192.168.1.1", "AdminBrowser");

    const afterStats = await getAnalyticsStats("7d");
    expect(afterStats.totalViews).toBe(initialViews);
  });

  it("calculates 7d, 14d, and 30d timeframes accurately", async () => {
    const stats7 = await getAnalyticsStats("7d");
    const stats14 = await getAnalyticsStats("14d");
    const stats30 = await getAnalyticsStats("30d");

    expect(stats7.timeline.length).toBe(7);
    expect(stats14.timeline.length).toBe(14);
    expect(stats30.timeline.length).toBe(30);
    expect(stats30.totalViews).toBeGreaterThanOrEqual(stats14.totalViews);
    expect(stats14.totalViews).toBeGreaterThanOrEqual(stats7.totalViews);
  });
});
