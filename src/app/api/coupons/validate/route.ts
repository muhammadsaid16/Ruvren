import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fetchAllCoupons, hasDbUrl, updateUserProStatus } from "@/lib/admin-data";
import { consumeCouponUse } from "@/lib/coupon-server";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { verifyUserToken } from "@/lib/user-auth";

/**
 * The identity a Pro grant may be written to, taken from the signed session
 * token and nothing else.
 *
 * This used to read `userEmail` straight out of the request body and hand it to
 * updateUserProStatus, so any unauthenticated caller could redeem a trial code
 * against an arbitrary email — a privilege escalation, not a coupon feature.
 * Checking a code for a discount stays open, because that grants nothing.
 */
function sessionIdentity(req: Request): { userId: string; email: string } | null {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const verified = verifyUserToken(token);
  if (!verified.valid || !verified.userId || !verified.email) return null;
  return { userId: verified.userId, email: verified.email.toLowerCase() };
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = rateLimit(`coupon:validate:${ip}`, 15, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { ok: false, error: "محاولات كثيرة جداً لفحص الكوبونات. يرجى الانتظار دقيقة." },
        { status: 429 }
      );
    }

    const { code } = (await req.json().catch(() => ({}))) as {
      code?: string;
    };
    // Only a verified session may name the account a grant is written to.
    const identity = sessionIdentity(req);
    if (!code || typeof code !== "string") {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال كود خصم صحيح" },
        { status: 400 }
      );
    }

    const cleanCode = code.trim().toUpperCase();
    const grant = identity;

    // 1. Check DB first if available
    if (hasDbUrl()) {
      const coupon = await prisma.coupon.findUnique({
        where: { code: cleanCode },
      });

      if (coupon) {
        if (!coupon.isActive) {
          return NextResponse.json(
            { ok: false, error: "هذا الكوبون معطل حالياً" },
            { status: 400 }
          );
        }
        if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) {
          return NextResponse.json(
            { ok: false, error: "تم استنفاد الحد الأقصى لاستخدام هذا الكوبون" },
            { status: 400 }
          );
        }
        if (coupon.expiresAt && new Date() > coupon.expiresAt) {
          return NextResponse.json(
            { ok: false, error: "هذا الكوبون منتهي الصلاحية" },
            { status: 400 }
          );
        }

        // Trial codes redeem at apply time (the grant below IS the purchase),
        // so a use is consumed here. Pure discount codes are read-only here —
        // their use is consumed at purchase (checkout / manual order), so
        // merely checking a code never burns one of its maxUses.
        if (coupon.freeDays > 0) {
          if (!grant) {
            // No session: report the trial but do not consume a use or grant.
            // Burning a use for a grant we then refuse would cost the owner a
            // redemption.
            return NextResponse.json(
              { ok: false, error: "سجّل الدخول أولًا لاستخدام فترة تجريبية" },
              { status: 401 }
            );
          }
          const consumed = await consumeCouponUse(coupon.code);
          if (!consumed) {
            return NextResponse.json(
              { ok: false, error: "تم استنفاد الحد الأقصى لاستخدام هذا الكوبون" },
              { status: 400 }
            );
          }
          try {
            await updateUserProStatus(grant.userId, true, "semester", coupon.freeDays, grant.email);
          } catch (proErr) {
            console.warn("[Coupon Trial Pro Update Notice]", proErr);
          }
        }

        return NextResponse.json({
          ok: true,
          coupon: {
            code: coupon.code,
            discountPercent: coupon.discountPercent,
            trialDays: coupon.freeDays,
          },
        });
      }
    }

    // 2. Check memory/disk store fallback
    const allCoupons = await fetchAllCoupons();
    const target = allCoupons.find((c) => c.code.toUpperCase() === cleanCode);

    if (target) {
      if (!target.isActive) {
        return NextResponse.json(
          { ok: false, error: "هذا الكوبون معطل حالياً" },
          { status: 400 }
        );
      }
      if (target.maxUses && target.usedCount >= target.maxUses) {
        return NextResponse.json(
          { ok: false, error: "تم استنفاد الحد الأقصى لاستخدام هذا الكوبون" },
          { status: 400 }
        );
      }
      if (target.expiresAt && new Date() > new Date(target.expiresAt)) {
        return NextResponse.json(
          { ok: false, error: "هذا الكوبون منتهي الصلاحية" },
          { status: 400 }
        );
      }

      if (target.trialDays > 0) {
        if (!grant) {
          return NextResponse.json(
            { ok: false, error: "سجّل الدخول أولًا لاستخدام فترة تجريبية" },
            { status: 401 }
          );
        }
        const consumed = await consumeCouponUse(target.code);
        if (!consumed) {
          return NextResponse.json(
            { ok: false, error: "تم استنفاد الحد الأقصى لاستخدام هذا الكوبون" },
            { status: 400 }
          );
        }
        try {
          await updateUserProStatus(grant.userId, true, "semester", target.trialDays, grant.email);
        } catch (proErr) {
          console.warn("[Coupon Trial Pro Update Notice]", proErr);
        }
      }

      return NextResponse.json({
        ok: true,
        coupon: {
          code: target.code,
          discountPercent: target.discountPercent,
          trialDays: target.trialDays,
        },
      });
    }

    return NextResponse.json(
      { ok: false, error: "كود الخصم غير موجود أو غير صالح" },
      { status: 404 }
    );
  } catch (err) {
    console.error("[Coupon Validation Error]", err);
    return NextResponse.json(
      { ok: false, error: "حدث خطأ أثناء فحص الكود" },
      { status: 500 }
    );
  }
}
