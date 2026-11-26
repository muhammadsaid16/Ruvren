/**
 * Server-side coupon validation for purchase flows.
 * Unlike POST /api/coupons/validate (which increments usedCount at apply
 * time), this helper only READS validity so checkout can price correctly
 * without double-counting. Usage increment stays in the validate route.
 */
import { prisma } from "@/lib/prisma";
import { fetchAllCoupons, hasDbUrl, saveAdminStoreToDisk } from "@/lib/admin-data";

let fileCouponMutationQueue: Promise<void> = Promise.resolve();

export interface ValidCoupon {
  code: string;
  discountPercent: number;
  freeDays: number;
}

export async function getValidCouponServer(code?: string | null): Promise<ValidCoupon | null> {
  if (!code || typeof code !== "string" || !code.trim()) return null;
  const cleanCode = code.trim().toUpperCase();
  const now = new Date();

  if (hasDbUrl()) {
    try {
      const coupon = await prisma.coupon.findUnique({ where: { code: cleanCode } });
      if (!coupon) return null;
      if (!coupon.isActive) return null;
      if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) return null;
      if (coupon.expiresAt && now > coupon.expiresAt) return null;
      return {
        code: coupon.code,
        discountPercent: Math.max(0, Math.min(100, coupon.discountPercent)),
        freeDays: coupon.freeDays,
      };
    } catch {
      // Fail closed: consumeCouponUse fails closed on DB errors too.
      // Falling back to the JSON store here while consumption requires the
      // DB produced discounts on codes the DB had no record of.
      return null;
    }
  }

  try {
    const all = await fetchAllCoupons();
    const target = all.find((c) => c.code.toUpperCase() === cleanCode);
    if (!target) return null;
    if (!target.isActive) return null;
    if (target.maxUses && target.usedCount >= target.maxUses) return null;
    if (target.expiresAt && now > new Date(target.expiresAt)) return null;
    return {
      code: target.code,
      discountPercent: Math.max(0, Math.min(100, target.discountPercent)),
      freeDays: target.trialDays,
    };
  } catch {
    return null;
  }
}

export function priceAfterCoupon(rawPrice: number, discountPercent: number): number {
  if (!discountPercent || discountPercent <= 0) return Math.round(rawPrice);
  return Math.max(1, Math.round(rawPrice * (1 - Math.min(100, discountPercent) / 100)));
}

/**
 * Consume one redemption of a coupon at purchase time.
 *
 * Discount codes are redeemed when the order is created (checkout / manual
 * order), NOT when the code is merely checked in the modal — otherwise every
 * Apply click burns one of maxUses and testing a code can exhaust it.
 * Trial codes (freeDays > 0) are redeemed at apply time in the validate
 * route instead, because the trial grant itself is the purchase.
 *
 * Returns true when a use was consumed.
 */
export async function consumeCouponUse(code?: string | null): Promise<boolean> {
  if (!code || typeof code !== "string" || !code.trim()) return false;
  const cleanCode = code.trim().toUpperCase();
  const now = new Date();

  if (hasDbUrl()) {
    try {
      const coupon = await prisma.coupon.findUnique({ where: { code: cleanCode } });
      if (!coupon) return false;
      if (!coupon.isActive) return false;
      if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) return false;
      if (coupon.expiresAt && now > coupon.expiresAt) return false;
      const updated = await prisma.coupon.updateMany({
        where: {
          id: coupon.id,
          isActive: true,
          usedCount: coupon.usedCount,
          ...(coupon.maxUses !== null ? { maxUses: { gt: coupon.usedCount } } : {}),
        },
        data: { usedCount: { increment: 1 } },
      });
      return updated.count === 1;
    } catch {
      return false;
    }
  }

  const previous = fileCouponMutationQueue;
  let release!: () => void;
  fileCouponMutationQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    const all = await fetchAllCoupons();
    const target = all.find((c) => c.code.toUpperCase() === cleanCode);
    if (!target) return false;
    if (!target.isActive) return false;
    if (target.maxUses && target.usedCount >= target.maxUses) return false;
    if (target.expiresAt && now > new Date(target.expiresAt)) return false;
    target.usedCount += 1;
    saveAdminStoreToDisk();
    return true;
  } catch {
    return false;
  } finally {
    release();
  }
}
