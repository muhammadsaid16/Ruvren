/**
 * The announcement banner's shared contract.
 *
 * Deliberately free of Node imports. `lib/admin-data.ts` reads and writes the
 * filesystem, so a *client* component that needs the banner's shape or its
 * default copy must import from here instead — importing a value from
 * admin-data pulls `node:fs` into the browser bundle and fails the build.
 */

export type AnnouncementType = "promo" | "info" | "warning" | "launch";

export interface AdminAnnouncement {
  id: string;
  isActive: boolean;
  badgeAr: string;
  badgeEn: string;
  messageAr: string;
  messageEn: string;
  linkUrl?: string | null;
  linkTextAr?: string | null;
  linkTextEn?: string | null;
  type: AnnouncementType;
  dismissible: boolean;
  updatedAt: string;
}

/**
 * The banner's factory state. Deliberately **inactive** — turning the site
 * banner on from a deploy or a fresh database would be a surprise, so it only
 * ever happens through an explicit admin publish.
 */
export const DEFAULT_ANNOUNCEMENT: AdminAnnouncement = {
  id: "global",
  isActive: false,
  badgeAr: "🔥 عرض إطلاق",
  badgeEn: "🔥 Launch Deal",
  messageAr:
    "خصم 60% لفترة محدودة على اشتراك Pro الشهري والفصلي! استخدم كود LAUNCH60",
  messageEn:
    "Save 60% on Ruvren Pro Semester and Annual passes! Use coupon code LAUNCH60",
  linkUrl: "/#pricing",
  linkTextAr: "ترقية الآن ⚡",
  linkTextEn: "Upgrade VIP ⚡",
  type: "promo",
  dismissible: true,
  updatedAt: new Date(0).toISOString(),
};
