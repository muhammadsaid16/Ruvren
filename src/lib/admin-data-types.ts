import type { AdminAnnouncement } from "@/lib/announcement";

export interface AdminOrder {
  id: string;
  userEmail: string;
  userName: string;
  planId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  senderPhone?: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
  expiresAt?: string | null;
}

export interface AdminAd {
  id: string;
  advertiserName: string;
  title: string;
  description?: string | null;
  imageUrl: string;
  targetUrl: string;
  placement: "SIDEBAR" | "DASHBOARD";
  impressions: number;
  clicks: number;
  isActive: boolean;
  startDate: string;
  endDate?: string | null;
}

export interface AdminCoupon {
  id: string;
  code: string;
  discountPercent: number;
  trialDays: number;
  maxUses?: number | null;
  usedCount: number;
  expiresAt?: string | null;
  isActive: boolean;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  passwordHash?: string | null;
  isPro: boolean;
  proPlan: string | null;
  proExpiresAt: string | null;
  isBanned: boolean;
  bannedAt?: string | null;
  dailyAiCount: number;
  lastAiDate?: string | null;
  referralSource?: string | null;
  createdAt: string;
  ordersCount?: number;
}

export interface AdminStore {
  orders: AdminOrder[];
  ads: AdminAd[];
  coupons: AdminCoupon[];
  users: AdminUser[];
  announcement?: AdminAnnouncement;
}
