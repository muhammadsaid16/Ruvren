import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  isAuthorizedAdminEmail,
  signAdminSession,
  verifyAdminSession,
  verifyAdminHeaderKey,
} from "./admin-auth";
import {
  computePlanDurationDays,
  fetchAllOrders,
  createOrder,
  approveOrderById,
  rejectOrderById,
  createNewAd,
  toggleAdActive,
  deleteAdById,
  createNewCoupon,
  deleteCouponById,
} from "./admin-data";

describe("Admin Auth & Cryptographic Sessions", () => {
  const originalSecret = process.env.ADMIN_SECRET_KEY;

  beforeAll(() => {
    process.env.ADMIN_SECRET_KEY = "super-secure-unit-test-secret-key-12345";
  });

  afterAll(() => {
    process.env.ADMIN_SECRET_KEY = originalSecret;
  });

  it("authorizes predefined admin emails correctly", () => {
    expect(isAuthorizedAdminEmail("newmosaeed@gmail.com")).toBe(true);
    expect(isAuthorizedAdminEmail("NEWMOSAeed@gmail.com")).toBe(true);
    expect(isAuthorizedAdminEmail("seif10algaml@gmail.com")).toBe(true);
    expect(isAuthorizedAdminEmail("randomstudent@example.com")).toBe(false);
    expect(isAuthorizedAdminEmail("")).toBe(false);
    expect(isAuthorizedAdminEmail(null)).toBe(false);
  });

  it("signs and verifies valid admin sessions with HMAC-SHA256", async () => {
    const token = await signAdminSession("newmosaeed@gmail.com");
    expect(token).toBeDefined();
    expect(token.split(":").length).toBe(3);

    const verified = await verifyAdminSession(token);
    expect(verified.valid).toBe(true);
    expect(verified.email).toBe("newmosaeed@gmail.com");
  });

  it("rejects forged or tampered session tokens", async () => {
    const validToken = await signAdminSession("newmosaeed@gmail.com");
    const [email, ts, sig] = validToken.split(":");

    // Tampered email with original signature
    const forgedEmailToken = `seif10algaml@gmail.com:${ts}:${sig}`;
    const res1 = await verifyAdminSession(forgedEmailToken);
    expect(res1.valid).toBe(false);

    // Tampered timestamp
    const forgedTsToken = `${email}:${Number(ts) + 5000}:${sig}`;
    const res2 = await verifyAdminSession(forgedTsToken);
    expect(res2.valid).toBe(false);

    // Modified signature
    const corruptedSig = sig.endsWith("00") ? sig.slice(0, -2) + "ff" : sig.slice(0, -2) + "00";
    const res3 = await verifyAdminSession(`${email}:${ts}:${corruptedSig}`);
    expect(res3.valid).toBe(false);

    // Old or expired timestamp (> 7 days)
    const oldTs = Date.now() - 8 * 24 * 60 * 60 * 1000;
    const res4 = await verifyAdminSession(`${email}:${oldTs}:${sig}`);
    expect(res4.valid).toBe(false);

    // Completely bogus string
    const res5 = await verifyAdminSession("bogus_token");
    expect(res5.valid).toBe(false);
  });

  it("verifies admin header key with timing-safe check", () => {
    expect(verifyAdminHeaderKey("super-secure-unit-test-secret-key-12345")).toBe(true);
    expect(verifyAdminHeaderKey("wrong-key")).toBe(false);
    expect(verifyAdminHeaderKey("")).toBe(false);
    expect(verifyAdminHeaderKey(null)).toBe(false);
  });
});

describe("Admin Data Operations & Plan Computations", () => {
  it("computes proper duration in days for each plan tier", () => {
    expect(computePlanDurationDays("monthly")).toBe(30);
    expect(computePlanDurationDays("term")).toBe(150);
    expect(computePlanDurationDays("semester")).toBe(150);
    expect(computePlanDurationDays("annual")).toBe(365);
  });

  it("can list, approve, and reject orders", async () => {
    const initialOrders = await fetchAllOrders();
    expect(Array.isArray(initialOrders)).toBe(true);

    const testOrder = await createOrder({
      userEmail: "test@ruvren.app",
      userName: "Test Student",
      planId: "term",
      amount: 500,
      currency: "EGP",
      paymentMethod: "instapay",
      senderPhone: "01012345678",
      status: "PENDING",
    });

    expect(testOrder.id).toBeDefined();

    const orders = await fetchAllOrders();
    expect(orders.length).toBeGreaterThan(0);

    const pending = orders.find((o) => o.id === testOrder.id);
    expect(pending).toBeDefined();

    if (pending) {
      const approved = await approveOrderById(pending.id);
      expect(approved).toBe(true);

      const refreshedAfterApproval = await fetchAllOrders();
      const approvedOrder = refreshedAfterApproval.find((o) => o.id === pending.id);
      expect(approvedOrder?.status).toBe("APPROVED");
      expect(approvedOrder?.expiresAt).toBeDefined();

      const rejected = await rejectOrderById(pending.id);
      expect(rejected).toBe(true);

      const refreshedAfterRejection = await fetchAllOrders();
      const rejectedOrder = refreshedAfterRejection.find((o) => o.id === pending.id);
      expect(rejectedOrder?.status).toBe("REJECTED");
    }
  }, 15000);

  it("can create, toggle, and delete ads", async () => {
    const newAd = await createNewAd({
      advertiserName: "Test Sponsor",
      title: "Test Ad Title",
      description: "Ad description",
      imageUrl: "https://example.com/test.png",
      targetUrl: "https://example.com",
      placement: "SIDEBAR",
      isActive: true,
      startDate: new Date().toISOString(),
    });

    expect(newAd.id).toBeDefined();
    expect(newAd.advertiserName).toBe("Test Sponsor");

    const toggled = await toggleAdActive(newAd.id, false);
    expect(toggled).toBe(true);

    const deleted = await deleteAdById(newAd.id);
    expect(deleted).toBe(true);
  }, 15000);

  it("can create and delete coupons", async () => {
    const coupon = await createNewCoupon({
      code: "TESTVIP",
      discountPercent: 75,
      trialDays: 14,
      maxUses: 50,
      isActive: true,
    });

    expect(coupon.id).toBeDefined();
    expect(coupon.code).toBe("TESTVIP");
    expect(coupon.discountPercent).toBe(75);

    const deleted = await deleteCouponById(coupon.id);
    expect(deleted).toBe(true);
  }, 15000);

  it("can list, filter, upgrade and ban users", async () => {
    const { fetchAllUsers, updateUserProStatus, toggleUserBan, getAdminStore, saveAdminStoreToDisk } =
      await import("./admin-data");

    // Seed our own fixture *and persist it*. A test run starts from an empty
    // store (admin-data.ts keeps unit tests off the repo's .admin_store.json),
    // and every read reloads from disk — so pushing onto `globalThis.__mockUsers`
    // without saving was not enough to be listed.
    const store = getAdminStore();
    if (!store.users.some((u) => u.id === "usr_test_1")) {
      store.users.push({
        id: "usr_test_1",
        email: "student@test.com",
        fullName: "طالب تجريبي",
        isPro: false,
        proPlan: null,
        proExpiresAt: null,
        isBanned: false,
        dailyAiCount: 0,
        createdAt: new Date().toISOString(),
      });
      saveAdminStoreToDisk();
    }

    // List all users
    const allUsers = await fetchAllUsers();
    expect(Array.isArray(allUsers)).toBe(true);
    expect(allUsers.length).toBeGreaterThan(0);

    const testUser = allUsers[0];

    // Search by email/name
    const searched = await fetchAllUsers(testUser.email);
    expect(searched.some((u) => u.id === testUser.id)).toBe(true);

    // Filter by pro / banned
    const proUsers = await fetchAllUsers(undefined, "pro");
    expect(proUsers.every((u) => u.isPro)).toBe(true);

    // Upgrade user Pro
    const upgraded = await updateUserProStatus(testUser.id, true, "semester", 150);
    expect(upgraded).toBe(true);

    // Ban and unban user
    const banned = await toggleUserBan(testUser.id, true);
    expect(banned).toBe(true);
    const bannedUsers = await fetchAllUsers(undefined, "banned");
    expect(bannedUsers.some((u) => u.id === testUser.id)).toBe(true);

    const unbanned = await toggleUserBan(testUser.id, false);
    expect(unbanned).toBe(true);
  }, 15000);

  it("can delete users by ID or email", async () => {
    const { fetchAllUsers, deleteUser, getAdminStore, saveAdminStoreToDisk } =
      await import("./admin-data");

    const store = getAdminStore();
    store.users.push({
      id: "usr_to_delete_1",
      email: "delete_me@test.com",
      fullName: "Delete Me",
      isPro: false,
      proPlan: null,
      proExpiresAt: null,
      isBanned: false,
      dailyAiCount: 0,
      createdAt: new Date().toISOString(),
    });
    store.users.push({
      id: "usr_to_delete_2",
      email: "delete_me2@test.com",
      fullName: "Delete Me 2",
      isPro: false,
      proPlan: null,
      proExpiresAt: null,
      isBanned: false,
      dailyAiCount: 0,
      createdAt: new Date().toISOString(),
    });
    saveAdminStoreToDisk();

    // Delete by ID
    const deletedById = await deleteUser("usr_to_delete_1");
    expect(deletedById).toBe(true);
    const usersAfterId = await fetchAllUsers();
    expect(usersAfterId.some((u) => u.id === "usr_to_delete_1")).toBe(false);

    // Delete by email
    const deletedByEmail = await deleteUser("", "delete_me2@test.com");
    expect(deletedByEmail).toBe(true);
    const usersAfterEmail = await fetchAllUsers();
    expect(usersAfterEmail.some((u) => u.email === "delete_me2@test.com")).toBe(false);
  }, 15000);

  it("reconciles and preserves customer users created via orders", async () => {
    const { createOrder, fetchAllUsers } = await import("./admin-data");

    const orderEmail = `order_customer_${Date.now()}@test.app`;
    const newOrder = await createOrder({
      userEmail: orderEmail,
      userName: "Order Student",
      planId: "term",
      amount: 450,
      currency: "EGP",
      paymentMethod: "instapay",
      senderPhone: "01099887766",
      status: "PENDING",
    });
    expect(newOrder.id).toBeDefined();

    const users = await fetchAllUsers();
    const user = users.find((u) => u.email.toLowerCase() === orderEmail.toLowerCase());
    expect(user).toBeDefined();
    expect(user?.fullName).toBe("Order Student");
    expect(user?.ordersCount).toBeGreaterThanOrEqual(1);
  }, 15000);

  it("computes 24h hourly analytics for Today view", async () => {
    const { getAnalyticsStats, recordPageView } = await import("./analytics");

    await recordPageView("/review", "192.168.1.55", "Mozilla/5.0");

    const todayStats = await getAnalyticsStats("today");
    expect(todayStats.isTodayView).toBe(true);
    expect(todayStats.timeline.length).toBe(24);
    expect(todayStats.totalViews).toBeGreaterThan(0);
    expect(todayStats.uniqueVisitors).toBeGreaterThan(0);
    expect(Array.isArray(todayStats.recentLogs)).toBe(true);
    expect(todayStats.recentLogs?.length).toBeGreaterThan(0);
  });
});
