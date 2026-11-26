"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { TicketPercent, Plus, Trash2, Copy, Check } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";
import { showToast } from "@/components/toast";
import { AdminCoupon } from "@/lib/admin-data";
import { useAppStore } from "@/lib/store";

export default function AdminCouponsPage() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const router = useRouter();
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // New Coupon Form
  const [code, setCode] = useState("");
  const [discountPercent, setDiscountPercent] = useState(50);
  const [trialDays, setTrialDays] = useState(0);
  const [maxUses, setMaxUses] = useState<number | undefined>(100);
  const [saving, setSaving] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/coupons");
        const data = await res.json();
        if (!ignore && data.ok) {
          setCoupons(data.coupons || []);
        }
      } catch {
        if (!ignore) {
          showToast(isAr ? "تعذر جلب الكوبونات" : "Failed to fetch coupons", "danger");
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
  }, [isAr, refreshKey]);

  const refreshCoupons = useCallback(() => {
    setLoading(true);
    setRefreshKey((k) => k + 1);
  }, []);

  const handleCopy = (couponCode: string) => {
    navigator.clipboard.writeText(couponCode);
    setCopiedCode(couponCode);
    showToast(isAr ? `تم نسخ الكود: ${couponCode}` : `Copied code: ${couponCode}`, "success");
    setTimeout(() => setCopiedCode(null), 2000);
  };

  // Branch on the body's `ok`, not just the HTTP status — a rejected request
  // still answers 200, and optimistically removing the card hid that.
  const handleDelete = async (id: string) => {
    if (!confirm(isAr ? "هل أنت متأكد من حذف هذا الكوبون؟" : "Are you sure you want to delete this coupon?")) return;
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE", id }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setCoupons((prev) => prev.filter((c) => c.id !== id));
        showToast(isAr ? "تم حذف الكوبون" : "Coupon deleted", "info");
        router.refresh();
      } else {
        showToast(data?.error || (isAr ? "فشل الحذف" : "Failed to delete coupon"), "danger");
      }
    } catch {
      showToast(isAr ? "فشل الحذف" : "Failed to delete coupon", "danger");
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      showToast(isAr ? "يرجى كتابة كود الكوبون" : "Please enter a coupon code", "danger");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE",
          data: {
            code: code.trim().toUpperCase(),
            discountPercent: Number(discountPercent),
            trialDays: Number(trialDays),
            maxUses: maxUses ? Number(maxUses) : null,
            isActive: true,
          },
        }),
      });

      const result = await res.json();
      if (res.ok && result.ok) {
        showToast(isAr ? "🎉 تم إنشاء الكود بنجاح!" : "🎉 Coupon created successfully!", "success");
        setModalOpen(false);
        setCode("");
        setDiscountPercent(50);
        setTrialDays(0);
        refreshCoupons();
        router.refresh();
      } else {
        showToast(result.error || (isAr ? "تعذر حفظ الكود" : "Failed to save coupon"), "danger");
      }
    } catch {
      showToast(isAr ? "حدث خطأ أثناء حفظ الكوبون" : "Error occurred while saving coupon", "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-fg">
            {isAr ? "إدارة كوبونات الخصم والفترات المجانية 🎟️" : "Coupons & Free Trials 🎟️"}
          </h1>
          <p className="text-xs text-muted-fg mt-1">
            {isAr
              ? "إنشاء أكواد خصم بنسب مئوية أو منح فترات وصول Pro مجانية للترويج"
              : "Create percentage discount codes or grant free Pro trial access"}
          </p>
        </div>

        <Button
          onClick={() => setModalOpen(true)}
          className="font-bold text-xs gap-1.5 h-9"
        >
          <Plus size={15} />
          <span>{isAr ? "إنشاء كود خصم جديد" : "New Coupon Code"}</span>
        </Button>
      </div>

      {/* Coupons Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-xs text-muted-fg">
            {isAr ? "جاري تحميل الكوبونات..." : "Loading coupons..."}
          </div>
        ) : coupons.length === 0 ? (
          <div className="col-span-full py-16 text-center rounded-2xl border border-dashed border-border bg-surface/20 p-8 flex flex-col items-center justify-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-500/10 text-purple-400 mb-3">
              <TicketPercent size={22} />
            </div>
            <h3 className="text-sm font-bold text-fg">
              {isAr ? "لا توجد أكواد خصم حالياً" : "No coupons found"}
            </h3>
            <p className="text-xs text-muted-fg mt-1 max-w-sm">
              {isAr
                ? "أنشئ أكواد ترويجية وخصومات للطلاب أو فترات تجريبية مجانية VIP لزيادة المبيعات والانتشار."
                : "Create promo codes and discounts for students or VIP free trials to boost growth."}
            </p>
            <Button
              onClick={() => setModalOpen(true)}
              className="mt-4 font-bold text-xs gap-1.5 h-8 bg-purple-600 hover:bg-purple-500 text-accent-fg"
            >
              <Plus size={14} />
              <span>{isAr ? "إنشاء أول كود خصم" : "Create first coupon"}</span>
            </Button>
          </div>
        ) : (
          coupons.map((cpn) => (
            <div
              key={cpn.id}
              className="relative rounded-2xl border border-border bg-surface/40 p-5 shadow-xs transition-all hover:border-primary/40"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-bold tracking-wider text-primary">
                    {cpn.code}
                  </span>
                  <button
                    onClick={() => handleCopy(cpn.code)}
                    className="text-muted-fg hover:text-fg transition-colors p-1"
                    title={isAr ? "نسخ الكود" : "Copy code"}
                  >
                    {copiedCode === cpn.code ? (
                      <Check size={14} className="text-emerald-400" />
                    ) : (
                      <Copy size={14} />
                    )}
                  </button>
                </div>

                <button
                  onClick={() => handleDelete(cpn.id)}
                  className="text-muted-fg hover:text-red-400 transition-colors p-1"
                  title={isAr ? "حذف الكوبون" : "Delete coupon"}
                >
                  <Trash2 size={14} />
                </button>
              </div>

              <div className="space-y-1.5 text-xs text-muted-fg">
                {cpn.discountPercent > 0 && (
                  <div className="flex items-center justify-between">
                    <span>{isAr ? "نسبة الخصم:" : "Discount:"}</span>
                    <span className="font-bold text-fg font-mono">
                      {isAr ? `%{cpn.discountPercent} خصم` : `${cpn.discountPercent}% OFF`}
                    </span>
                  </div>
                )}

                {cpn.trialDays > 0 && (
                  <div className="flex items-center justify-between">
                    <span>{isAr ? "فترة تجريبية مجانية:" : "Free Trial:"}</span>
                    <span className="font-bold text-emerald-400 font-mono">
                      {isAr ? `+${cpn.trialDays} يوم VIP` : `+${cpn.trialDays} Days VIP`}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-border/60 text-[11px]">
                  <span>{isAr ? "مرات الاستخدام:" : "Usage count:"}</span>
                  <span className="font-mono text-fg">
                    {cpn.usedCount} {cpn.maxUses ? `/ ${cpn.maxUses}` : (isAr ? "استخدام" : "uses")}
                  </span>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal: Create Coupon */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={isAr ? "إنشاء كود خصم / فترة تجريبية" : "Create Coupon / Free Trial"}>
        <form onSubmit={handleCreateCoupon} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-fg">{isAr ? "كود الكوبون (Coupon Code):" : "Coupon Code:"}</label>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder={isAr ? "مثال: SUMMER2026 أو RUVRENVIP" : "e.g. SUMMER2026 or RUVRENVIP"}
              required
              className="h-9 text-xs font-mono uppercase"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-fg">{isAr ? "نسبة الخصم (%):" : "Discount Percentage (%):"}</label>
              <Input
                type="number"
                min={0}
                max={100}
                value={discountPercent}
                onChange={(e) => setDiscountPercent(Number(e.target.value))}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-fg">{isAr ? "أيام تجربة مجانية (Trial):" : "Free Trial Days:"}</label>
              <Input
                type="number"
                min={0}
                max={365}
                value={trialDays}
                onChange={(e) => setTrialDays(Number(e.target.value))}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-fg">{isAr ? "الحد الأقصى للاستخدام (اختياري):" : "Max Uses (Optional):"}</label>
            <Input
              type="number"
              min={1}
              value={maxUses || ""}
              onChange={(e) => setMaxUses(e.target.value ? Number(e.target.value) : undefined)}
              placeholder="100"
              className="h-9 text-xs font-mono"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalOpen(false)}
              className="text-xs h-9"
            >
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button type="submit" disabled={saving} className="text-xs h-9 font-bold gap-1">
              <span>{saving ? (isAr ? "جاري الإنشاء..." : "Creating...") : (isAr ? "إنشاء الكود" : "Create Coupon")}</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
