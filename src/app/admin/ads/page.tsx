"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Megaphone,
  Plus,
  Trash2,
  ExternalLink,
  Eye,
  MousePointerClick,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";
import { showToast } from "@/components/toast";
import { AdminAd } from "@/lib/admin-data";
import { useAppStore } from "@/lib/store";

export default function AdminAdsPage() {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";
  const router = useRouter();
  const [ads, setAds] = useState<AdminAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  // New Ad Form State
  const [advertiserName, setAdvertiserName] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [placement, setPlacement] = useState<"SIDEBAR" | "DASHBOARD">("SIDEBAR");
  const [saving, setSaving] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/ads");
        const data = await res.json();
        if (!ignore && data.ok) {
          setAds(data.ads || []);
        }
      } catch {
        if (!ignore) {
          showToast(isAr ? "تعذر جلب الإعلانات" : "Failed to fetch ads", "danger");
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

  const refreshAds = useCallback(() => {
    setLoading(true);
    setRefreshKey((k) => k + 1);
  }, []);

  // These two used to branch on `res.ok` alone. The API answers 200 for a
  // request it *rejected* (invalid action, missing fields), so a failed delete
  // still removed the card locally and reported success — then the next fetch
  // brought the row straight back. Always read `ok` from the body.
  const handleToggleActive = async (id: string, current: boolean) => {
    try {
      const res = await fetch("/api/admin/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TOGGLE", id, isActive: !current }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setAds((prev) =>
          prev.map((a) => (a.id === id ? { ...a, isActive: !current } : a))
        );
        showToast(isAr ? "تم تحديث حالة الإعلان" : "Ad status updated", "success");
        router.refresh();
      } else {
        showToast(data?.error || (isAr ? "فشل تحديث الإعلان" : "Failed to update ad"), "danger");
      }
    } catch {
      showToast(isAr ? "فشل تحديث الإعلان" : "Failed to update ad", "danger");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(isAr ? "هل أنت متأكد من حذف هذا الإعلان؟" : "Are you sure you want to delete this ad?")) return;
    try {
      const res = await fetch("/api/admin/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DELETE", id }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setAds((prev) => prev.filter((a) => a.id !== id));
        showToast(isAr ? "تم حذف الإعلان بنجاح" : "Ad deleted successfully", "info");
        // Drop the server-rendered copies of the ad (sidebar + dashboard).
        router.refresh();
      } else {
        showToast(data?.error || (isAr ? "فشل الحذف" : "Failed to delete ad"), "danger");
      }
    } catch {
      showToast(isAr ? "فشل الحذف" : "Failed to delete ad", "danger");
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advertiserName || !title || !imageUrl || !targetUrl) {
      showToast(isAr ? "يرجى ملء جميع الحقول الإلزامية" : "Please fill all required fields", "danger");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE",
          data: {
            advertiserName,
            title,
            description,
            imageUrl,
            targetUrl,
            placement,
            isActive: true,
            startDate: new Date().toISOString(),
          },
        }),
      });

      const result = await res.json();
      if (res.ok && result.ok) {
        showToast(isAr ? "🎉 تم نشر الإعلان بنجاح!" : "🎉 Ad published successfully!", "success");
        setModalOpen(false);
        setAdvertiserName("");
        setTitle("");
        setDescription("");
        setImageUrl("");
        setTargetUrl("");
        refreshAds();
        router.refresh();
      } else {
        showToast(result.error || (isAr ? "تعذر حفظ الإعلان" : "Failed to save ad"), "danger");
      }
    } catch {
      showToast(isAr ? "حدث خطأ أثناء حفظ الإعلان" : "Error occurred while saving ad", "danger");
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
            {isAr ? "إدارة المساحات الإعلانية والرعاة 📢" : "Sponsorships & Platform Ads 📢"}
          </h1>
          <p className="text-xs text-muted-fg mt-1">
            {isAr
              ? "إضافة وتعديل بنرات الرعاة المباشرة في القائمة الجانبية والشاشة الرئيسية"
              : "Add and manage direct sponsor banners in the sidebar and dashboard"}
          </p>
        </div>

        <Button
          onClick={() => setModalOpen(true)}
          className="font-bold text-xs gap-1.5 h-9"
        >
          <Plus size={15} />
          <span>{isAr ? "إضافة بنر إعلاني جديد" : "New Sponsor Banner"}</span>
        </Button>
      </div>

      {/* Ads List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loading ? (
          <div className="col-span-2 py-12 text-center text-xs text-muted-fg">
            {isAr ? "جاري تحميل الإعلانات..." : "Loading ads..."}
          </div>
        ) : ads.length === 0 ? (
          <div className="col-span-2 py-16 text-center rounded-2xl border border-dashed border-border bg-surface/20 p-8 flex flex-col items-center justify-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-3">
              <Megaphone size={22} />
            </div>
            <h3 className="text-sm font-bold text-fg">
              {isAr ? "لا توجد إعلانات نشطة حالياً" : "No active ads currently"}
            </h3>
            <p className="text-xs text-muted-fg mt-1 max-w-sm">
              {isAr
                ? "يمكنك إنشاء بنرات لرعاة المنصة المباشرين لتظهر للطلاب غير المشتركين في باقة Pro."
                : "Create banners for platform sponsors to display to non-Pro students."}
            </p>
            <Button
              onClick={() => setModalOpen(true)}
              className="mt-4 font-bold text-xs gap-1.5 h-8"
            >
              <Plus size={14} />
              <span>{isAr ? "إضافة أول بنر إعلاني" : "Add first banner"}</span>
            </Button>
          </div>
        ) : (
          ads.map((ad) => {
            const ctr =
              ad.impressions > 0
                ? ((ad.clicks / ad.impressions) * 100).toFixed(1)
                : "0.0";

            return (
              <div
                key={ad.id}
                className="overflow-hidden rounded-2xl border border-border bg-surface/30 p-4 transition-all hover:border-primary/40 shadow-xs"
              >
                <div className="flex items-start gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={ad.imageUrl}
                    alt={ad.title}
                    className="h-24 w-32 object-cover rounded-xl shrink-0 bg-muted/20"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="rounded bg-primary/10 px-2 py-0.5 text-[9px] font-bold uppercase text-primary border border-primary/20">
                        {ad.placement}
                      </span>

                      <button
                        onClick={() => handleToggleActive(ad.id, ad.isActive)}
                        className="text-xs font-bold flex items-center gap-1 cursor-pointer"
                        title={ad.isActive ? (isAr ? "تعطيل الإعلان" : "Disable ad") : (isAr ? "تفعيل الإعلان" : "Enable ad")}
                      >
                        {ad.isActive ? (
                          <span className="text-emerald-400 flex items-center gap-1 text-[11px]">
                            <ToggleRight size={18} /> {isAr ? "نشط" : "Active"}
                          </span>
                        ) : (
                          <span className="text-muted-fg flex items-center gap-1 text-[11px]">
                            <ToggleLeft size={18} /> {isAr ? "معطل" : "Inactive"}
                          </span>
                        )}
                      </button>
                    </div>

                    <h4 className="text-sm font-bold text-fg truncate">{ad.title}</h4>
                    <p className="text-[11px] text-muted-fg mt-0.5">{ad.advertiserName}</p>

                    {ad.description && (
                      <p className="text-[10px] text-muted-fg/80 line-clamp-2 mt-1">
                        {ad.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Telemetry Metrics */}
                <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3 text-xs">
                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1 text-muted-fg text-[11px]">
                      <Eye size={13} className="text-blue-400" />
                      <span>{ad.impressions.toLocaleString()} {isAr ? "مشاهدة" : "views"}</span>
                    </span>
                    <span className="flex items-center gap-1 text-muted-fg text-[11px]">
                      <MousePointerClick size={13} className="text-emerald-400" />
                      <span>{ad.clicks.toLocaleString()} {isAr ? "نقرة" : "clicks"}</span>
                    </span>
                    <span className="rounded bg-surface px-1.5 py-0.2 font-mono text-[10px] font-bold text-fg">
                      CTR {ctr}%
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <a
                      href={ad.targetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 text-muted-fg hover:text-primary transition-colors"
                      title={isAr ? "معاينة الرابط" : "Preview link"}
                    >
                      <ExternalLink size={14} />
                    </a>
                    <button
                      onClick={() => handleDelete(ad.id)}
                      className="p-1.5 text-red-400 hover:text-red-300 transition-colors"
                      title={isAr ? "حذف الإعلان" : "Delete ad"}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal: Create Ad */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={isAr ? "إضافة بنر إعلاني جديد" : "Add New Sponsor Banner"}>
        <form onSubmit={handleCreateAd} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-fg">{isAr ? "اسم المعلن / الشركة:" : "Advertiser / Company Name:"}</label>
            <Input
              value={advertiserName}
              onChange={(e) => setAdvertiserName(e.target.value)}
              placeholder={isAr ? "مثال: أكاديمية كودينج" : "e.g. Coding Academy"}
              required
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-fg">{isAr ? "عنوان الإعلان الرئيسي:" : "Main Ad Title:"}</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isAr ? "مثال: خصم 50% على دورات الذكاء الاصطناعي" : "e.g. 50% off AI courses"}
              required
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-fg">{isAr ? "الوصف المختصر (اختياري):" : "Short Description (optional):"}</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={isAr ? "شرح بسيط وموجز عن العرض المقدم للطلاب..." : "Brief summary of the offer for students..."}
              rows={2}
              className="w-full rounded-xl border border-border bg-bg p-2.5 text-xs text-fg focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-fg">{isAr ? "مكان الظهور (Placement):" : "Ad Placement:"}</label>
              <select
                value={placement}
                onChange={(e) => setPlacement(e.target.value as "SIDEBAR" | "DASHBOARD")}
                className="w-full h-9 rounded-xl border border-border bg-bg px-3 text-xs text-fg focus:outline-none"
              >
                <option value="SIDEBAR">{isAr ? "القائمة الجانبية (Sidebar)" : "Sidebar"}</option>
                <option value="DASHBOARD">{isAr ? "لوحة التحكم الرئيسية (Dashboard)" : "Main Dashboard"}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-fg">{isAr ? "رابط الصورة (Image URL):" : "Image URL:"}</label>
              <Input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://images.unsplash.com/..."
                required
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-fg">{isAr ? "رابط التوجيه عند النقر (Target URL):" : "Target Click URL:"}</label>
            <Input
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://..."
              required
              className="h-9 text-xs"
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
              <span>{saving ? (isAr ? "جاري الحفظ..." : "Saving...") : (isAr ? "نشر الإعلان" : "Publish Ad")}</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
