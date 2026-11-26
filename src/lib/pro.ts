"use client";
import { STORAGE_KEYS, aiUsageDayKey, hasLocalStorage, isLegacyAiUsageKey } from "@/lib/storage-keys";

/**
 * Ruvren Platform State & Feature Access
 * 
 * Subscriptions and paid tiers have been removed entirely.
 * All app features are free and unlocked for everyone.
 * AI features operate under Bring Your Own Key (BYOK) with zero server-side quotas.
 */

export {
  PLAN_DURATIONS_DAYS,
  computePlanDurationDays,
  calculatePlanExpiry,
} from "./pro-duration";

export type ProFeature = "ai" | "exam" | "audio" | "sharing";
export type ProPlanId = "monthly" | "semester" | "annual";
export type CurrencyCode = "EGP" | "USD";

export interface ProPlan {
  id: ProPlanId;
  months: number;
  priceEgp: number;
  originalPriceEgp: number;
  priceUsd: number;
  originalPriceUsd: number;
  discountPct: number;
  periodEn: string;
  periodAr: string;
  titleEn: string;
  titleAr: string;
  tagEn: string;
  tagAr: string;
  badgeEn?: string;
  badgeAr?: string;
  popular?: boolean;
}

export const FREE_AI_DAILY_LIMIT = 1000;
export const PRO_AI_DAILY_LIMIT = 1000;

export const PAYMENT_CONFIG = {
  instapay: {
    ipa: process.env.NEXT_PUBLIC_INSTAPAY_IPA || "",
    link: process.env.NEXT_PUBLIC_INSTAPAY_LINK || "",
    qrCode: "/brand/instapay-qr.jpg",
    label: "InstaPay IPA",
  },
  geidea: {
    merchantKey: process.env.NEXT_PUBLIC_GEIDEA_MERCHANT_KEY || "",
    label: "Visa, Mastercard & Meeza (Geidea)",
  },
  whatsappSupport: {
    number: process.env.NEXT_PUBLIC_WHATSAPP_SUPPORT || "",
    link: process.env.NEXT_PUBLIC_WHATSAPP_SUPPORT
      ? `https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_SUPPORT}`
      : "",
  },
  telegramSupport: {
    username: "Ruvren_bot",
    link: "https://t.me/Ruvren_bot",
  },
};

export const PRO_PLANS: ProPlan[] = [
  {
    id: "monthly",
    months: 1,
    priceEgp: 0,
    originalPriceEgp: 0,
    priceUsd: 0,
    originalPriceUsd: 0,
    discountPct: 0,
    periodEn: "/ free",
    periodAr: "/ مجاناً",
    titleEn: "Free Access",
    titleAr: "وصول مجاني",
    tagEn: "100% Free",
    tagAr: "مجاني 100%",
  },
];

export interface FeatureGateInfo {
  feature: ProFeature;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  icon: string;
}

export const PRO_FEATURES: Record<ProFeature, FeatureGateInfo> = {
  ai: {
    feature: "ai",
    titleEn: "BYOK AI Generations",
    titleAr: "توليد بالذكاء الاصطناعي بمفتاحك الخاص",
    descEn: "Limitless AI flashcards, practice quizzes, and tutor sessions powered by your own API key (e.g. 1,000 free requests/day from Google Gemini).",
    descAr: "توليد غير محدود للبطاقات والاختبارات وشرح الدروس بمفتاح الـ API الخاص بك (مثل 1,000 طلب يومياً مجاناً من Google Gemini).",
    icon: "Sparkles",
  },
  exam: {
    feature: "exam",
    titleEn: "AI Remediation Decks",
    titleAr: "بطاقات علاجية بالذكاء الاصطناعي",
    descEn: "Turn incorrect exam questions into a drillable deck in one click. 100% free.",
    descAr: "حوّل الأسئلة التي أخطأت فيها في أي امتحان إلى بطاقة علاجية جاهزة للتدريب بضغطة واحدة. مجاناً 100%.",
    icon: "GraduationCap",
  },
  audio: {
    feature: "audio",
    titleEn: "Hands-Free Voice Study Mode",
    titleAr: "وضع المذاكرة الصوتية بدون لمس",
    descEn: "Study hands-free with spoken grading on your answers. 100% free.",
    descAr: "ذاكر بدون لمس الشاشة مع التقييم الصوتي للإجابات المنطوقة. مجاناً 100%.",
    icon: "Headphones",
  },
  sharing: {
    feature: "sharing",
    titleEn: "AES-256 Encrypted Share Links",
    titleAr: "روابط مشاركة مشفرة AES-256",
    descEn: "Share decks as passcode-encrypted links. 100% free.",
    descAr: "شارك بطاقتك كرابط مشفر بكلمة مرور. مجاناً 100%.",
    icon: "ShieldCheck",
  },
};

function getDayKey(): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return aiUsageDayKey(y, m, day);
}

let legacyKeysPruned = false;

function pruneLegacyAiUsageKeys(): void {
  if (legacyKeysPruned || !hasLocalStorage()) return;
  legacyKeysPruned = true;
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && isLegacyAiUsageKey(key)) doomed.push(key);
    }
    for (const key of doomed) localStorage.removeItem(key);
  } catch {}
}

export function isGracePeriodActive(): boolean {
  return false;
}

export function getGracePeriodRemainingMs(): number {
  return 0;
}

export function startGracePeriod(plan?: ProPlanId): void {
  void plan;
  // Plans removed - all features unlocked.
}

/**
 * All features in Ruvren are 100% free and unlocked for all users.
 */
export function isProActive(): boolean {
  return true;
}

export function setProActive(active?: boolean, plan?: ProPlanId): void {
  void active;
  void plan;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ruvren:pro_updated", { detail: { active: true } }));
  }
}

export function getProPlan(): ProPlanId | null {
  return null;
}

export function getAiDailyUsage(): number {
  try {
    if (!hasLocalStorage()) return 0;
    pruneLegacyAiUsageKeys();
    const raw = localStorage.getItem(getDayKey());
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

export function recordAiUsage(): number {
  try {
    if (!hasLocalStorage()) return 1;
    const key = getDayKey();
    const current = getAiDailyUsage();
    const updated = current + 1;
    localStorage.setItem(key, String(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("ruvren:ai_usage_updated", { detail: { usage: updated } }));
    }
    return updated;
  } catch {
    return 1;
  }
}

export function hasBYOKActive(): boolean {
  try {
    if (!hasLocalStorage()) return false;
    const provider = localStorage.getItem(STORAGE_KEYS.byokProvider)?.trim();
    if (provider === "ollama") return true;
    return Boolean(localStorage.getItem(STORAGE_KEYS.byokApiKey)?.trim());
  } catch {
    return false;
  }
}

export function getAiRemainingUses(): number {
  return hasBYOKActive() ? 1000 : 0;
}

export function canUseAiFeature(): boolean {
  return hasBYOKActive();
}

export function triggerUpgradeModal(feature?: ProFeature): void {
  void feature;
  // Plans removed - upgrade modal is disabled.
}
