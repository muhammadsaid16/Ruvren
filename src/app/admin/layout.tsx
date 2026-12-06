"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  LogOut,
  ExternalLink,
  ShieldAlert,
  LineChart,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

import { useAppStore } from "@/lib/store";

const adminNav = [
  { href: "/admin", labelAr: "نظرة عامة (Overview)", labelEn: "Overview", icon: LayoutDashboard },
  { href: "/admin/analytics", labelAr: "نشاط وزيارات الطلاب (Traffic & Activity)", labelEn: "Traffic & Activity", icon: LineChart },
  { href: "/admin/users", labelAr: "الطلاب والمستخدمين (Users)", labelEn: "Users", icon: Users },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const lang = useAppStore((s) => s.lang);
  const setLang = useAppStore((s) => s.setLang);
  const isAr = lang === "ar";

  // If on login page, don't show admin header/nav
  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  const handleLogout = async () => {
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
      router.push("/admin/login");
      router.refresh();
    } catch {
      router.push("/admin/login");
    }
  };

  return (
    <div className="min-h-screen bg-bg text-fg flex flex-col" dir={isAr ? "rtl" : "ltr"}>
      {/* Top Admin Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface/80 backdrop-blur-md px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/20 text-primary border border-primary/30">
              <ShieldAlert size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-fg tracking-wide">Ruvren Admin Console</span>
                <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[9px] font-bold text-primary">
                  V2.0 LIVE
                </span>
              </div>
              <p className="text-[10px] text-muted-fg">
                {isAr ? "لوحة التحكم المركزية للمشرفين" : "Central Administrator Console"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setLang(isAr ? "en" : "ar")}
              className="rounded-lg border border-border bg-bg/60 px-2.5 py-1.5 text-xs font-semibold text-muted-fg hover:border-primary/50 hover:text-fg transition-colors"
              title="Toggle Language"
            >
              {isAr ? "English" : "العربية"}
            </button>

            <Link
              href="/"
              target="_blank"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg/60 px-3 py-1.5 text-xs font-semibold text-muted-fg hover:border-primary/50 hover:text-fg transition-colors"
            >
              <span>{isAr ? "فتح التطبيق" : "Open App"}</span>
              <ExternalLink size={12} />
            </Link>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 hover:bg-red-500/20 transition-colors"
            >
              <LogOut size={13} />
              <span>{isAr ? "تسجيل خروج" : "Logout"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Sub-nav tabs */}
      <nav className="border-b border-border bg-surface/40 px-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto py-2">
          {adminNav.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap",
                  isActive
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-muted-fg hover:bg-surface-hover hover:text-fg"
                )}
              >
                <Icon size={15} />
                <span>{isAr ? item.labelAr : item.labelEn}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">
        {children}
      </main>
    </div>
  );
}
