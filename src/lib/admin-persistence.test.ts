import { describe, it, expect } from "vitest";
import {
  DEFAULT_ANNOUNCEMENT,
  createNewAd,
  createNewCoupon,
  createOrder,
  deleteAdById,
  deleteCouponById,
  deleteUser,
  fetchAllAds,
  fetchAllCoupons,
  fetchAllOrders,
  fetchAllUsers,
  fetchAnnouncement,
  grantGracePro,
  isProEffective,
  loadAdminStoreFromDisk,
  rejectOrderById,
  approveOrderById,
  toggleUserBan,
  updateAnnouncement,
  updateUserProStatus,
} from "./admin-data";
import { loginStudentUser, restoreOrUpsertUser, sanitizeAuthUser } from "./user-auth";

/**
 * Regression suite for the admin-panel persistence failures.
 *
 * Each test names the concrete symptom it locks down, because every one of
 * these was reported from the live site and every one had a distinct cause.
 */

let counter = 0;
const uniq = (label: string) => `${label}_${Date.now().toString(36)}_${counter++}`;

/**
 * Create an account through the public restore path, so the fixture lands in
 * whichever backend is active. Writing straight into `getAdminStore()` only
 * works when the file store is in use; with a database configured the reads go
 * to Postgres and the seeded user would be invisible.
 */
async function seedUser(overrides: { fullName?: string } = {}) {
  return restoreOrUpsertUser({
    id: uniq("usr"),
    email: `${uniq("user")}@test.app`,
    fullName: overrides.fullName ?? "Seeded Student",
  });
}

describe("Admin persistence: entitlement model", () => {
  it("treats an expiry date as authoritative over the isPro flag", () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();

    // An unexpired window is Pro even without the flag — this is how a 24-hour
    // grace period works without a second boolean to keep in sync.
    expect(isProEffective({ isPro: false, proExpiresAt: future })).toBe(true);
    // An expired window is Free even while the flag is still set. Previously a
    // lapsed subscription stayed Pro forever.
    expect(isProEffective({ isPro: true, proExpiresAt: past })).toBe(false);
    // Legacy rows with no expiry fall back to the flag.
    expect(isProEffective({ isPro: true, proExpiresAt: null })).toBe(true);
    expect(isProEffective({ isPro: false, proExpiresAt: null })).toBe(false);
  });

  it("persists a 24h grace window and lets it lapse", async () => {
    const user = await seedUser();

    const granted = await grantGracePro(user.id, 24);
    expect(granted.ok).toBe(true);

    const active = (await fetchAllUsers()).find((u) => u.id === user.id);
    expect(active?.isPro).toBe(true);
    expect(active?.proExpiresAt).toBeTruthy();
    expect(new Date(active!.proExpiresAt!).getTime()).toBeGreaterThan(Date.now());

    // Same account, an already-lapsed window: it must read as Free.
    await grantGracePro(user.id, -1);
    const lapsed = (await fetchAllUsers()).find((u) => u.id === user.id);
    expect(lapsed?.isPro).toBe(false);
  });
});

describe("Admin persistence: bans", () => {
  it("records when a ban was applied and blocks login", async () => {
    const user = await seedUser();

    expect(await toggleUserBan(user.id, true)).toBe(true);

    const banned = (await fetchAllUsers(undefined, "banned")).find((u) => u.id === user.id);
    expect(banned).toBeDefined();
    expect(banned?.isBanned).toBe(true);
    expect(banned?.bannedAt).toBeTruthy();

    const attempt = await loginStudentUser({ email: user.email });
    expect(attempt.ok).toBe(false);
    expect(attempt.errorCode).toBe("BANNED");

    expect(await toggleUserBan(user.id, false)).toBe(true);
    const unbanned = (await fetchAllUsers()).find((u) => u.id === user.id);
    expect(unbanned?.isBanned).toBe(false);
    expect(unbanned?.bannedAt).toBeNull();
  });

  it("does not let a client-supplied session lift a ban or revoke Pro", async () => {
    // This is the privilege bug behind "ban reverts on reload" and "promote to
    // Pro disappears": the browser POSTs its cached session on every page load,
    // and the old restore wrote those values straight over the row.
    const user = await seedUser();
    // Ban and grant Pro through the real paths, so the fixture is genuine.
    expect(await toggleUserBan(user.id, true)).toBe(true);
    expect(await updateUserProStatus(user.id, true, "annual", 30)).toBe(true);

    const restored = await restoreOrUpsertUser({
      id: user.id,
      email: user.email,
      fullName: "Renamed By Client",
      // A stale browser session that believes it is a free, unbanned account.
      isPro: false,
      proPlan: null,
      proExpiresAt: null,
    });

    expect(restored.isBanned).toBe(true);
    expect(restored.isPro).toBe(true);
    expect(restored.proPlan).toBe("annual");

    // And it is durable, not just the returned value.
    const persisted = (await fetchAllUsers()).find((u) => u.id === user.id);
    expect(persisted?.isBanned).toBe(true);
    expect(persisted?.isPro).toBe(true);
  });

  it("never hands the password hash to the browser", () => {
    // Every auth route serialises through this before responding. The hash used
    // to be returned by login/register/me and cached in localStorage.
    const safe = sanitizeAuthUser({
      id: "usr_1",
      email: "a@b.c",
      passwordHash: "salt:hash",
      isPro: false,
    });

    expect("passwordHash" in safe).toBe(false);
    expect(safe.email).toBe("a@b.c");
    // The field is gone entirely, not merely undefined.
    expect(Object.keys(sanitizeAuthUser({ passwordHash: "x" }))).toHaveLength(0);
  });

  it("still fills in a missing display name from a client session", async () => {
    const user = await seedUser({ fullName: "Student" });

    const restored = await restoreOrUpsertUser({
      id: user.id,
      email: user.email,
      fullName: "Real Name",
    });

    expect(restored.fullName).toBe("Real Name");
  });
});

describe("Admin persistence: deletes are truthful and final", () => {
  it("reports success and keeps the account gone across a reload", async () => {
    const user = await seedUser();

    expect(await deleteUser(user.id, user.email)).toBe(true);
    expect((await fetchAllUsers()).some((u) => u.id === user.id)).toBe(false);

    // Re-reading from disk must not resurrect them.
    loadAdminStoreFromDisk();
    expect((await fetchAllUsers()).some((u) => u.email === user.email)).toBe(false);
  });

  it("does not recreate a deleted customer from their order history", async () => {
    // The reported contradiction was a "can't delete user" error *alongside* the
    // user actually being gone: the tombstone was written, then the read
    // reconciled the customer back from `orders` — or the call reported failure
    // for a row it had just removed. Both halves are asserted here.
    const email = `${uniq("buyer")}@test.app`;
    const order = await createOrder({
      userEmail: email,
      userName: "Buyer",
      planId: "term",
      amount: 500,
      currency: "EGP",
      paymentMethod: "instapay",
      senderPhone: "01000000000",
      status: "PENDING",
    });
    expect(order.id).toBeTruthy();
    expect((await fetchAllUsers()).some((u) => u.email === email)).toBe(true);

    expect(await deleteUser("", email)).toBe(true);

    loadAdminStoreFromDisk();
    expect((await fetchAllUsers()).some((u) => u.email === email)).toBe(false);

    // Deleting twice is still success — the button must be safe to click again.
    expect(await deleteUser("", email)).toBe(true);
    expect((await fetchAllUsers()).some((u) => u.email === email)).toBe(false);
  });

  it("keeps a deleted ad deleted after re-reading from disk", async () => {
    const ad = await createNewAd({
      advertiserName: "Sponsor",
      title: "Banner",
      description: null,
      imageUrl: "https://example.com/a.png",
      targetUrl: "https://example.com",
      placement: "SIDEBAR",
      isActive: true,
      startDate: new Date().toISOString(),
      endDate: null,
    });

    expect((await fetchAllAds()).some((a) => a.id === ad.id)).toBe(true);
    expect(await deleteAdById(ad.id)).toBe(true);

    // The old reader merged four copies of the store file, so a row deleted
    // from one copy came back from another — this is the "deleted ad
    // reappears" report.
    loadAdminStoreFromDisk();
    expect((await fetchAllAds()).some((a) => a.id === ad.id)).toBe(false);
  });

  it("keeps a created coupon after re-reading from disk", async () => {
    const code = uniq("SAVE").toUpperCase();
    const coupon = await createNewCoupon({
      code,
      discountPercent: 25,
      trialDays: 0,
      maxUses: 10,
      expiresAt: null,
      isActive: true,
    });

    loadAdminStoreFromDisk();
    const found = (await fetchAllCoupons()).find((c) => c.code === code);
    expect(found).toBeDefined();
    expect(found?.id).toBe(coupon.id);

    expect(await deleteCouponById(coupon.id)).toBe(true);
    loadAdminStoreFromDisk();
    expect((await fetchAllCoupons()).some((c) => c.id === coupon.id)).toBe(false);
  });
});

describe("Admin persistence: announcement", () => {
  it("starts inactive so a deploy cannot switch the banner on", () => {
    expect(DEFAULT_ANNOUNCEMENT.isActive).toBe(false);
  });

  it("round-trips through the store and survives a reload", async () => {
    const message = `Published copy ${uniq("msg")}`;
    const updated = await updateAnnouncement({
      isActive: true,
      messageAr: message,
      messageEn: message,
      type: "info",
    });

    expect(updated.id).toBe("global");
    expect(updated.isActive).toBe(true);

    loadAdminStoreFromDisk();
    const reloaded = await fetchAnnouncement();
    expect(reloaded.isActive).toBe(true);
    expect(reloaded.messageEn).toBe(message);
    expect(reloaded.type).toBe("info");
  });

  it("keeps one canonical id so every caller reads the same row", async () => {
    await updateAnnouncement({ isActive: true, messageEn: "single source" });
    const a = await fetchAnnouncement();
    const b = await fetchAnnouncement();
    expect(a.id).toBe("global");
    expect(b.messageEn).toBe(a.messageEn);
  });
});

describe("Admin persistence: order approval", () => {
  it("grants Pro on approval and revokes it when the only order is rejected", async () => {
    const email = `${uniq("payer")}@test.app`;
    const order = await createOrder({
      userEmail: email,
      userName: "Payer",
      planId: "monthly",
      amount: 200,
      currency: "EGP",
      paymentMethod: "instapay",
      senderPhone: "01111111111",
      status: "PENDING",
    });

    expect(await approveOrderById(order.id)).toBe(true);

    const approved = (await fetchAllOrders()).find((o) => o.id === order.id);
    expect(approved?.status).toBe("APPROVED");

    const proUser = (await fetchAllUsers()).find((u) => u.email === email);
    expect(proUser?.isPro).toBe(true);
    expect(proUser?.proPlan).toBe("monthly");

    // Rejecting the one approved order must also drop entitlement, otherwise a
    // rejected payment leaves a free subscription running.
    expect(await rejectOrderById(order.id)).toBe(true);

    const afterReject = (await fetchAllUsers()).find((u) => u.email === email);
    expect(afterReject?.isPro).toBe(false);
  });

  it("reports a missing order instead of claiming success", async () => {
    expect(await approveOrderById("ord_does_not_exist")).toBe(false);
    expect(await rejectOrderById("ord_does_not_exist")).toBe(false);
  });
});
