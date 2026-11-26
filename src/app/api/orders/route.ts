import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasDbUrl, getAdminStore, saveAdminStoreToDisk, recordOrUpdateUserInStore } from "@/lib/admin-data";
import { notifyNewOrder } from "@/lib/telegram";
import { notifyDiscordNewOrder } from "@/lib/discord";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { PRO_PLANS, type ProPlanId } from "@/lib/pro-plans";
import { getValidCouponServer, priceAfterCoupon, consumeCouponUse } from "@/lib/coupon-server";
import { verifyUserToken } from "@/lib/user-auth";

/**
 * The address a purchase is recorded against.
 *
 * A signed-in buyer gets their verified account, so an order cannot be filed
 * against somebody else's address by typing it into the form. Guests still buy:
 * there is no session, so the address they type is the only identity there is,
 * which is what makes guest checkout work.
 */
function purchaseIdentity(req: Request, typedEmail?: string): { email: string; userId?: string } {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (token) {
    const verified = verifyUserToken(token);
    if (verified.valid && verified.userId && verified.email) {
      return { email: verified.email.toLowerCase(), userId: verified.userId };
    }
  }
  const typed = (typedEmail ?? "").trim().toLowerCase();
  return { email: typed || `guest_${Date.now()}@ruvren.local` };
}

const VALID_PLANS: ProPlanId[] = ["monthly", "semester", "annual"];
const VALID_METHODS = ["instapay"] as const;

function isValidSenderPhone(senderPhone: string): boolean {
  const v = senderPhone.trim();
  // Egyptian mobile (01xxxxxxxxx / +20...) or name@instapay handle.
  if (/^(\+?20)?1\d{9}$/.test(v.replace(/[\s-]/g, ""))) return true;
  if (/^[A-Za-z0-9._-]{3,64}@instapay$/.test(v)) return true;
  return v.length >= 8 && v.length <= 32;
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = rateLimit(`order:create:${ip}`, 5, 10 * 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { ok: false, error: "Too many orders submitted. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const {
      planId,
      planName,
      currency = "EGP",
      paymentMethod = "instapay",
      senderPhone,
      userEmail,
      couponCode,
    } = body;

    if (!planId || !VALID_PLANS.includes(planId)) {
      return NextResponse.json(
        { ok: false, error: "Unknown plan selected." },
        { status: 400 }
      );
    }
    if (!VALID_METHODS.includes(paymentMethod)) {
      return NextResponse.json(
        { ok: false, error: "Unknown payment method." },
        { status: 400 }
      );
    }
    if (!senderPhone || typeof senderPhone !== "string" || !isValidSenderPhone(senderPhone)) {
      return NextResponse.json(
        { ok: false, error: "Please enter a valid Egyptian mobile number or InstaPay handle." },
        { status: 400 }
      );
    }
    if (currency !== "EGP") {
      return NextResponse.json({ ok: false, error: "Only EGP is supported for manual transfers." }, { status: 400 });
    }

    // Server-side pricing: plan price minus server-validated coupon. The
    // client amount is ignored so a tampered price cannot create a cheap order.
    const plan = PRO_PLANS.find((p) => p.id === planId)!;
    const validCoupon = await getValidCouponServer(couponCode);
    const amount = priceAfterCoupon(Number(plan.priceEgp), validCoupon?.discountPercent ?? 0);

    const orderId = `ord_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;

    // Single source of truth: Postgres when configured, file store otherwise.
    // Never write to both — dual writes orphaned rows in one backend.
    let persisted: "db" | "file" = "file";
    if (hasDbUrl()) {
      try {
        const identity = purchaseIdentity(req, userEmail);
        let user = identity.userId
          ? await prisma.user.findUnique({ where: { id: identity.userId } })
          : await prisma.user.findUnique({ where: { email: identity.email } });
        if (!user) {
          user = await prisma.user.upsert({
            where: { email: identity.email },
            update: {},
            create: {
              email: identity.email,
              fullName: senderPhone ? `Customer (${senderPhone.trim()})` : "Customer",
            },
          });
        }

        await prisma.order.create({
          data: {
            id: orderId,
            userId: user.id,
            planId: String(planId),
            amount,
            currency: "EGP",
            paymentMethod: String(paymentMethod),
            senderPhone: senderPhone ? String(senderPhone).trim() : null,
            adminNotes: validCoupon?.code ? JSON.stringify({ couponCode: validCoupon.code }) : null,
            status: "PENDING",
          },
        });
        persisted = "db";
      } catch (dbErr) {
        console.error("[Orders API] Database write failed:", dbErr);
        return NextResponse.json(
          { ok: false, error: "Could not save the order. Please try again." },
          { status: 503 }
        );
      }
    }

    if (persisted === "file") {
      const store = getAdminStore();
      const cleanEmail = (userEmail || "").trim().toLowerCase();
      // Recorded for admin follow-up only. Entitlement is never granted from a
      // purchase here — that happens in the verified webhook / admin path.
      const customerName = senderPhone ? `Customer (${senderPhone.trim()})` : "Customer";
      store.orders.unshift({
        id: orderId,
        userEmail: userEmail || "guest@ruvren.local",
        userName: customerName,
        planId: String(planId),
        amount,
        currency: "EGP",
        paymentMethod: String(paymentMethod),
        senderPhone: senderPhone ? String(senderPhone).trim() : null,
        status: "PENDING",
        createdAt: new Date().toISOString(),
      });

      // Always record or update user in admin store so they are visible in /admin/users
      if (cleanEmail && cleanEmail.includes("@")) {
        recordOrUpdateUserInStore(cleanEmail, customerName);
      }
      saveAdminStoreToDisk();
    }

    // Redeem pure discount codes at purchase time (trial codes were already
    // redeemed when applied). A failed consume never fails the order itself.
    if (validCoupon?.freeDays === 0) {
      await consumeCouponUse(validCoupon.code).catch((err) => {
        // The order stands either way, but an unrecorded redemption silently
        // leaves the code reusable.
        console.warn("[orders] Coupon use was not recorded:", validCoupon.code, err);
      });
    }

    // Fire real-time notifications in parallel to Telegram and Discord
    const alertData = {
      orderId,
      planId,
      planName: planName || planId,
      amount,
      currency: "EGP",
      paymentMethod,
      senderPhone: String(senderPhone).trim(),
      userEmail,
    };

    await Promise.allSettled([
      notifyNewOrder(alertData),
      notifyDiscordNewOrder(alertData),
    ]);

    return NextResponse.json({
      ok: true,
      orderId,
      planId,
      amount,
      dbSaved: persisted === "db",
      message: "Order received. 24-hour instant grace period granted.",
    });
  } catch (error) {
    console.error("[Orders API Error]", error);
    return NextResponse.json(
      { ok: false, error: "Failed to process order" },
      { status: 500 }
    );
  }
}
