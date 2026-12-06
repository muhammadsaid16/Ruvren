import { prisma } from "@/lib/prisma";
import { DEFAULT_ANNOUNCEMENT, type AdminAnnouncement } from "@/lib/announcement";
import { AdminDataError, hasDbUrl } from "./admin-data-core";
import { loadAdminStoreFromDisk, saveAdminStoreToDisk } from "./admin-store";

type AnnouncementRow = {
  id: string;
  isActive: boolean;
  badgeAr: string;
  badgeEn: string;
  messageAr: string;
  messageEn: string;
  linkUrl: string | null;
  linkTextAr: string | null;
  linkTextEn: string | null;
  type: string;
  dismissible: boolean;
  updatedAt: Date;
};

function mapAnnouncement(row: AnnouncementRow): AdminAnnouncement {
  return {
    id: row.id,
    isActive: row.isActive,
    badgeAr: row.badgeAr,
    badgeEn: row.badgeEn,
    messageAr: row.messageAr,
    messageEn: row.messageEn,
    linkUrl: row.linkUrl,
    linkTextAr: row.linkTextAr,
    linkTextEn: row.linkTextEn,
    type: (row.type || "promo") as AdminAnnouncement["type"],
    dismissible: row.dismissible,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function fetchAnnouncement(): Promise<AdminAnnouncement> {
  if (hasDbUrl()) {
    try {
      const row = await prisma.announcement.upsert({
        where: { id: "global" },
        update: {},
        create: {
          id: "global",
          isActive: DEFAULT_ANNOUNCEMENT.isActive,
          badgeAr: DEFAULT_ANNOUNCEMENT.badgeAr,
          badgeEn: DEFAULT_ANNOUNCEMENT.badgeEn,
          messageAr: DEFAULT_ANNOUNCEMENT.messageAr,
          messageEn: DEFAULT_ANNOUNCEMENT.messageEn,
          linkUrl: DEFAULT_ANNOUNCEMENT.linkUrl,
          linkTextAr: DEFAULT_ANNOUNCEMENT.linkTextAr,
          linkTextEn: DEFAULT_ANNOUNCEMENT.linkTextEn,
          type: DEFAULT_ANNOUNCEMENT.type,
          dismissible: DEFAULT_ANNOUNCEMENT.dismissible,
        },
      });
      return mapAnnouncement(row);
    } catch (err) {
      throw new AdminDataError("Could not load the announcement from the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  if (!globalThis.__mockAnnouncement) {
    globalThis.__mockAnnouncement = {
      ...DEFAULT_ANNOUNCEMENT,
      updatedAt: new Date().toISOString(),
    };
  }
  return { ...globalThis.__mockAnnouncement, id: "global" };
}

export async function updateAnnouncement(
  data: Partial<AdminAnnouncement>
): Promise<AdminAnnouncement> {
  if (hasDbUrl()) {
    const current = await fetchAnnouncement();
    const next = { ...current, ...data };
    try {
      const row = await prisma.announcement.update({
        where: { id: "global" },
        data: {
          isActive: next.isActive,
          badgeAr: next.badgeAr ?? "",
          badgeEn: next.badgeEn ?? "",
          messageAr: next.messageAr ?? "",
          messageEn: next.messageEn ?? "",
          linkUrl: next.linkUrl ?? null,
          linkTextAr: next.linkTextAr ?? null,
          linkTextEn: next.linkTextEn ?? null,
          type: next.type ?? "promo",
          dismissible: next.dismissible ?? true,
        },
      });
      return mapAnnouncement(row);
    } catch (err) {
      throw new AdminDataError("Could not save the announcement to the database.", err);
    }
  }

  const current = await fetchAnnouncement();
  const updated: AdminAnnouncement = {
    ...current,
    ...data,
    id: "global",
    updatedAt: new Date().toISOString(),
  };
  globalThis.__mockAnnouncement = updated;
  saveAdminStoreToDisk();
  return updated;
}
