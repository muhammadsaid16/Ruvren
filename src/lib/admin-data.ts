import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { DEFAULT_ANNOUNCEMENT, type AdminAnnouncement } from "@/lib/announcement";
import type { AdminAd, AdminCoupon, AdminOrder, AdminStore, AdminUser } from "./admin-data-types";
import { AdminDataError, dataMode, hasDbUrl, isAdminDataError } from "./admin-data-core";
import { fetchAnnouncement, updateAnnouncement } from "./admin-announcement-data";
import {
  applyUserTombstones,
  ensureGlobals,
  getAdminStore,
  loadAdminStoreFromDisk,
  saveAdminStoreToDisk,
} from "./admin-store";

// Re-exported so server code has one import site, while client components
// import the same contract straight from the Node-free module.
export { DEFAULT_ANNOUNCEMENT };
export type { AdminAnnouncement };
export type { AdminAd, AdminCoupon, AdminOrder, AdminStore, AdminUser } from "./admin-data-types";
export { AdminDataError, dataMode, hasDbUrl, isAdminDataError } from "./admin-data-core";
export { fetchAnnouncement, updateAnnouncement } from "./admin-announcement-data";
export { getAdminStore, loadAdminStoreFromDisk, saveAdminStoreToDisk } from "./admin-store";

/**
 * Admin data access.
 *
 * ── Two backends, one rule ────────────────────────────────────────────────
 *
 * 1. **PostgreSQL (Prisma)** — the source of truth whenever `DATABASE_URL` (or
 *    a Vercel Postgres alias) is configured. Every mutation is a real query.
 *
 * 2. **A single JSON file** — a self-contained backend for local development
 *    and the offline test suite, used *only* when no database is configured.
 *    It is not a cache of the database and never runs alongside it.
 *
 * The rule that matters: **a database failure is never reported as success.**
 * The previous implementation caught every Prisma error, applied the change to
 * `globalThis` memory instead, and returned `true`. Combined with serverless
 * execution — where each invocation gets its own `globalThis` and its own
 * `/tmp` — that produced exactly the reported symptoms: an operation that
 * "succeeded", persisted nowhere, and reverted on the next request.
 *
 * It also merged *four* copies of the JSON file (canonical, backup, `/tmp`
 * backup and the committed repo file) on every read. Because the merge was a
 * plain union with no tombstones for ads or coupons, a row deleted from one
 * copy came straight back from another — so deleted ads and coupons
 * reappeared. There is now exactly one file, written atomically, and no
 * union-merge at all.
 *
 * When Postgres *is* configured but unreachable, callers get an
 * {@link AdminDataError} the routes turn into a real HTTP error. That is the
 * point: the admin should see "the database rejected this", not a green toast
 * over silently-lost data.
 */

/**
 * Is this account entitled to Pro right now?
 *
 * An expiry date governs whenever present, so three cases collapse into one
 * rule: an admin grant expires on schedule instead of lasting forever, a
 * 24-hour grace window works without also flipping a boolean, and a revoked
 * account (both fields cleared) is simply not Pro. Legacy rows with
 * `isPro: true` and no expiry are treated as lifetime Pro.
 */
export function isProEffective(user: {
  isPro?: boolean | null;
  proExpiresAt?: string | Date | null;
}): boolean {
  if (user.proExpiresAt) {
    const expires = new Date(user.proExpiresAt).getTime();
    if (!Number.isNaN(expires)) return expires > Date.now();
  }
  return Boolean(user.isPro);
}

// ─────────────────────────────────────────────────────────────────────────
// Orders
// ─────────────────────────────────────────────────────────────────────────

export { computePlanDurationDays, calculatePlanExpiry, PLAN_DURATIONS_DAYS } from "./pro-duration";
import { computePlanDurationDays, calculatePlanExpiry } from "./pro-duration";

/** Placeholder for an order whose account no longer exists. */
export const DELETED_ACCOUNT_EMAIL = "(deleted account)";

function mapOrder(
  o: {
    id: string;
    planId: string;
    amount: unknown;
    currency: string;
    paymentMethod: string;
    senderPhone: string | null;
    status: string;
    createdAt: Date;
  },
  user?: { email: string; fullName: string | null; proExpiresAt: Date | null } | null
): AdminOrder {
  return {
    id: o.id,
    userEmail: user?.email || DELETED_ACCOUNT_EMAIL,
    userName: user?.fullName || (user ? "Customer" : "Deleted account"),
    planId: o.planId,
    amount: Number(o.amount),
    currency: o.currency,
    paymentMethod: o.paymentMethod,
    senderPhone: o.senderPhone,
    status: o.status as AdminOrder["status"],
    createdAt: o.createdAt.toISOString(),
    expiresAt: user?.proExpiresAt?.toISOString() || null,
  };
}

export async function createOrder(
  data: Omit<AdminOrder, "id" | "createdAt">
): Promise<AdminOrder> {
  const newOrder: AdminOrder = {
    ...data,
    id: `ord_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`,
    createdAt: new Date().toISOString(),
  };

  if (hasDbUrl()) {
    try {
      const user = await prisma.user.upsert({
        where: { email: data.userEmail },
        update: { fullName: data.userName },
        create: { email: data.userEmail, fullName: data.userName },
      });
      const created = await prisma.order.create({
        data: {
          id: newOrder.id,
          userId: user.id,
          planId: data.planId,
          amount: data.amount,
          currency: data.currency,
          paymentMethod: data.paymentMethod,
          senderPhone: data.senderPhone || null,
          status: data.status,
        },
      });
      newOrder.id = created.id;
      return newOrder;
    } catch (err) {
      // A customer's order must never be silently dropped.
      throw new AdminDataError("Could not save the order to the database.", err);
    }
  }

  ensureGlobals();
  globalThis.__mockOrders = [newOrder, ...globalThis.__mockOrders!];

  // Mirror into the user list so a customer is visible in /admin/users before
  // any review happens.
  if (data.userEmail) {
    recordOrUpdateUserInStore(data.userEmail, data.userName, newOrder.createdAt);
  }

  saveAdminStoreToDisk();
  return newOrder;
}

/**
 * Record or update a customer profile in the admin store so they are visible
 * in /admin/users before or after order processing.
 */
export function recordOrUpdateUserInStore(
  email: string,
  fullName?: string,
  createdAt?: string
): void {
  const cleanEmail = email.toLowerCase().trim();
  if (!cleanEmail || !cleanEmail.includes("@")) return;
  const store = getAdminStore();
  const existing = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (existing) {
    existing.ordersCount = (existing.ordersCount || 0) + 1;
    if (fullName && (!existing.fullName || existing.fullName === "Student")) {
      existing.fullName = fullName;
    }
  } else {
    store.users.unshift({
      id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      email: cleanEmail,
      fullName: fullName || cleanEmail.split("@")[0] || "Student",
      isPro: false,
      proPlan: null,
      proExpiresAt: null,
      isBanned: false,
      dailyAiCount: 0,
      createdAt: createdAt || new Date().toISOString(),
      ordersCount: 1,
    });
  }
}

export async function fetchAllOrders(options?: { take?: number; skip?: number }): Promise<AdminOrder[]> {
  if (hasDbUrl()) {
    let dbOrders;
    try {
      dbOrders = await prisma.order.findMany({
        orderBy: { createdAt: "desc" },
        ...(options?.take !== undefined ? { take: options.take } : {}),
        ...(options?.skip !== undefined ? { skip: options.skip } : {}),
      });
    } catch (err) {
      throw new AdminDataError("Could not load orders from the database.", err);
    }

    // Join the accounts in a second query rather than with `include: { user }`.
    // `Order.userId` is a required relation, so if a user is deleted between the
    // two reads Prisma treats the null relation as an inconsistent result and
    // throws — which turned "admin deletes a user while the orders page is
    // open" into a 500. Reading separately keeps the order visible either way.
    try {
      const userIds = Array.from(new Set(dbOrders.map((o) => o.userId)));
      const users = userIds.length
        ? await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, email: true, fullName: true, proExpiresAt: true },
          })
        : [];
      const byId = new Map(users.map((u) => [u.id, u]));
      return dbOrders.map((o) => mapOrder(o, byId.get(o.userId)));
    } catch (err) {
      throw new AdminDataError("Could not load order customers from the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  const all = globalThis.__mockOrders || [];
  const skipped = options?.skip ? all.slice(options.skip) : all;
  return options?.take !== undefined ? skipped.slice(0, options.take) : skipped;
}

/**
 * Approve an order and grant Pro in one transaction.
 *
 * Order status and entitlement move together or not at all — the previous
 * separate writes were how an order could read APPROVED while its owner still
 * had no access.
 */
export async function approveOrderById(orderId: string): Promise<boolean> {
  if (hasDbUrl()) {
    // Deliberately no `include: { user }` — `userId` is all this needs, and
    // joining a required relation it does not use is a needless way to fail.
    let order;
    try {
      order = await prisma.order.findUnique({ where: { id: orderId } });
    } catch (err) {
      throw new AdminDataError("Could not read the order from the database.", err);
    }
    if (!order) return false;

    const expires = calculatePlanExpiry(order.planId);

    try {
      await prisma.$transaction([
        prisma.order.update({
          where: { id: orderId },
          data: { status: "APPROVED", reviewedAt: new Date() },
        }),
        prisma.user.update({
          where: { id: order.userId },
          data: { isPro: true, proPlan: order.planId, proExpiresAt: expires },
        }),
      ]);
    } catch (err) {
      throw new AdminDataError("Could not approve the order in the database.", err);
    }
    return true;
  }

  loadAdminStoreFromDisk();
  const target = globalThis.__mockOrders?.find((o) => o.id === orderId);
  if (!target) return false;

  const expires = calculatePlanExpiry(target.planId);
  target.status = "APPROVED";
  target.expiresAt = expires.toISOString();

  const store = getAdminStore();
  const existing = store.users.find(
    (u) => u.email.toLowerCase() === (target.userEmail || "").toLowerCase()
  );
  if (existing) {
    existing.isPro = true;
    existing.proPlan = target.planId;
    existing.proExpiresAt = expires.toISOString();
  } else if (target.userEmail) {
    store.users.unshift({
      id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      email: target.userEmail.toLowerCase().trim(),
      fullName: target.userName || "Student",
      isPro: true,
      proPlan: target.planId,
      proExpiresAt: expires.toISOString(),
      isBanned: false,
      dailyAiCount: 0,
      createdAt: target.createdAt || new Date().toISOString(),
      ordersCount: 1,
    });
  }

  saveAdminStoreToDisk();
  return true;
}

/**
 * Reject an order. If it was the account's last approved order, Pro is revoked
 * too — otherwise a rejected payment would leave a free subscription running.
 */
export async function rejectOrderById(orderId: string): Promise<boolean> {
  if (hasDbUrl()) {
    let order;
    try {
      order = await prisma.order.findUnique({ where: { id: orderId } });
    } catch (err) {
      throw new AdminDataError("Could not read the order from the database.", err);
    }
    if (!order) return false;

    // Only an APPROVED order can be the source of the user's Pro. Rejecting
    // a PENDING/other order must NOT revoke a manual or lifetime grant.
    const revokePro = order.status === "APPROVED";
    try {
      const stillApproved = await prisma.order.count({
        where: {
          userId: order.userId,
          status: "APPROVED",
          id: { not: orderId },
        },
      });

      const ops: Prisma.PrismaPromise<unknown>[] = [
        prisma.order.update({
          where: { id: orderId },
          data: { status: "REJECTED", reviewedAt: new Date() },
        }),
      ];
      if (revokePro && stillApproved === 0) {
        ops.push(
          prisma.user.update({
            where: { id: order.userId },
            data: { isPro: false, proPlan: null, proExpiresAt: null },
          })
        );
      }
      await prisma.$transaction(ops);
    } catch (err) {
      throw new AdminDataError("Could not reject the order in the database.", err);
    }
    return true;
  }

  loadAdminStoreFromDisk();
  const target = globalThis.__mockOrders?.find((o) => o.id === orderId);
  if (!target) return false;
  // Capture the prior status BEFORE we overwrite it: only an order that was
  // APPROVED could be the source of the user's Pro entitlement.
  const revokePro = target.status === "APPROVED";
  target.status = "REJECTED";

  const stillApproved = (globalThis.__mockOrders || []).some(
    (o) =>
      o.id !== orderId &&
      o.status === "APPROVED" &&
      o.userEmail?.toLowerCase() === target.userEmail?.toLowerCase()
  );
  if (revokePro && !stillApproved) {
    const user = getAdminStore().users.find(
      (u) => u.email.toLowerCase() === (target.userEmail || "").toLowerCase()
    );
    if (user) {
      user.isPro = false;
      user.proPlan = null;
      user.proExpiresAt = null;
    }
  }

  saveAdminStoreToDisk();
  return true;
}

// ─────────────────────────────────────────────────────────────────────────
// Sponsored ads
// ─────────────────────────────────────────────────────────────────────────

function mapAd(a: {
  id: string;
  advertiserName: string;
  title: string;
  description: string | null;
  imageUrl: string;
  targetUrl: string;
  placement: string;
  impressions: number;
  clicks: number;
  isActive: boolean;
  startDate: Date;
  endDate: Date | null;
}): AdminAd {
  return {
    id: a.id,
    advertiserName: a.advertiserName,
    title: a.title,
    description: a.description,
    imageUrl: a.imageUrl,
    targetUrl: a.targetUrl,
    placement: a.placement as AdminAd["placement"],
    impressions: a.impressions,
    clicks: a.clicks,
    isActive: a.isActive,
    startDate: a.startDate.toISOString(),
    endDate: a.endDate?.toISOString() || null,
  };
}

export async function fetchAllAds(): Promise<AdminAd[]> {
  if (hasDbUrl()) {
    try {
      const dbAds = await prisma.sponsoredAd.findMany({
        orderBy: { createdAt: "desc" },
      });
      return dbAds.map(mapAd);
    } catch (err) {
      throw new AdminDataError("Could not load ads from the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  return globalThis.__mockAds || [];
}

/**
 * The single ad eligible for a public slot: active, already started, and not
 * past its end date. Deleted rows are hard-deleted, so they cannot appear.
 */
export function pickLiveAd(ads: AdminAd[], placement: AdminAd["placement"]): AdminAd | null {
  const now = Date.now();
  return (
    ads.find((a) => {
      if (!a.isActive || a.placement !== placement) return false;
      if (a.startDate && new Date(a.startDate).getTime() > now) return false;
      if (a.endDate && new Date(a.endDate).getTime() < now) return false;
      return true;
    }) || null
  );
}

export async function createNewAd(
  data: Omit<AdminAd, "id" | "impressions" | "clicks">
): Promise<AdminAd> {
  const newAd: AdminAd = {
    ...data,
    id: `ad_${Date.now().toString(36)}`,
    impressions: 0,
    clicks: 0,
  };

  if (hasDbUrl()) {
    try {
      const created = await prisma.sponsoredAd.create({
        data: {
          id: newAd.id,
          advertiserName: data.advertiserName,
          title: data.title,
          description: data.description,
          imageUrl: data.imageUrl,
          targetUrl: data.targetUrl,
          placement: data.placement,
          isActive: data.isActive,
          startDate: new Date(data.startDate),
          endDate: data.endDate ? new Date(data.endDate) : null,
        },
      });
      newAd.id = created.id;
      return newAd;
    } catch (err) {
      throw new AdminDataError("Could not save the ad to the database.", err);
    }
  }

  ensureGlobals();
  globalThis.__mockAds = [newAd, ...globalThis.__mockAds!];
  saveAdminStoreToDisk();
  return newAd;
}

export async function toggleAdActive(id: string, isActive: boolean): Promise<boolean> {
  if (hasDbUrl()) {
    try {
      // updateMany: absent rows report 0 instead of throwing P2025, so the
      // caller can distinguish "not found" from "database is down".
      const res = await prisma.sponsoredAd.updateMany({
        where: { id },
        data: { isActive },
      });
      return res.count > 0;
    } catch (err) {
      throw new AdminDataError("Could not update the ad in the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  const target = globalThis.__mockAds?.find((a) => a.id === id);
  if (!target) return false;
  target.isActive = isActive;
  saveAdminStoreToDisk();
  return true;
}

export async function deleteAdById(id: string): Promise<boolean> {
  if (hasDbUrl()) {
    try {
      const res = await prisma.sponsoredAd.deleteMany({ where: { id } });
      return res.count > 0;
    } catch (err) {
      throw new AdminDataError("Could not delete the ad from the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  const before = (globalThis.__mockAds || []).length;
  globalThis.__mockAds = (globalThis.__mockAds || []).filter((a) => a.id !== id);
  const deleted = globalThis.__mockAds.length < before;
  saveAdminStoreToDisk();
  return deleted;
}

// ─────────────────────────────────────────────────────────────────────────
// Coupons
// ─────────────────────────────────────────────────────────────────────────

function mapCoupon(c: {
  id: string;
  code: string;
  discountPercent: number;
  freeDays: number;
  maxUses: number;
  usedCount: number;
  expiresAt: Date | null;
  isActive: boolean;
}): AdminCoupon {
  return {
    id: c.id,
    code: c.code,
    discountPercent: c.discountPercent,
    trialDays: c.freeDays,
    maxUses: c.maxUses,
    usedCount: c.usedCount,
    expiresAt: c.expiresAt?.toISOString() || null,
    isActive: c.isActive,
  };
}

export async function fetchAllCoupons(): Promise<AdminCoupon[]> {
  if (hasDbUrl()) {
    try {
      const dbCoupons = await prisma.coupon.findMany({
        orderBy: { createdAt: "desc" },
      });
      return dbCoupons.map(mapCoupon);
    } catch (err) {
      throw new AdminDataError("Could not load coupons from the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  return globalThis.__mockCoupons || [];
}

export async function createNewCoupon(
  data: Omit<AdminCoupon, "id" | "usedCount">
): Promise<AdminCoupon> {
  const newCoupon: AdminCoupon = {
    ...data,
    code: data.code.toUpperCase(),
    id: `cpn_${Date.now().toString(36)}`,
    usedCount: 0,
  };

  if (hasDbUrl()) {
    try {
      const created = await prisma.coupon.create({
        data: {
          id: newCoupon.id,
          code: newCoupon.code,
          discountPercent: data.discountPercent,
          freeDays: data.trialDays,
          maxUses: data.maxUses ?? 100,
          isActive: data.isActive,
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        },
      });
      return mapCoupon(created);
    } catch (err) {
      throw new AdminDataError(
        "Could not save the coupon to the database. Is this code already in use?",
        err
      );
    }
  }

  ensureGlobals();
  // Reject duplicates the way the DB's unique index would, so the two backends
  // behave identically.
  if (globalThis.__mockCoupons!.some((c) => c.code.toUpperCase() === newCoupon.code)) {
    throw new AdminDataError("A coupon with this code already exists.");
  }
  globalThis.__mockCoupons = [newCoupon, ...globalThis.__mockCoupons!];
  saveAdminStoreToDisk();
  return newCoupon;
}

export async function deleteCouponById(id: string): Promise<boolean> {
  if (hasDbUrl()) {
    try {
      const res = await prisma.coupon.deleteMany({ where: { id } });
      return res.count > 0;
    } catch (err) {
      throw new AdminDataError("Could not delete the coupon from the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  const before = (globalThis.__mockCoupons || []).length;
  globalThis.__mockCoupons = (globalThis.__mockCoupons || []).filter((c) => c.id !== id);
  const deleted = globalThis.__mockCoupons.length < before;
  saveAdminStoreToDisk();
  return deleted;
}

// ─────────────────────────────────────────────────────────────────────────
// Users
// ─────────────────────────────────────────────────────────────────────────

export async function fetchAllUsers(
  searchQuery?: string,
  filter?: string
): Promise<AdminUser[]> {
  if (hasDbUrl()) {
    const where: Prisma.UserWhereInput = {};
    if (searchQuery && searchQuery.trim()) {
      const q = searchQuery.trim();
      where.OR = [
        { email: { contains: q, mode: "insensitive" } },
        { fullName: { contains: q, mode: "insensitive" } },
        { id: { contains: q, mode: "insensitive" } },
      ];
    }
    // `pro` / `free` are entitlement questions, not column reads — an expired
    // subscription is not Pro — so they are applied after mapping.
    if (filter === "banned") where.isBanned = true;

    let dbUsers;
    try {
      dbUsers = await prisma.user.findMany({
        where,
        include: { _count: { select: { orders: true } } },
        orderBy: { createdAt: "desc" },
      });
    } catch (err) {
      throw new AdminDataError("Could not load users from the database.", err);
    }

    let mapped: AdminUser[] = dbUsers.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName || "Student",
      isPro: isProEffective(u),
      proPlan: u.proPlan,
      proExpiresAt: u.proExpiresAt ? u.proExpiresAt.toISOString() : null,
      isBanned: u.isBanned || false,
      bannedAt: u.bannedAt ? u.bannedAt.toISOString() : null,
      dailyAiCount: u.dailyAiCount,
      referralSource: u.referralSource,
      createdAt: u.createdAt.toISOString(),
      ordersCount: u._count.orders,
    }));

    if (filter === "pro") mapped = mapped.filter((u) => u.isPro);
    else if (filter === "free") mapped = mapped.filter((u) => !u.isPro);
    return mapped;
  }

  loadAdminStoreFromDisk();

  // Reconcile: anything with an order should be visible as a user, even if the
  // row predates the user table in this store.
  reconcileUsersFromOrders();

  let results = applyUserTombstones(globalThis.__mockUsers || []);

  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    results = results.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
    );
  }

  if (filter === "pro") results = results.filter((u) => isProEffective(u));
  else if (filter === "free") results = results.filter((u) => !isProEffective(u));
  else if (filter === "banned") results = results.filter((u) => u.isBanned);

  // Report entitlement the same way the database branch does: through
  // `isProEffective`. Returning the raw flag here made the two backends answer
  // "is this user Pro?" differently — a lapsed subscription looked active in
  // one mode and expired in the other.
  return results.map((u) => ({ ...u, isPro: isProEffective(u) }));
}

function reconcileUsersFromOrders(): void {
  const orders = globalThis.__mockOrders || [];
  if (orders.length === 0) return;

  const byEmail = new Map<string, AdminOrder[]>();
  for (const ord of orders) {
    if (!ord.userEmail || !ord.userEmail.includes("@")) continue;
    const email = ord.userEmail.toLowerCase().trim();
    byEmail.set(email, [...(byEmail.get(email) || []), ord]);
  }

  ensureGlobals();
  const users = globalThis.__mockUsers!;
  let changed = false;

  for (const [email, userOrders] of byEmail.entries()) {
    if (globalThis.__deletedUserKeys?.has(email)) continue;
    const existing = users.find((u) => u.email.toLowerCase() === email);
    const sorted = [...userOrders].sort((a, b) =>
      (b.createdAt || "").localeCompare(a.createdAt || "")
    );
    const approved = sorted.find((o) => o.status === "APPROVED");
    const latest = sorted[0] ?? userOrders[0];

    if (!existing) {
      users.unshift({
        id: `usr_${Buffer.from(email).toString("hex").slice(0, 12)}`,
        email,
        fullName: latest.userName || email.split("@")[0] || "Student",
        isPro: false,
        proPlan: approved ? approved.planId : null,
        proExpiresAt: approved?.expiresAt || null,
        isBanned: false,
        dailyAiCount: 0,
        createdAt: latest.createdAt || new Date().toISOString(),
        ordersCount: userOrders.length,
      });
      changed = true;
    } else {
      if ((existing.ordersCount || 0) < userOrders.length) {
        existing.ordersCount = userOrders.length;
        changed = true;
      }
      if (approved && !isProEffective(existing)) {
        existing.proPlan = approved.planId;
        existing.proExpiresAt = approved.expiresAt || existing.proExpiresAt;
        changed = true;
      }
    }
  }

  if (changed) saveAdminStoreToDisk();
}

export async function updateUserProStatus(
  userId: string,
  isPro: boolean,
  planId: string = "semester",
  durationDays?: number,
  email?: string
): Promise<boolean> {
  const days = durationDays ?? computePlanDurationDays(planId);
  const expiresAt = isPro ? new Date(Date.now() + days * 86_400_000) : null;
  const cleanEmail = email ? email.trim().toLowerCase() : null;

  if (hasDbUrl()) {
    try {
      const res = await prisma.user.updateMany({
        where: {
          OR: [
            { id: userId },
            ...(cleanEmail ? [{ email: cleanEmail }] : []),
          ],
        },
        data: {
          isPro,
          proPlan: isPro ? planId : null,
          proExpiresAt: expiresAt,
        },
      });
      return res.count > 0;
    } catch (err) {
      throw new AdminDataError("Could not update the subscription in the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  const user = globalThis.__mockUsers?.find(
    (u) => u.id === userId || (cleanEmail && u.email.toLowerCase() === cleanEmail)
  );
  if (!user) return false;
  user.isPro = isPro;
  user.proPlan = isPro ? planId : null;
  user.proExpiresAt = expiresAt ? expiresAt.toISOString() : null;
  saveAdminStoreToDisk();
  return true;
}

/**
 * Grant or clear a 24-hour grace window.
 *
 * Persisted as a real `proExpiresAt`, so it survives a logout, a re-login and
 * a new device — the previous version kept it in `localStorage` only, and
 * `logout()` wiped it.
 */
export async function grantGracePro(
  userId: string,
  hours = 24,
  planId = "semester"
): Promise<{ ok: boolean; proExpiresAt: string }> {
  const expiresAt = new Date(Date.now() + hours * 3_600_000);

  if (hasDbUrl()) {
    try {
      const res = await prisma.user.updateMany({
        where: { id: userId },
        data: { proPlan: planId, proExpiresAt: expiresAt },
      });
      return { ok: res.count > 0, proExpiresAt: expiresAt.toISOString() };
    } catch (err) {
      throw new AdminDataError("Could not grant the grace period in the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  const user = globalThis.__mockUsers?.find((u) => u.id === userId);
  if (!user) return { ok: false, proExpiresAt: expiresAt.toISOString() };
  user.proPlan = planId;
  user.proExpiresAt = expiresAt.toISOString();
  saveAdminStoreToDisk();
  return { ok: true, proExpiresAt: expiresAt.toISOString() };
}

export async function toggleUserBan(userId: string, isBanned: boolean): Promise<boolean> {
  if (hasDbUrl()) {
    try {
      const res = await prisma.user.updateMany({
        where: { id: userId },
        data: { isBanned, bannedAt: isBanned ? new Date() : null },
      });
      return res.count > 0;
    } catch (err) {
      throw new AdminDataError("Could not update the ban in the database.", err);
    }
  }

  loadAdminStoreFromDisk();
  const user = globalThis.__mockUsers?.find((u) => u.id === userId);
  if (!user) return false;
  user.isBanned = isBanned;
  user.bannedAt = isBanned ? new Date().toISOString() : null;
  saveAdminStoreToDisk();
  return true;
}

/**
 * Delete an account.
 *
 * Always records a tombstone, so the order→customer reconciliation cannot
 * recreate the row on the next read — and returns `true` for "this account no
 * longer exists", including when it was already gone. The old version returned
 * `false` for a row that only existed as an order-derived customer *after*
 * writing the tombstone, which is precisely the reported "can't delete user
 * … but it was deleted after I reloaded" contradiction.
 */
export async function deleteUser(userId: string, email?: string): Promise<boolean> {
  const cleanEmail = email?.toLowerCase().trim();

  ensureGlobals();
  if (cleanEmail) globalThis.__deletedUserKeys!.add(cleanEmail);
  if (userId) globalThis.__deletedUserKeys!.add(userId);

  if (hasDbUrl()) {
    try {
      if (cleanEmail) {
        await prisma.user.deleteMany({ where: { email: cleanEmail } });
      } else {
        await prisma.user.deleteMany({ where: { id: userId } });
      }
    } catch (err) {
      throw new AdminDataError("Could not delete the account from the database.", err);
    }
  } else {
    globalThis.__mockUsers = (globalThis.__mockUsers || []).filter((u) => {
      if (cleanEmail && u.email.toLowerCase() === cleanEmail) return false;
      if (!cleanEmail && u.id === userId) return false;
      return true;
    });
  }

  saveAdminStoreToDisk();
  return true;
}
