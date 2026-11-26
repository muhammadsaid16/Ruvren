/**
 * Ruvren Pro — Plan Data (shared between server and client)
 * No "use client" directive — safe to import in API routes.
 */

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

export const PRO_PLANS: ProPlan[] = [
  {
    id: "monthly",
    months: 1,
    priceEgp: 240,
    originalPriceEgp: 400,
    priceUsd: 4.80,
    originalPriceUsd: 8,
    discountPct: 40,
    periodEn: "/ month",
    periodAr: "/ شهر",
    titleEn: "1 Month",
    titleAr: "شهر واحد",
    tagEn: "Save 40%",
    tagAr: "وفر 40%",
    badgeEn: "Save 40%",
    badgeAr: "وفر 40%",
  },
  {
    id: "semester",
    months: 5,
    priceEgp: 720,
    originalPriceEgp: 2000,
    priceUsd: 17.99,
    originalPriceUsd: 40,
    discountPct: 55,
    periodEn: "/ 5 months",
    periodAr: "/ للترم (5 شهور)",
    titleEn: "1 Term",
    titleAr: "ترم دراسي",
    tagEn: "Complete exam period coverage",
    tagAr: "تغطية كاملة لفترة الامتحانات",
    badgeEn: "Most Popular · Save 55%",
    badgeAr: "الأكثر شعبية · وفر 55%",
    popular: true,
  },
  {
    id: "annual",
    months: 12,
    priceEgp: 1499,
    originalPriceEgp: 4800,
    priceUsd: 32.99,
    originalPriceUsd: 96,
    discountPct: 75,
    periodEn: "/ year",
    periodAr: "/ سنة كاملة",
    titleEn: "1 Year",
    titleAr: "سنة كاملة",
    tagEn: "Best Offer · Save 75%",
    tagAr: "أفضل عرض · وفر 75%",
    badgeEn: "Best Offer · Save 75%",
    badgeAr: "أفضل عرض · وفر 75%",
  },
];
