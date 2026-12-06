"use client";

import { useState, useCallback } from "react";
import { useUserAuth } from "@/hooks/useUserAuth";
import { useAppStore } from "@/lib/store";
import { showToast } from "@/components/toast";
import { Button } from "@/components/ui";
import {
  Check,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

export function ProfileEditorCard() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const { user, isLoggedIn, logout, refreshUser, openAuthModal } = useUserAuth();

  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleManualRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refreshUser();
      showToast(isAr ? "تم تحديث بيانات الحساب" : "Account details refreshed");
    } catch {
      showToast(isAr ? "تعذر التحديث الآن" : "Could not refresh");
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshUser, isAr]);

  return (
    <section className="mb-8">
      <div className="rounded-2xl border border-border bg-surface p-5 md:p-6 shadow-sm transition-all">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          {/* User / Account Info */}
          <div className="flex items-start md:items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border shrink-0 bg-primary/10 text-primary border-primary/20 overflow-hidden">
              {isLoggedIn && user?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl}
                  alt={user.fullName || user.email}
                  className="h-full w-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : isLoggedIn && user?.fullName ? (
                <span className="font-bold text-lg">{user.fullName[0].toUpperCase()}</span>
              ) : (
                <ShieldCheck size={24} />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-fg">
                  {isLoggedIn && user
                    ? user.fullName || user.email
                    : isAr
                      ? "حساب الطالب"
                      : "Student Account"}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-500">
                  <Check size={10} />
                  <span>{isAr ? "مجاني بالكامل (100% Free)" : "100% Free Access"}</span>
                </span>
                {isLoggedIn ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 border border-primary/30 px-2 py-0.5 text-[10px] font-bold text-primary">
                    <Check size={10} />
                    <span>{isAr ? "حساب سحابي متصل" : "Connected Account"}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-muted-fg border border-border">
                    {isAr ? "وضع الزائر (حساب محلي)" : "Guest Mode (Local)"}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-fg mt-1">
                {isLoggedIn && user
                  ? isAr
                    ? `البريد الإلكتروني: ${user.email} · حسابك متصل ومزامَن سحابياً.`
                    : `Email: ${user.email} · Account connected and synced.`
                  : isAr
                    ? "بياناتك وبطاقاتك وملاحظاتك محفوظة محلياً على جهازك ومجانية 100%."
                    : "Your flashcards and data are saved 100% locally and completely free."}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {isLoggedIn ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleManualRefresh}
                  disabled={isRefreshing}
                  title={isAr ? "تحديث حالة الحساب" : "Refresh status"}
                  className="h-9 px-3 text-xs gap-1.5 font-bold"
                >
                  <RefreshCw size={13} className={isRefreshing ? "animate-spin text-primary" : ""} />
                  <span>{isAr ? "تحديث" : "Refresh"}</span>
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={logout}
                  className="h-9 px-3 text-xs gap-1.5 font-bold"
                >
                  <LogOut size={13} />
                  <span>{isAr ? "تسجيل الخروج" : "Log Out"}</span>
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => openAuthModal("login")}
                className="h-9 px-4 text-xs gap-1.5 font-bold shadow-sm"
              >
                <LogIn size={14} />
                <span>{isAr ? "تسجيل الدخول / ربط حساب Google" : "Sign In / Connect Google"}</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
