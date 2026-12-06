import crypto from "node:crypto";
import { formatClockTime, formatMonthDay } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { hasDbUrl } from "@/lib/admin-data";

export interface VisitPoint {
  dateStr: string; // YYYY-MM-DD or HH:00
  label: string;   // e.g. "Sep 19" or "2 PM"
  views: number;
  uniqueVisitors: number;
}

export interface PageStat {
  path: string;
  views: number;
  labelAr: string;
  labelEn: string;
  percentage: number;
}

export interface RecentVisitLog {
  id: string;
  timestamp: string;
  timeFormatted: string;
  path: string;
  labelAr: string;
  labelEn: string;
  anonVisitor: string;
}

export interface AnalyticsSummary {
  timeline: VisitPoint[];
  totalViews: number;
  uniqueVisitors: number;
  dailyAvgViews: number;
  topPage: string;
  pages: PageStat[];
  isTodayView?: boolean;
  recentLogs?: RecentVisitLog[];
}

interface DailyStoreRecord {
  views: number;
  visitors: Set<string>;
  pages: Record<string, number>;
  hourlyViews: number[];
  hourlyVisitors: Set<string>[];
  recentLogs: RecentVisitLog[];
}

declare global {
  var __mockVisits: Map<string, DailyStoreRecord> | undefined;
}

export const KNOWN_PAGES_MAP: Record<string, { ar: string; en: string }> = {
  "/": { ar: "الرئيسية", en: "Home Dashboard" },
  "/subjects": { ar: "المكتبة والمواد والبطاقات", en: "Subjects & Flashcards" },
  "/review": { ar: "المراجعة الذكية (FSRS)", en: "Smart Review (FSRS)" },
  "/exam": { ar: "محاكي الامتحانات", en: "Exam Simulator" },
  "/notes": { ar: "الملاحظات والتلخيص", en: "Notes & Markdown" },
  "/goals": { ar: "الأهداف والمهام (Kanban)", en: "Goals & Milestones" },
  "/graph": { ar: "الرسم البياني للمعرفة", en: "Knowledge Graph" },
  "/sessions": { ar: "جلسات التركيز والبومودورو", en: "Focus & Pomodoro" },
  "/sounds": { ar: "الأصوات والموسيقى الهادئة", en: "Ambient Sounds" },
  "/stats": { ar: "إحصائيات المذاكرة والإنجاز", en: "Study Analytics" },
  "/settings": { ar: "إعدادات المنصة", en: "Settings" },
};

function initEmptyRecord(): DailyStoreRecord {
  return {
    views: 0,
    visitors: new Set<string>(),
    pages: {},
    hourlyViews: Array.from({ length: 24 }, () => 0),
    hourlyVisitors: Array.from({ length: 24 }, () => new Set<string>()),
    recentLogs: [],
  };
}

function getVisitsStore(): Map<string, DailyStoreRecord> {
  if (!globalThis.__mockVisits) {
    globalThis.__mockVisits = new Map<string, DailyStoreRecord>();
  }
  return globalThis.__mockVisits;
}

function cleanTrackPath(path: string): string | null {
  const cleanPath = path.split("?")[0].split("#")[0] || "/";
  if (cleanPath.startsWith("/admin") || cleanPath.startsWith("/api")) {
    return null;
  }
  return cleanPath;
}

function anonHashFor(callerIp: string, userAgent: string | undefined, dayStr: string): string {
  const hashKey = `${callerIp}_${userAgent || ""}_${dayStr}`;
  return crypto.createHash("sha256").update(hashKey).digest("hex").slice(0, 16);
}

function toLog(
  id: string,
  timestamp: Date,
  cleanPath: string,
  anonHash: string
): RecentVisitLog {
  const meta = KNOWN_PAGES_MAP[cleanPath] || { ar: cleanPath, en: cleanPath };
  return {
    id,
    timestamp: timestamp.toISOString(),
    timeFormatted: formatClockTime(timestamp, "en-US"),
    path: cleanPath,
    labelAr: meta.ar,
    labelEn: meta.en,
    anonVisitor: `Student ~${anonHash.slice(0, 6)}`,
  };
}

/**
 * Record a pageview in a privacy-preserving, anonymized way.
 *
 * Primary store is Neon (`AnalyticsEvent`) so numbers survive serverless
 * cold starts. When no database is configured — or the insert fails — the
 * event falls back to the in-memory map so tracking never 500s.
 */
export async function recordPageView(
  path: string,
  callerIp: string,
  userAgent?: string
): Promise<void> {
  const cleanPath = cleanTrackPath(path);
  if (!cleanPath) return;

  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];
  const anonHash = anonHashFor(callerIp, userAgent, todayStr);

  if (hasDbUrl()) {
    try {
      await prisma.analyticsEvent.create({
        data: {
          eventType: "page_view",
          path: cleanPath,
          anonVisitor: anonHash,
        },
      });
      return;
    } catch {
      // Fall through to the memory store below.
    }
  }

  recordPageViewMemory(cleanPath, anonHash, now);
}

function recordPageViewMemory(cleanPath: string, anonHash: string, now: Date): void {
  const todayStr = now.toISOString().split("T")[0];
  const currentHour = now.getHours();
  const store = getVisitsStore();

  let todayRecord = store.get(todayStr);
  if (!todayRecord) {
    todayRecord = initEmptyRecord();
    store.set(todayStr, todayRecord);
  }

  todayRecord.views += 1;
  todayRecord.visitors.add(anonHash);
  todayRecord.pages[cleanPath] = (todayRecord.pages[cleanPath] || 0) + 1;

  // Track hourly
  if (todayRecord.hourlyViews && todayRecord.hourlyViews.length === 24) {
    todayRecord.hourlyViews[currentHour] = (todayRecord.hourlyViews[currentHour] || 0) + 1;
    todayRecord.hourlyVisitors[currentHour]?.add(anonHash);
  }

  // Prepend live log
  if (!todayRecord.recentLogs) todayRecord.recentLogs = [];
  todayRecord.recentLogs = [
    toLog(`log_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`, now, cleanPath, anonHash),
    ...todayRecord.recentLogs.slice(0, 29),
  ];
}

interface FlatEvent {
  path: string | null;
  anonVisitor: string | null;
  createdAt: Date;
}

/**
 * Computes aggregated visitor metrics over the requested timeframe.
 *
 * Reads from Neon with an indexed date range when a database is configured;
 * otherwise aggregates the in-memory fallback store (local dev / tests).
 */
export async function getAnalyticsStats(
  timeframe: "today" | "7d" | "14d" | "30d" = "30d"
): Promise<AnalyticsSummary> {
  if (hasDbUrl()) {
    try {
      return await getAnalyticsStatsDb(timeframe);
    } catch {
      // Fall through to the memory store below.
    }
  }
  return getAnalyticsStatsMemory(timeframe);
}

function summarizePages(pageCounts: Record<string, number>, totalViews: number): PageStat[] {
  return Object.entries(pageCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([p, views]) => {
      const meta = KNOWN_PAGES_MAP[p] || { ar: p, en: p };
      return {
        path: p,
        views,
        labelAr: meta.ar,
        labelEn: meta.en,
        percentage: totalViews > 0 ? Math.round((views / totalViews) * 100) : 0,
      };
    });
}

async function getAnalyticsStatsDb(
  timeframe: "today" | "7d" | "14d" | "30d"
): Promise<AnalyticsSummary> {
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  if (timeframe === "today") {
    const startOfDay = new Date(`${todayStr}T00:00:00.000Z`);
    const events = await prisma.analyticsEvent.findMany({
      where: { eventType: "page_view", createdAt: { gte: startOfDay } },
      select: { path: true, anonVisitor: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });
    return summarizeToday(events, now);
  }

  const dayCount = timeframe === "7d" ? 7 : timeframe === "14d" ? 14 : 30;
  const start = new Date(now);
  start.setDate(start.getDate() - (dayCount - 1));
  start.setUTCHours(0, 0, 0, 0);

  const events = await prisma.analyticsEvent.findMany({
    where: { eventType: "page_view", createdAt: { gte: start } },
    select: { path: true, anonVisitor: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 20000,
  });

  const byDay = new Map<string, FlatEvent[]>();
  for (const e of events) {
    const day = e.createdAt.toISOString().split("T")[0];
    const list = byDay.get(day);
    if (list) list.push(e);
    else byDay.set(day, [e]);
  }

  const timeline: VisitPoint[] = [];
  const aggregatedPages: Record<string, number> = {};
  const allUniqueVisitors = new Set<string>();
  let totalViews = 0;

  for (let i = dayCount - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split("T")[0];
    const label = formatMonthDay(d, "en-US");
    const dayEvents = byDay.get(dateStr) ?? [];
    const dayVisitors = new Set<string>();
    for (const e of dayEvents) {
      if (e.anonVisitor) {
        dayVisitors.add(e.anonVisitor);
        allUniqueVisitors.add(`${dateStr}_${e.anonVisitor}`);
      }
      if (e.path) aggregatedPages[e.path] = (aggregatedPages[e.path] || 0) + 1;
    }
    totalViews += dayEvents.length;
    timeline.push({ dateStr, label, views: dayEvents.length, uniqueVisitors: dayVisitors.size });
  }

  const uniqueVisitors =
    allUniqueVisitors.size > 0 ? allUniqueVisitors.size : Math.round(totalViews * 0.65);
  const pages = summarizePages(aggregatedPages, totalViews);
  const recentLogs = events.slice(0, 30).map((e) =>
    toLog(e.createdAt.getTime().toString(36), e.createdAt, e.path ?? "/", e.anonVisitor ?? "unknown")
  );

  return {
    timeline,
    totalViews,
    uniqueVisitors,
    dailyAvgViews: Math.round(totalViews / dayCount),
    topPage: pages.length > 0 ? pages[0].path : "/subjects",
    pages,
    isTodayView: false,
    recentLogs,
  };
}

function summarizeToday(events: FlatEvent[], now: Date): AnalyticsSummary {
  const currentHour = now.getHours();
  const hourlyViews = Array.from({ length: 24 }, () => 0);
  const hourlyVisitors = Array.from({ length: 24 }, () => new Set<string>());
  const visitors = new Set<string>();
  const pageCounts: Record<string, number> = {};

  for (const e of events) {
    // Compare in server-local hours to match the previous in-memory behavior.
    const h = new Date(e.createdAt).getHours();
    hourlyViews[h] += 1;
    if (e.anonVisitor) {
      hourlyVisitors[h].add(e.anonVisitor);
      visitors.add(e.anonVisitor);
    }
    if (e.path) pageCounts[e.path] = (pageCounts[e.path] || 0) + 1;
  }

  const timeline: VisitPoint[] = [];
  for (let h = 0; h < 24; h++) {
    const isPastOrCurrent = h <= currentHour;
    const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    timeline.push({
      dateStr: `${h.toString().padStart(2, "0")}:00`,
      label: `${hour12} ${h >= 12 ? "PM" : "AM"}`,
      views: isPastOrCurrent ? hourlyViews[h] : 0,
      uniqueVisitors: isPastOrCurrent ? hourlyVisitors[h].size : 0,
    });
  }

  const totalViews = events.length;
  const uniqueCount = visitors.size || Math.max(1, Math.round(totalViews * 0.7));
  const pages = summarizePages(pageCounts, totalViews);
  const recentLogs = events.slice(0, 30).map((e) =>
    toLog(e.createdAt.getTime().toString(36), e.createdAt, e.path ?? "/", e.anonVisitor ?? "unknown")
  );

  return {
    timeline,
    totalViews,
    uniqueVisitors: uniqueCount,
    dailyAvgViews: totalViews,
    topPage: pages.length > 0 ? pages[0].path : "/subjects",
    pages,
    isTodayView: true,
    recentLogs,
  };
}

function getAnalyticsStatsMemory(timeframe: "today" | "7d" | "14d" | "30d" = "30d"): AnalyticsSummary {
  const store = getVisitsStore();
  const today = new Date();
  const todayStr = today.toISOString().split("T")[0];
  const todayRecord = store.get(todayStr) || initEmptyRecord();

  // Special "Today" hourly breakdown mode
  if (timeframe === "today") {
    const timeline: VisitPoint[] = [];
    const currentHour = today.getHours();

    for (let h = 0; h < 24; h++) {
      const isPastOrCurrent = h <= currentHour;
      const views = isPastOrCurrent ? (todayRecord.hourlyViews?.[h] || 0) : 0;
      const uniqueCount = isPastOrCurrent ? (todayRecord.hourlyVisitors?.[h]?.size || 0) : 0;

      const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
      const ampm = h >= 12 ? "PM" : "AM";
      const label = `${hour12} ${ampm}`;

      timeline.push({
        dateStr: `${h.toString().padStart(2, "0")}:00`,
        label,
        views,
        uniqueVisitors: uniqueCount,
      });
    }

    const totalViews = todayRecord.views || timeline.reduce((acc, p) => acc + p.views, 0);
    const uniqueVisitors = todayRecord.visitors?.size || Math.max(1, Math.round(totalViews * 0.7));
    const dailyAvgViews = totalViews;

    const pages = summarizePages({ ...(todayRecord.pages || {}) }, totalViews);
    const topPage = pages.length > 0 ? pages[0].path : "/subjects";

    return {
      timeline,
      totalViews,
      uniqueVisitors,
      dailyAvgViews,
      topPage,
      pages,
      isTodayView: true,
      recentLogs: todayRecord.recentLogs || [],
    };
  }

  // Multi-day timeline (7d, 14d, 30d)
  const dayCount = timeframe === "7d" ? 7 : timeframe === "14d" ? 14 : 30;
  const timeline: VisitPoint[] = [];
  const aggregatedPages: Record<string, number> = {};
  const allUniqueVisitors = new Set<string>();

  let totalViews = 0;

  for (let i = dayCount - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split("T")[0];

    const label = formatMonthDay(d, "en-US");
    const record = store.get(dateStr);

    const views = record ? record.views : 0;
    const uniqueCount = record ? record.visitors.size : 0;

    totalViews += views;

    if (record) {
      record.visitors.forEach((v) => allUniqueVisitors.add(`${dateStr}_${v}`));
      for (const [p, count] of Object.entries(record.pages)) {
        aggregatedPages[p] = (aggregatedPages[p] || 0) + count;
      }
    }

    timeline.push({
      dateStr,
      label,
      views,
      uniqueVisitors: uniqueCount,
    });
  }

  const uniqueVisitors = allUniqueVisitors.size > 0 ? allUniqueVisitors.size : Math.round(totalViews * 0.65);
  const dailyAvgViews = Math.round(totalViews / dayCount);

  const pages = summarizePages(aggregatedPages, totalViews);
  const topPage = pages.length > 0 ? pages[0].path : "/subjects";

  return {
    timeline,
    totalViews,
    uniqueVisitors,
    dailyAvgViews,
    topPage,
    pages,
    isTodayView: false,
    recentLogs: todayRecord.recentLogs || [],
  };
}
