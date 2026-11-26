import { NextResponse } from "next/server";
import crypto from "crypto";
import { PRO_PLANS, type ProPlanId } from "@/lib/pro-plans";
import { prisma } from "@/lib/prisma";
import { hasDbUrl, getAdminStore, saveAdminStoreToDisk } from "@/lib/admin-data";
import {
  getGeideaCredentials,
  geideaBasicAuth,
  getAppBaseUrl,
} from "@/lib/geidea";
import { getValidCouponServer, priceAfterCoupon, consumeCouponUse } from "@/lib/coupon-server";

export const dynamic = "force-dynamic";

const VALID_PLAN_IDS: ProPlanId[] = ["monthly", "semester", "annual"];

export async function POST(req: Request) {
  try {
    const { planId, customerEmail, customerName, couponCode } = (await req.json()) as {
      planId?: ProPlanId;
      customerEmail?: string;
      customerName?: string;
      couponCode?: string;
    };

    // Strict plan validation — no silent fallback to another tier.
    if (!planId || !VALID_PLAN_IDS.includes(planId)) {
      return NextResponse.json(
        { ok: false, error: "INVALID_PLAN", message: "Unknown plan selected." },
        { status: 400 }
      );
    }
    const plan = PRO_PLANS.find((p) => p.id === planId)!;
    const creds = getGeideaCredentials();

    if (!creds) {
      return NextResponse.json(
        {
          ok: false,
          error: "GEIDEA_NOT_CONFIGURED",
          message: "Geidea payment gateway credentials are not configured.",
        },
        { status: 500 }
      );
    }
    const { merchantKey, apiPassword } = creds;

    // Server-side coupon pricing: client discount is never trusted.
    const validCoupon = await getValidCouponServer(couponCode);
    const discountPercent = validCoupon?.discountPercent ?? 0;
    const rawPrice = Number(plan.priceEgp);
    const amount = priceAfterCoupon(rawPrice, discountPercent);
    const amountStr = amount.toFixed(2);
    const currency = "EGP";
    const merchantReferenceId = crypto.randomUUID();

    // Geidea timestamp format: M/D/YYYY H:MM:SS AM/PM
    const now = new Date();
    const timeStamp = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()} ${now.toLocaleTimeString(
      "en-US",
      { hour12: true }
    )}`;

    // Generate HMAC-SHA256 signature
    const strToHash = merchantKey + amountStr + currency + merchantReferenceId + timeStamp;
    const signature = crypto.createHmac("sha256", apiPassword).update(strToHash).digest("base64");
    const basicAuth = geideaBasicAuth(merchantKey, apiPassword);

    // Allowlisted base URL only — never trust the Origin header.
    const origin = getAppBaseUrl();
    const callbackUrl = `${origin}/api/webhooks/geidea`;
    const returnUrl = `${origin}/?geidea_success=true&plan=${plan.id}&ref=${merchantReferenceId}`;

    const geideaRes = await fetch("https://api.merchant.geidea.net/payment-intent/api/v2/direct/session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${basicAuth}`,
      },
      body: JSON.stringify({
        amount: parseFloat(amountStr),
        currency,
        merchantReferenceId,
        timestamp: timeStamp,
        signature,
        callbackUrl,
        returnUrl,
        customer: customerEmail
          ? {
              email: customerEmail,
              name: customerName || "Student",
            }
          : undefined,
      }),
    });

    const data = await geideaRes.json();

    if (!geideaRes.ok || data.responseCode !== "000" || !data.session?.id) {
      console.error("[Geidea Checkout Session Error]", data);
      return NextResponse.json(
        {
          ok: false,
          error: "GEIDEA_SESSION_FAILED",
          message: data.detailedResponseMessage || data.responseMessage || "Failed to initialize Geidea session.",
        },
        { status: geideaRes.status || 500 }
      );
    }

    const sessionId = data.session.id;

    // Record pending order in DB if database is connected, or in fallback store
    try {
      if (hasDbUrl()) {
        const email = customerEmail || `guest_${merchantReferenceId.substring(0, 8)}@ruvren.app`;
        const user = await prisma.user.upsert({
          where: { email },
          update: { fullName: customerName },
          create: { email, fullName: customerName || "Guest Student" },
        });

        await prisma.order.create({
          data: {
            id: merchantReferenceId,
            userId: user.id,
            planId: plan.id,
            amount,
            currency: "EGP",
            paymentMethod: "geidea",
            stripeSessionId: sessionId,
            adminNotes: JSON.stringify({
              gateway: "geidea",
              merchantReferenceId,
              sessionId,
              couponCode: validCoupon?.code || null,
              discountPercent,
            }),
            status: "PENDING",
          },
        });
      } else {
        const store = getAdminStore();
        store.orders.unshift({
          id: merchantReferenceId,
          userEmail: customerEmail || `guest_${merchantReferenceId.substring(0, 8)}@ruvren.app`,
          userName: customerName || "Guest Student",
          planId: plan.id,
          amount,
          currency: "EGP",
          paymentMethod: "geidea",
          status: "PENDING",
          createdAt: new Date().toISOString(),
        });
        saveAdminStoreToDisk();
      }
    } catch (dbErr) {
      console.warn("[Geidea Checkout] Could not record pending order in DB:", dbErr);
    }

    // Redeem pure discount codes at purchase time. Trial codes were already
    // redeemed when applied (the trial grant is the purchase).
    if (validCoupon && validCoupon.freeDays === 0) {
      await consumeCouponUse(validCoupon.code).catch((err) => {
        // The checkout stands either way, but an unrecorded redemption
        // silently leaves the code reusable.
        console.warn("[Geidea Checkout] Coupon use was not recorded:", validCoupon.code, err);
      });
    }

    return NextResponse.json({
      ok: true,
      sessionId,
      merchantReferenceId,
      merchantPublicKey: merchantKey,
      amount,
      discountPercent,
    });
  } catch (err) {
    console.error("[Geidea Checkout Handler Error]", err);
    return NextResponse.json(
      {
        ok: false,
        error: "INTERNAL_ERROR",
        message: err instanceof Error ? err.message : "Internal server error",
      },
      { status: 500 }
    );
  }
}
