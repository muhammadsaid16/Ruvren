"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Modal, Button, Input } from "@/components/ui";
import { showToast } from "@/components/toast";
import { PAYMENT_CONFIG } from "@/lib/pro";
import { useAppStore } from "@/lib/store";

export interface SponsoredAdData {
  id: string;
  advertiserName: string;
  title: string;
  description?: string | null;
  imageUrl: string;
  targetUrl: string;
  placement: "SIDEBAR" | "DASHBOARD";
}

/**
 * Sponsor Inquiry Modal
 */
export function SponsorInquiryModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const lang = useAppStore((s) => s.lang);
  const isAr = lang === "ar";

  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !contact.trim()) {
      showToast(
        isAr ? "يرجى إدخال اسمك ووسيلة التواصل" : "Please enter your name and contact details",
        "danger"
      );
      return;
    }

    setBusy(true);
    try {
      await fetch("/api/ads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, contact, message }),
      });

      showToast(
        isAr
          ? "🎉 تم إرسال طلبك للإدارة! سنتواصل معك عبر واتساب/تيليجرام."
          : "🎉 Inquiry submitted! We will reach out via WhatsApp/Telegram.",
        "success"
      );
      onClose();
    } catch {
      showToast(isAr ? "حدث خطأ أثناء الإرسال" : "Failed to submit inquiry", "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isAr ? "📢 أعلن في Ruvren لآلاف الطلاب والدارسين" : "📢 Sponsor & Advertise on Ruvren"}
    >
      <form onSubmit={handleSubmit} className="space-y-4 pt-2">
        <p className="text-xs text-muted-fg leading-relaxed">
          {isAr
            ? "وصل لجمهور متخصص وشغوف من طلاب الجامعات والباحثين مع مساحات إعلانية مخصصة في القائمة الجانبية ولوحة التحكم الرئيسية."
            : "Reach a highly targeted, passionate audience of college students and lifelong learners with native sponsorships."}
        </p>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-fg">
            {isAr ? "اسمك أو اسم العلامة التجارية / الكيان:" : "Your Name or Brand / Entity:"}
          </label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isAr ? "مثال: أكاديمية كود / متجر ستادي" : "e.g. Code Academy / Study Store"}
            required
            className="h-10 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-fg">
            {isAr ? "رقم الهاتف / واتساب أو يوزر تيليجرام:" : "Phone / WhatsApp or Telegram handle:"}
          </label>
          <Input
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder={isAr ? "01xxxxxxxxx أو @username" : "+1 234... or @username"}
            required
            className="h-10 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-fg">
            {isAr ? "تفاصيل الإعلان أو الرابط المراد ترويجه (اختياري):" : "Campaign details or website link (optional):"}
          </label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={isAr ? "اكتب نبذة مختصرة عن الإعلان أو المنتج..." : "Brief description of the product or promotion..."}
            rows={3}
            className="w-full rounded-xl border border-border bg-bg p-3 text-xs text-fg focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <Button type="submit" disabled={busy} className="flex-1 font-bold gap-1.5">
            <Send size={14} />
            <span>
              {busy
                ? (isAr ? "جاري الإرسال..." : "Sending...")
                : (isAr ? "إرسال طلب الرعاية" : "Submit Inquiry")}
            </span>
          </Button>

          <a
            href={`https://wa.me/${PAYMENT_CONFIG.whatsappSupport.number}?text=${encodeURIComponent(
              isAr
                ? "مرحباً، أود الاستفسار عن حجز مساحة إعلانية في Ruvren."
                : "Hello, I would like to inquire about advertising on Ruvren."
            )}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 text-xs font-bold text-emerald-400 hover:bg-emerald-500 hover:text-black transition-colors"
          >
            {isAr ? "محادثة واتساب فورية" : "Instant WhatsApp Chat"}
          </a>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Sidebar Native Ad Slot
 */
export function SidebarAdSlot() {
  // Ruvren is fully free and 100% ad-free for all users.
  return null;
}

/**
 * Dashboard Native Ad Slot
 */
export function DashboardAdSlot() {
  // Ruvren is fully free and 100% ad-free for all users.
  return null;
}

