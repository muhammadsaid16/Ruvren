"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Lock, Mail, ArrowRight, Globe } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { showToast } from "@/components/toast";
import { useAppStore } from "@/lib/store";

export default function AdminLoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const from = searchParams.get("from") || "/admin";
  const lang = useAppStore((s) => s.lang);
  const setLang = useAppStore((s) => s.setLang);
  const isAr = lang === "ar";

  const [email, setEmail] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);

    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, secretKey }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || (isAr ? "غير مصرح لك بالدخول" : "Unauthorized access"), "danger");
        return;
      }

      showToast(isAr ? "🎉 مرحباً بك في لوحة تحكم Ruvren" : "🎉 Welcome to Ruvren Admin Console", "success");
      router.push(from);
      router.refresh();
    } catch {
      showToast(isAr ? "حدث خطأ في الاتصال بالخادم" : "Network error connecting to server", "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-bg text-fg" dir={isAr ? "rtl" : "ltr"}>
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface/40 p-6 shadow-2xl backdrop-blur-md relative">
        <div className="absolute top-4 end-4">
          <button
            type="button"
            onClick={() => setLang(isAr ? "en" : "ar")}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg/70 px-2 py-1 text-[11px] font-semibold text-muted-fg hover:text-fg transition-colors"
          >
            <Globe size={12} />
            <span>{isAr ? "English" : "العربية"}</span>
          </button>
        </div>

        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary border border-primary/20 mb-3 shadow-sm">
            <ShieldCheck size={28} />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-fg">
            {isAr ? "بوابة الإدارة المركزية · Ruvren Admin" : "Admin Central Portal · Ruvren Admin"}
          </h1>
          <p className="text-xs text-muted-fg mt-1">
            {isAr
              ? "منطقة محمية لإدارة الاشتراكات والطلبات والإعلانات"
              : "Protected area for managing subscriptions, orders, and ads"}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-fg flex items-center gap-1.5">
              <Mail size={13} className="text-primary" />
              <span>{isAr ? "البريد الإلكتروني المعتمد للمشرف:" : "Authorized Admin Email:"}</span>
            </label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@ruvren.com"
              required
              className="h-10 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-fg flex items-center gap-1.5">
              <Lock size={13} className="text-primary" />
              <span>{isAr ? "كلمة مرور المشرف السرية (Admin Password):" : "Admin Secret Password:"}</span>
            </label>
            <Input
              type="password"
              value={secretKey}
              onChange={(e) => setSecretKey(e.target.value)}
              placeholder="••••••••••••••••••••••••••••••••"
              required
              className="h-10 text-xs font-mono"
            />
          </div>

          <Button type="submit" disabled={busy} className="w-full h-10 font-bold gap-2 mt-2">
            <span>{busy ? (isAr ? "جاري التحقق..." : "Verifying...") : (isAr ? "تسجيل الدخول إلى الإدارة" : "Sign In to Admin")}</span>
            <ArrowRight size={15} />
          </Button>
        </form>

        <div className="mt-6 border-t border-border pt-4 text-center">
          <Link
            href="/"
            className="text-xs text-muted-fg hover:text-primary transition-colors inline-flex items-center gap-1"
          >
            {isAr ? "← العودة إلى تطبيق Ruvren" : "← Back to Ruvren App"}
          </Link>
        </div>
      </div>
    </div>
  );
}
