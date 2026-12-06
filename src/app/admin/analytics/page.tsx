"use client";

import { TrafficCurveChart } from "@/components/admin/traffic-curve-chart";
import { useAppStore } from "@/lib/store";

export default function AdminAnalyticsPage() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-fg">
          {isAr ? "تحليلات حركة المرور والزيارات 📈" : "Traffic & Visitor Analytics 📈"}
        </h1>
        <p className="text-xs text-muted-fg mt-1">
          {isAr
            ? "متابعة دقيقة لنمو الموقع، إجمالي المشاهدات اليومية، والصفحات الأكثر جذباً للطلاب."
            : "Detailed insights into platform growth, daily pageviews, and most engaging study tools."}
        </p>
      </div>

      <TrafficCurveChart />
    </div>
  );
}
