import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AdminAnnouncement } from "@/lib/announcement";
import type { AdminAd, AdminCoupon, AdminOrder, AdminStore, AdminUser } from "./admin-data-types";

declare global {
  var __mockOrders: AdminOrder[] | undefined;
  var __mockAds: AdminAd[] | undefined;
  var __mockCoupons: AdminCoupon[] | undefined;
  var __mockUsers: AdminUser[] | undefined;
  var __mockAnnouncement: AdminAnnouncement | undefined;
  var __deletedUserKeys: Set<string> | undefined;
  var __adminStoreStamp: number | undefined;
}

const IS_TEST = process.env.NODE_ENV === "test";
const STORE_PATH = IS_TEST
  ? path.join(os.tmpdir(), `ruvren_admin_store.test.${process.pid}.json`)
  : process.env.NODE_ENV === "production"
    ? path.join("/tmp", "ruvren_admin_store.json")
    : path.join(process.cwd(), ".admin_store.json");
const SEED_PATH = path.join(process.cwd(), ".admin_store.json");

export function ensureGlobals(): void {
  if (!globalThis.__mockOrders) globalThis.__mockOrders = [];
  if (!globalThis.__mockAds) globalThis.__mockAds = [];
  if (!globalThis.__mockCoupons) globalThis.__mockCoupons = [];
  if (!globalThis.__mockUsers) globalThis.__mockUsers = [];
  if (!globalThis.__deletedUserKeys) globalThis.__deletedUserKeys = new Set<string>();
}

export function applyUserTombstones(users: AdminUser[]): AdminUser[] {
  const deleted = globalThis.__deletedUserKeys;
  if (!deleted || deleted.size === 0) return users;
  return users.filter((user) => {
    if (!user) return false;
    const email = user.email ? user.email.toLowerCase().trim() : "";
    return !(email && deleted.has(email)) && !(user.id && deleted.has(user.id));
  });
}

export function loadAdminStoreFromDisk(): void {
  ensureGlobals();

  if (IS_TEST) {
    if (!fs.existsSync(STORE_PATH)) return;
    try {
      const raw = fs.readFileSync(STORE_PATH, "utf8");
      if (raw && raw.trim()) applySnapshot(JSON.parse(raw));
    } catch (err) {
      console.warn(`[Admin Data] Could not read test store ${STORE_PATH}:`, err);
    }
    return;
  }

  try {
    if (!fs.existsSync(STORE_PATH) && SEED_PATH !== STORE_PATH && fs.existsSync(SEED_PATH)) {
      try {
        fs.copyFileSync(SEED_PATH, STORE_PATH);
      } catch {
        // A read-only deployment simply starts empty.
      }
    }

    if (!fs.existsSync(STORE_PATH)) return;
    const stamp = fs.statSync(STORE_PATH).mtimeMs;
    if (stamp === globalThis.__adminStoreStamp) return;

    const raw = fs.readFileSync(STORE_PATH, "utf8");
    if (!raw || !raw.trim()) return;
    applySnapshot(JSON.parse(raw));
    globalThis.__adminStoreStamp = stamp;
  } catch (err) {
    console.warn("[Admin Data] Could not read store from disk:", err);
  }
}

function applySnapshot(parsed: unknown): void {
  if (!parsed || typeof parsed !== "object") return;
  const snapshot = parsed as Partial<AdminStore> & { deletedUserKeys?: unknown };

  if (Array.isArray(snapshot.deletedUserKeys)) {
    for (const key of snapshot.deletedUserKeys) globalThis.__deletedUserKeys?.add(String(key).toLowerCase());
  }
  if (Array.isArray(snapshot.orders)) globalThis.__mockOrders = snapshot.orders;
  if (Array.isArray(snapshot.ads)) globalThis.__mockAds = snapshot.ads;
  if (Array.isArray(snapshot.coupons)) globalThis.__mockCoupons = snapshot.coupons;
  if (Array.isArray(snapshot.users)) globalThis.__mockUsers = applyUserTombstones(snapshot.users);
  if (snapshot.announcement) globalThis.__mockAnnouncement = snapshot.announcement;
}

export function saveAdminStoreToDisk(): void {
  ensureGlobals();
  const data = {
    orders: globalThis.__mockOrders || [],
    ads: globalThis.__mockAds || [],
    coupons: globalThis.__mockCoupons || [],
    users: globalThis.__mockUsers || [],
    announcement: globalThis.__mockAnnouncement,
    deletedUserKeys: Array.from(globalThis.__deletedUserKeys || []),
  };

  try {
    const tmp = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, STORE_PATH);
    globalThis.__adminStoreStamp = fs.statSync(STORE_PATH).mtimeMs;
  } catch (err) {
    console.warn("[Admin Data] Could not save store to disk:", err);
  }
}

export function getAdminStore(): AdminStore {
  ensureGlobals();
  return {
    orders: globalThis.__mockOrders!,
    ads: globalThis.__mockAds!,
    coupons: globalThis.__mockCoupons!,
    users: globalThis.__mockUsers!,
    announcement: globalThis.__mockAnnouncement,
  };
}

ensureGlobals();
