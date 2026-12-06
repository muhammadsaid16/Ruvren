"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDayMonthYear } from "@/lib/format";
import {
  Users,
  Search,
  Crown,
  ShieldAlert,
  ShieldCheck,
  UserX,
  UserCheck,
  RefreshCw,
  Sparkles,
  Calendar,
  X,
  Trash2,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import { showToast } from "@/components/toast";
import { AdminUser } from "@/lib/admin-data";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export default function AdminUsersPage() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "pro" | "free" | "banned">("all");
  const [search, setSearch] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Upgrade Modal State
  const [selectedUserForUpgrade, setSelectedUserForUpgrade] = useState<AdminUser | null>(null);
  const [upgradePlan, setUpgradePlan] = useState<"monthly" | "semester" | "annual">("semester");
  const [customDays, setCustomDays] = useState<number>(150);

  const [modalOpenedAt, setModalOpenedAt] = useState<number>(0);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set("q", search.trim());
        if (filter !== "all") params.set("filter", filter);

        const res = await fetch(`/api/admin/users?${params.toString()}`);
        const data = await res.json();
        if (!ignore && data.ok) {
          setUsers(data.users || []);
        }
      } catch {
        if (!ignore) {
          showToast(isAr ? "فشل في تحميل قائمة المستخدمين" : "Failed to load users list", "danger");
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    })();
    return () => {
      ignore = true;
    };
  }, [filter, isAr, search, refreshKey]);

  const upgradeExpiryDate = useMemo(() => {
    if (!modalOpenedAt) return "";
    return formatDayMonthYear(modalOpenedAt + customDays * 86400000, "en-US");
  }, [modalOpenedAt, customDays]);

  const refreshUsers = useCallback(() => {
    setLoading(true);
    setRefreshKey((k) => k + 1);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    refreshUsers();
  };

  const handleToggleBan = async (user: AdminUser) => {
    const nextBanStatus = !user.isBanned;
    setProcessingId(user.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          action: nextBanStatus ? "ban" : "unban",
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showToast(
          nextBanStatus
            ? (isAr ? `🚫 تم حظر المستخدم ${user.fullName} بنجاح` : `🚫 User ${user.fullName} banned successfully`)
            : (isAr ? `🟢 تم فك الحظر عن ${user.fullName}` : `🟢 User ${user.fullName} unbanned`),
          nextBanStatus ? "danger" : "success"
        );
        refreshUsers();
      } else {
        showToast(data.error || (isAr ? "تعذر تعديل حالة الحظر" : "Failed to update ban status"), "danger");
      }
    } catch {
      showToast(isAr ? "حدث خطأ أثناء الاتصال بالسيرفر" : "Network error occurred", "danger");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRevokePro = async (user: AdminUser) => {
    if (!confirm(isAr ? `هل أنت متأكد من إلغاء باقة Pro لـ ${user.fullName}؟` : `Are you sure you want to revoke Pro from ${user.fullName}?`)) {
      return;
    }

    setProcessingId(user.id);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          action: "revoke",
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showToast(
          isAr ? `تم إلغاء تفعيل Pro وتحويل ${user.fullName} للباقة المجانية` : `Pro revoked for ${user.fullName}`,
          "info"
        );
        refreshUsers();
      } else {
        showToast(data.error || (isAr ? "تعذر إلغاء الاشتراك" : "Failed to revoke Pro"), "danger");
      }
    } catch {
      showToast(isAr ? "حدث خطأ أثناء تعديل الاشتراك" : "Network error", "danger");
    } finally {
      setProcessingId(null);
    }
  };

  const handleDeleteUser = async (user: AdminUser) => {
    if (
      !confirm(
        isAr
          ? `هل أنت متأكد من حذف حساب ${user.fullName} (${user.email}) نهائياً؟`
          : `Are you sure you want to permanently delete account for ${user.fullName} (${user.email})?`
      )
    ) {
      return;
    }

    setProcessingId(user.id);
    try {
      const res = await fetch(`/api/admin/users?userId=${encodeURIComponent(user.id)}&email=${encodeURIComponent(user.email)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showToast(
          isAr ? `🗑️ تم حذف حساب ${user.fullName} بنجاح` : `🗑️ User ${user.fullName} deleted successfully`,
          "success"
        );
        refreshUsers();
      } else {
        showToast(data.error || (isAr ? "تعذر حذف الحساب" : "Failed to delete user"), "danger");
      }
    } catch {
      showToast(isAr ? "حدث خطأ أثناء الاتصال بالسيرفر" : "Network error occurred", "danger");
    } finally {
      setProcessingId(null);
    }
  };

  const handleConfirmUpgrade = async () => {
    if (!selectedUserForUpgrade) return;
    setProcessingId(selectedUserForUpgrade.id);

    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserForUpgrade.id,
          email: selectedUserForUpgrade.email,
          action: "upgrade",
          planId: upgradePlan,
          durationDays: customDays,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showToast(
          isAr
            ? `🎉 تم ترقية ${selectedUserForUpgrade.fullName} لباقة Pro (${customDays} يوم) بنجاح!`
            : `🎉 ${selectedUserForUpgrade.fullName} upgraded to Pro (${customDays} days)!`,
          "success"
        );
        setSelectedUserForUpgrade(null);
        refreshUsers();
      } else {
        showToast(data.error || (isAr ? "تعذر ترقية الحساب" : "Failed to upgrade user"), "danger");
      }
    } catch {
      showToast(isAr ? "حدث خطأ أثناء الترقية" : "Network error during upgrade", "danger");
    } finally {
      setProcessingId(null);
    }
  };

  // Stats Counters
  const totalCount = users.length;
  const proCount = users.filter((u) => u.isPro).length;
  const freeCount = users.filter((u) => !u.isPro).length;
  const bannedCount = users.filter((u) => u.isBanned).length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg flex items-center gap-2">
            <span>{isAr ? "إدارة وبحث المستخدمين والطلاب" : "Student Accounts & User Management"}</span>
            <span className="rounded-md bg-primary/10 text-primary px-2 py-0.5 text-xs font-bold font-mono">
              {users.length} {isAr ? "حساب" : "Users"}
            </span>
          </h1>
          <p className="text-xs text-muted-fg mt-1">
            {isAr
              ? "البحث في حسابات الطلاب، تفعيل وترقية باقات Pro، حظر الحسابات المخالفة ومتابعة الاستهلاك."
              : "Search student accounts, grant VIP Pro subscriptions, ban abusers, and inspect usage."}
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={refreshUsers}
          disabled={loading}
          className="gap-2 self-start sm:self-auto"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          <span>{isAr ? "تحديث القائمة" : "Refresh"}</span>
        </Button>
      </div>

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div
          onClick={() => setFilter("all")}
          className={cn(
            "rounded-xl border p-3 cursor-pointer transition-all",
            filter === "all"
              ? "border-primary bg-primary/10 shadow-xs"
              : "border-border bg-surface/30 hover:bg-surface/50"
          )}
        >
          <div className="flex items-center justify-between text-xs text-muted-fg mb-1">
            <span className="font-semibold">{isAr ? "إجمالي المستخدمين" : "All Users"}</span>
            <Users size={14} className="text-primary" />
          </div>
          <div className="font-mono text-xl font-black text-fg">{totalCount}</div>
        </div>

        <div
          onClick={() => setFilter("pro")}
          className={cn(
            "rounded-xl border p-3 cursor-pointer transition-all",
            filter === "pro"
              ? "border-amber-500 bg-amber-500/10 shadow-xs"
              : "border-border bg-surface/30 hover:bg-surface/50"
          )}
        >
          <div className="flex items-center justify-between text-xs text-muted-fg mb-1">
            <span className="font-semibold">{isAr ? "مشتركو Pro" : "Pro VIPs"}</span>
            <Crown size={14} className="text-amber-400" />
          </div>
          <div className="font-mono text-xl font-black text-amber-400">{proCount}</div>
        </div>

        <div
          onClick={() => setFilter("free")}
          className={cn(
            "rounded-xl border p-3 cursor-pointer transition-all",
            filter === "free"
              ? "border-blue-500 bg-blue-500/10 shadow-xs"
              : "border-border bg-surface/30 hover:bg-surface/50"
          )}
        >
          <div className="flex items-center justify-between text-xs text-muted-fg mb-1">
            <span className="font-semibold">{isAr ? "حسابات مجانية" : "Free Tier"}</span>
            <Sparkles size={14} className="text-blue-400" />
          </div>
          <div className="font-mono text-xl font-black text-blue-400">{freeCount}</div>
        </div>

        <div
          onClick={() => setFilter("banned")}
          className={cn(
            "rounded-xl border p-3 cursor-pointer transition-all",
            filter === "banned"
              ? "border-red-500 bg-red-500/10 shadow-xs"
              : "border-border bg-surface/30 hover:bg-surface/50"
          )}
        >
          <div className="flex items-center justify-between text-xs text-muted-fg mb-1">
            <span className="font-semibold">{isAr ? "حسابات محظورة" : "Banned"}</span>
            <ShieldAlert size={14} className="text-red-400" />
          </div>
          <div className="font-mono text-xl font-black text-red-400">{bannedCount}</div>
        </div>
      </div>

      {/* Search & Filter Header Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 w-full">
          <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-fg" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isAr
                ? "ابحث بالاسم، البريد الإلكتروني، أو المعرف..."
                : "Search by student name, email, or user ID..."
            }
            className="ps-9 pe-16 w-full text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                refreshUsers();
              }}
              className="absolute end-10 top-1/2 -translate-y-1/2 text-muted-fg hover:text-fg p-1"
            >
              <X size={13} />
            </button>
          )}
          <button
            type="submit"
            className="absolute end-2 top-1/2 -translate-y-1/2 rounded bg-primary px-2 py-1 text-[11px] font-bold text-on-primary hover:bg-primary/90"
          >
            {isAr ? "بحث" : "Go"}
          </button>
        </form>

        {/* Filters buttons */}
        <div className="flex items-center gap-1 bg-surface/60 border border-border p-1 rounded-xl text-xs w-full sm:w-auto overflow-x-auto">
          {[
            { id: "all", labelAr: "الكل", labelEn: "All" },
            { id: "pro", labelAr: "مشتركو Pro", labelEn: "Pro" },
            { id: "free", labelAr: "مجاني", labelEn: "Free" },
            { id: "banned", labelAr: "المحظورين", labelEn: "Banned" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id as "all" | "pro" | "free" | "banned")}
              className={cn(
                "rounded-lg px-3 py-1.5 font-bold transition-all whitespace-nowrap",
                filter === tab.id
                  ? "bg-primary text-on-primary shadow-xs"
                  : "text-muted-fg hover:text-fg"
              )}
            >
              {isAr ? tab.labelAr : tab.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="rounded-2xl border border-border bg-surface/30 overflow-hidden shadow-xs">
        {loading ? (
          <div className="py-16 text-center text-xs text-muted-fg flex flex-col items-center gap-2">
            <RefreshCw size={18} className="animate-spin text-primary" />
            <span>{isAr ? "جاري تحميل بيانات المستخدمين..." : "Loading user accounts..."}</span>
          </div>
        ) : users.length === 0 ? (
          <div className="py-16 text-center text-xs text-muted-fg flex flex-col items-center gap-2">
            <Users size={24} className="text-muted-fg/60" />
            <span className="font-semibold text-fg">
              {isAr ? "لم يتم العثور على أي مستخدمين مطابقة" : "No matching users found"}
            </span>
            <span className="text-[11px]">
              {isAr ? "جرب تغيير مصطلح البحث أو خيارات التصفية" : "Try adjusting your search query or filters"}
            </span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-border/80 bg-surface/60 text-muted-fg">
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "الطالب / المستخدم" : "Student / User"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "حالة الاشتراك (Pro)" : "Pro Status"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "حالة الحساب" : "Account State"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "استخدام الذكاء الاصطناعي" : "AI Usage"}</th>
                  <th className="py-3 px-4 text-start font-bold">{isAr ? "تاريخ التسجيل" : "Joined"}</th>
                  <th className="py-3 px-4 text-end font-bold">{isAr ? "الإجراءات والتحكم" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {users.map((user) => {
                  const isProcessing = processingId === user.id;

                  return (
                    <tr
                      key={`${user.id}-${user.email}`}
                      className={cn(
                        "hover:bg-surface-hover/40 transition-colors",
                        user.isBanned && "bg-red-500/5 opacity-80"
                      )}
                    >
                      {/* Name & Email */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              "flex h-9 w-9 items-center justify-center rounded-xl font-bold text-xs uppercase shrink-0 border",
                              user.isPro
                                ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                : user.isBanned
                                ? "bg-red-500/15 text-red-400 border-red-500/30"
                                : "bg-primary/10 text-primary border-primary/20"
                            )}
                          >
                            {user.fullName.slice(0, 2)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-fg flex items-center gap-1.5 truncate">
                              <span>{user.fullName}</span>
                              {user.isPro && (
                                <Crown size={12} className="text-amber-400 fill-amber-400 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-muted-fg font-mono truncate">{user.email}</div>
                            <div className="text-[9px] text-muted-fg/70 font-mono">ID: {user.id}</div>
                          </div>
                        </div>
                      </td>

                      {/* Pro Status */}
                      <td className="py-3.5 px-4">
                        {user.isPro ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                              <Crown size={11} />
                              <span className="uppercase">{user.proPlan || "PRO"}</span>
                            </span>
                            {user.proExpiresAt && (
                              <div className="text-[10px] text-muted-fg font-mono flex items-center gap-1">
                                <Calendar size={10} className="text-amber-400/80" />
                                <span>
                                  {isAr ? "ينتهي:" : "Exp:"}{" "}
                                  {formatDayMonthYear(user.proExpiresAt, "en-US")}
                                </span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-[10px] font-semibold text-muted-fg border border-border">
                            {isAr ? "مجاني (Free)" : "Free Tier"}
                          </span>
                        )}
                      </td>

                      {/* Account State (Banned / Active) */}
                      <td className="py-3.5 px-4">
                        {user.isBanned ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/30 px-2 py-0.5 text-[10px] font-bold text-red-400">
                            <ShieldAlert size={11} />
                            <span>{isAr ? "محظور 🚫" : "Banned"}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                            <ShieldCheck size={11} />
                            <span>{isAr ? "نشط ومفعل" : "Active"}</span>
                          </span>
                        )}
                      </td>

                      {/* AI Usage */}
                      <td className="py-3.5 px-4 font-mono">
                        <div className="flex items-center gap-1.5 text-fg font-semibold">
                          <Sparkles size={12} className="text-purple-400" />
                          <span>{user.dailyAiCount}</span>
                          <span className="text-[10px] text-muted-fg font-normal">
                            {isAr ? "/ 30 يومياً" : "/ 30 daily"}
                          </span>
                        </div>
                      </td>

                      {/* Registration Date */}
                      <td className="py-3.5 px-4 text-muted-fg font-mono text-[11px]">
                        {formatDayMonthYear(user.createdAt, "en-US")}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          {/* Upgrade / Extend Button */}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setSelectedUserForUpgrade(user);
                              setModalOpenedAt(Date.now());
                              setUpgradePlan("semester");
                              setCustomDays(150);
                            }}
                            disabled={isProcessing}
                            className="text-xs h-7 px-2.5 text-amber-400 border-amber-500/30 hover:bg-amber-500/10 gap-1"
                            title={isAr ? "ترقية أو تمديد باقة Pro" : "Upgrade or extend Pro"}
                          >
                            <Crown size={12} />
                            <span>{user.isPro ? (isAr ? "تمديد Pro" : "Extend") : (isAr ? "ترقية Pro" : "Upgrade")}</span>
                          </Button>

                          {/* Revoke Pro Button (if user is pro) */}
                          {user.isPro && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleRevokePro(user)}
                              disabled={isProcessing}
                              className="text-xs h-7 px-2 text-muted-fg hover:text-red-400 hover:border-red-500/30"
                              title={isAr ? "إلغاء تفعيل Pro" : "Revoke Pro subscription"}
                            >
                              <X size={12} />
                            </Button>
                          )}

                          {/* Ban / Unban Toggle Button */}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleToggleBan(user)}
                            disabled={isProcessing}
                            className={cn(
                              "text-xs h-7 px-2.5 gap-1",
                              user.isBanned
                                ? "text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10"
                                : "text-red-400 border-red-500/30 hover:bg-red-500/10"
                            )}
                            title={user.isBanned ? (isAr ? "فك الحظر" : "Unban") : (isAr ? "حظر المستخدم" : "Ban user")}
                          >
                            {user.isBanned ? (
                              <>
                                <UserCheck size={12} />
                                <span>{isAr ? "فك الحظر" : "Unban"}</span>
                              </>
                            ) : (
                              <>
                                <UserX size={12} />
                                <span>{isAr ? "حظر" : "Ban"}</span>
                              </>
                            )}
                          </Button>

                          {/* Delete User Button */}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleDeleteUser(user)}
                            disabled={isProcessing}
                            className="text-xs h-7 px-2 text-muted-fg hover:text-red-400 hover:border-red-500/30"
                            title={isAr ? "حذف الحساب نهائياً" : "Delete user permanently"}
                          >
                            <Trash2 size={12} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upgrade to Pro Modal */}
      {selectedUserForUpgrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <Crown size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-fg">
                    {isAr ? "ترقية / تفعيل حساب Pro" : "Grant Pro Subscription"}
                  </h3>
                  <p className="text-[11px] text-muted-fg">{selectedUserForUpgrade.fullName}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedUserForUpgrade(null)}
                className="text-muted-fg hover:text-fg p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-fg mb-1.5">
                  {isAr ? "اختر الباقة والمدة المراد منحها للطالب:" : "Select Plan & Duration:"}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "monthly", days: 30, titleAr: "شهري (30 يوم)", titleEn: "1 Month" },
                    { id: "semester", days: 150, titleAr: "ترم (5 شهور)", titleEn: "Semester" },
                    { id: "annual", days: 365, titleAr: "سنوي (سنة)", titleEn: "1 Year" },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setUpgradePlan(p.id as "monthly" | "semester" | "annual");
                        setCustomDays(p.days);
                      }}
                      className={cn(
                        "rounded-xl border p-2.5 text-center text-xs transition-all",
                        upgradePlan === p.id
                          ? "border-amber-500 bg-amber-500/15 text-amber-300 font-bold shadow-xs"
                          : "border-border bg-bg/60 text-muted-fg hover:text-fg"
                      )}
                    >
                      <div className="font-bold">{isAr ? p.titleAr : p.titleEn}</div>
                      <div className="text-[10px] text-muted-fg font-mono mt-0.5">{p.days} days</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg mb-1">
                  {isAr ? "أو حدد عدد الأيام يدوياً:" : "Or specify custom duration (Days):"}
                </label>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  value={customDays}
                  onChange={(e) => setCustomDays(parseInt(e.target.value) || 30)}
                  className="font-mono text-xs"
                />
              </div>

              <div className="rounded-xl bg-bg/80 border border-border/80 p-3 text-xs space-y-1 text-muted-fg">
                <div className="flex justify-between">
                  <span>{isAr ? "البريد الإلكتروني:" : "Email:"}</span>
                  <span className="font-mono text-fg">{selectedUserForUpgrade.email}</span>
                </div>
                <div className="flex justify-between">
                  <span>{isAr ? "تاريخ الانتهاء الجديد:" : "New Expiration:"}</span>
                  <span className="font-mono text-amber-400 font-bold">
                    {upgradeExpiryDate}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedUserForUpgrade(null)}
                disabled={processingId !== null}
              >
                {isAr ? "إلغاء" : "Cancel"}
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmUpgrade}
                disabled={processingId !== null}
                className="bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 gap-1.5"
              >
                {processingId ? <RefreshCw size={13} className="animate-spin" /> : <Crown size={13} />}
                <span>{isAr ? "تأكيد ومنح Pro فوراً" : "Confirm & Activate"}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
