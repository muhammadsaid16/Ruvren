import { describe, expect, it } from "vitest";
import {
  getValidCouponServer,
  priceAfterCoupon,
  consumeCouponUse,
} from "./coupon-server";
import {
  getAdminStore,
  saveAdminStoreToDisk,
  loadAdminStoreFromDisk,
} from "./admin-data";

function seedCoupon(overrides: Record<string, unknown> = {}) {
  loadAdminStoreFromDisk();
  const store = getAdminStore();
  const coupon = {
    id: `cpn_test_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    code: `TST${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    discountPercent: 50,
    trialDays: 0,
    maxUses: 100,
    usedCount: 0,
    expiresAt: null,
    isActive: true,
    ...overrides,
  };
  store.coupons.unshift(coupon);
  saveAdminStoreToDisk();
  return coupon;
}

describe("coupon server pricing", () => {
  it("prices 50% off a 500 EGP plan at 250", () => {
    expect(priceAfterCoupon(500, 50)).toBe(250);
  });

  it("ignores zero/negative discounts and floors at 1 EGP", () => {
    expect(priceAfterCoupon(500, 0)).toBe(500);
    expect(priceAfterCoupon(100, 100)).toBe(1);
  });

  it("validates an active coupon read-only (no use consumed)", async () => {
    const c = seedCoupon({});
    const valid = await getValidCouponServer(c.code.toLowerCase());
    expect(valid).toMatchObject({ code: c.code, discountPercent: 50 });
    expect(getAdminStore().coupons.find((x) => x.id === c.id)?.usedCount).toBe(0);
  });

  it("rejects inactive, exhausted, and expired coupons", async () => {
    const inactive = seedCoupon({ isActive: false });
    const exhausted = seedCoupon({ maxUses: 1, usedCount: 1 });
    const expired = seedCoupon({ expiresAt: new Date(Date.now() - 1000).toISOString() });
    expect(await getValidCouponServer(inactive.code)).toBeNull();
    expect(await getValidCouponServer(exhausted.code)).toBeNull();
    expect(await getValidCouponServer(expired.code)).toBeNull();
  });

  it("consumeCouponUse burns exactly one use at purchase time", async () => {
    const c = seedCoupon({});
    expect(await consumeCouponUse(c.code)).toBe(true);
    expect(getAdminStore().coupons.find((x) => x.id === c.id)?.usedCount).toBe(1);
    expect(await consumeCouponUse("nope-missing")).toBe(false);
  });

  it("never exceeds maxUses when redemptions arrive concurrently", async () => {
    const c = seedCoupon({ maxUses: 1 });
    const results = await Promise.all([
      consumeCouponUse(c.code),
      consumeCouponUse(c.code),
      consumeCouponUse(c.code),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(getAdminStore().coupons.find((x) => x.id === c.id)?.usedCount).toBe(1);
  });

  it("validate route leaves discount-code uses untouched (purchase consumes)", async () => {
    const c = seedCoupon({ discountPercent: 25, trialDays: 0 });
    const { POST } = await import("@/app/api/coupons/validate/route");
    const res = await POST(
      new Request("http://localhost/api/coupons/validate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: c.code }),
      })
    );
    expect(res.status).toBe(200);
    expect(getAdminStore().coupons.find((x) => x.id === c.id)?.usedCount).toBe(0);
  });

  it("refuses a trial code without a session, and does not burn a use", async () => {
    // The escalation this closes: the route used to read an email from the
    // request body and grant Pro to it. An anonymous caller must get nothing,
    // and must not cost the coupon owner a redemption either.
    const c = seedCoupon({ discountPercent: 0, trialDays: 7 });
    const { POST } = await import("@/app/api/coupons/validate/route");
    const res = await POST(
      new Request("http://localhost/api/coupons/validate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: c.code, userEmail: "victim@example.com" }),
      })
    );
    expect(res.status).toBe(401);
    expect(getAdminStore().coupons.find((x) => x.id === c.id)?.usedCount).toBe(0);
  });

  it("redeems a trial code for the signed-in account", async () => {
    const c = seedCoupon({ discountPercent: 0, trialDays: 7 });
    const { POST } = await import("@/app/api/coupons/validate/route");
    const { signUserToken } = await import("@/lib/user-auth");
    const token = signUserToken({ id: "user_real_1", email: "real@example.com" });
    const res = await POST(
      new Request("http://localhost/api/coupons/validate", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        // A body email that disagrees with the session must be ignored.
        body: JSON.stringify({ code: c.code, userEmail: "victim@example.com" }),
      })
    );
    expect(res.status).toBe(200);
    expect(getAdminStore().coupons.find((x) => x.id === c.id)?.usedCount).toBe(1);
  });

  it("ignores a forged or tampered session token", async () => {
    const c = seedCoupon({ discountPercent: 0, trialDays: 7 });
    const { POST } = await import("@/app/api/coupons/validate/route");
    const res = await POST(
      new Request("http://localhost/api/coupons/validate", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer forged:token:0:deadbeef" },
        body: JSON.stringify({ code: c.code }),
      })
    );
    expect(res.status).toBe(401);
    expect(getAdminStore().coupons.find((x) => x.id === c.id)?.usedCount).toBe(0);
  });
});
