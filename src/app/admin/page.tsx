"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  Eye,
  TrendingUp,
  Sparkles,
  ArrowRight,
  Activity,
  LineChart,
  GraduationCap,
} from "lucide-react";
import { TrafficCurveChart } from "@/components/admin/traffic-curve-chart";
import { AnalyticsSummary } from "@/lib/analytics";
import { useAppStore } from "@/lib/store";

export default function AdminOverviewPage() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [usersCount, setUsersCount] = useState<number>(0);

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/analytics?timeframe=today").then((res) => (res.ok ? res.json() : null)),
      fetch("/api/admin/users").then((res) => (res.ok ? res.json() : { users: [] })),
    ])
      .then(([analyticsData, usersData]) => {
        if (analyticsData?.ok) {
          setAnalytics(analyticsData);
        }
        if (usersData?.ok && Array.isArray(usersData.users)) {
          setUsersCount(usersData.users.length);
        }
      })
      .catch(() => {});
  }, []);

  const todayViews = analytics?.totalViews ?? 0;
  const todayVisitors = analytics?.uniqueVisitors ?? 0;
  const peakHourlyViews = Math.max(...(analytics?.timeline?.map((t) => t.views) || [0]), 0);
  const topFeature = analytics?.pages?.[0];

  return (
    <div className="space-y-8">
      {/* Welcome & Live Activity Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-border bg-gradient-to-r from-surface/60 via-bg to-surface/60 p-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-fg">
              {isAr ? "نشاط وتفاعل الطلاب في المنصة 📊" : "Student Activity & Platform Engagement 📊"}
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400 animate-pulse">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>{isAr ? "مباشر" : "LIVE"}</span>
            </span>
          </div>
          <p className="text-xs text-muted-fg mt-1">
            {isAr
              ? "متابعة حية ومباشرة لجلسات مذاكرة الطلاب، عدد الدارسين النشطين يومياً، والميزات الأكثر استخداماً."
              : "Live telemetry tracking student study sessions, daily active learners, and top learning tools."}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/admin/analytics"
            className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary hover:bg-primary/20 transition-all"
          >
            <LineChart size={14} />
            <span>{isAr ? "تقرير الزيارات الكامل" : "Full Traffic Report"}</span>
          </Link>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs font-bold text-fg hover:border-primary/50 transition-all"
          >
            <Users size={14} />
            <span>{isAr ? "دليل الطلاب" : "Users Directory"}</span>
          </Link>
        </div>
      </div>

      {/* KPI Activity Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Today's Views */}
        <div className="rounded-2xl border border-border bg-surface/40 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-fg uppercase tracking-wider">
              {isAr ? "مشاهدات ونشاط اليوم" : "Today's Study Views"}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
              <Eye size={16} />
            </div>
          </div>
          <div className="mt-3">
            <span className="font-mono text-2xl font-black text-fg">
              {todayViews.toLocaleString()}
            </span>
            <span className="block text-[10px] text-muted-fg mt-0.5">
              {isAr ? "إجمالي زيارات صفحات المذاكرة اليوم" : "Total study page loads today"}
            </span>
          </div>
        </div>

        {/* Active Students Today */}
        <div className="rounded-2xl border border-border bg-surface/40 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-fg uppercase tracking-wider">
              {isAr ? "الطلاب النشطين اليوم" : "Active Learners Today"}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/15 text-purple-400">
              <Users size={16} />
            </div>
          </div>
          <div className="mt-3">
            <span className="font-mono text-2xl font-black text-fg">
              {todayVisitors.toLocaleString()}
            </span>
            <span className="block text-[10px] text-muted-fg mt-0.5">
              {isAr ? "طلاب مميزين تفاعلوا مع الموقع اليوم" : "Unique learners active today"}
            </span>
          </div>
        </div>

        {/* Peak Hourly Activity */}
        <div className="rounded-2xl border border-border bg-surface/40 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-fg uppercase tracking-wider">
              {isAr ? "ساعة الذروة اليومية" : "Peak Hourly Pulse"}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="mt-3">
            <span className="font-mono text-2xl font-black text-emerald-400">
              {peakHourlyViews.toLocaleString()}
              <span className="text-xs font-normal text-muted-fg ms-1">
                {isAr ? "مشاهدة / س" : "views / hr"}
              </span>
            </span>
            <span className="block text-[10px] text-muted-fg mt-0.5">
              {isAr ? "أعلى ساعة تفاعلاً وإقبالاً للطلاب اليوم" : "Highest active hour today"}
            </span>
          </div>
        </div>

        {/* Top Feature */}
        <div className="rounded-2xl border border-border bg-surface/40 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-fg uppercase tracking-wider">
              {isAr ? "الميزة الأكثر استخداماً" : "Top Study Feature"}
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Sparkles size={16} />
            </div>
          </div>
          <div className="mt-3">
            <span className="font-mono text-base sm:text-lg font-bold text-amber-300 block truncate">
              {topFeature ? (isAr ? topFeature.labelAr : topFeature.labelEn) : (isAr ? "المراجعة الذكية" : "Smart Review")}
            </span>
            <span className="block text-[10px] text-muted-fg mt-0.5 truncate">
              {topFeature
                ? `${topFeature.percentage}% ${isAr ? "من إجمالي استخدام الموقع" : "of total platform usage"}`
                : (isAr ? "الميزة الأكثر إقبالاً" : "Top student engagement")}
            </span>
          </div>
        </div>
      </div>

      {/* Main Interactive Activity Chart */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-400">
              <Activity size={16} />
            </div>
            <h2 className="text-sm font-bold text-fg">
              {isAr ? "منحنى حركة ونشاط الطلاب التفاعلي" : "Interactive Student Traffic & Activity Curve"}
            </h2>
          </div>
          <span className="text-[11px] text-muted-fg hidden sm:inline-block">
            {isAr ? "تتبع حي للمشاهدات وساعات الذروة" : "Live Pulse & Hourly Engagement"}
          </span>
        </div>

        <TrafficCurveChart />
      </div>

      {/* Quick Navigation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          href="/admin/users"
          className="group rounded-2xl border border-border bg-surface/30 p-5 hover:border-primary/50 hover:bg-surface/60 transition-all flex items-center justify-between"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm">
              <GraduationCap size={18} />
              <span>{isAr ? "دليل وحسابات الطلاب (Users Directory)" : "Student Accounts & Directory"}</span>
            </div>
            <p className="text-xs text-muted-fg">
              {isAr
                ? `استعراض ${usersCount > 0 ? usersCount : "كافة"} الطلاب المسجلين والتحقق من حساباتهم ونشاطهم.`
                : `Manage ${usersCount > 0 ? usersCount : "all"} registered students and accounts.`}
            </p>
          </div>
          <ArrowRight size={18} className="text-muted-fg group-hover:text-cyan-400 group-hover:translate-x-1 transition-all" />
        </Link>

        <Link
          href="/admin/analytics"
          className="group rounded-2xl border border-border bg-surface/30 p-5 hover:border-primary/50 hover:bg-surface/60 transition-all flex items-center justify-between"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-purple-400 font-bold text-sm">
              <LineChart size={18} />
              <span>{isAr ? "التحليلات التفصيلية لحركة الزيارات (Deep Analytics)" : "Detailed Platform Analytics"}</span>
            </div>
            <p className="text-xs text-muted-fg">
              {isAr
                ? "إحصائيات موسعة على مدار 7، 14، و30 يوماً وتوزيع زيارات أدوات الاستذكار."
                : "Comprehensive historical traffic metrics and feature distribution breakdown."}
            </p>
          </div>
          <ArrowRight size={18} className="text-muted-fg group-hover:text-purple-400 group-hover:translate-x-1 transition-all" />
        </Link>
      </div>
    </div>
  );
}
