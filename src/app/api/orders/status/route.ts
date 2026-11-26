import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fetchAllOrders, hasDbUrl } from "@/lib/admin-data";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export async function GET(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`order:status:${ip}`, 30, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many status check requests. Please slow down." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const orderId = searchParams.get("orderId");

  // Only by orderId. This also accepted ?phone= to find any order belonging to
  // a phone number, with no authentication — and Egyptian mobile numbers are a
  // small enumerable space, so it answered "does this number have a pending
  // order, and what did they buy". Nothing in the app used it.
  if (!orderId) {
    return NextResponse.json({ ok: false, error: "Missing orderId" }, { status: 400 });
  }

  try {
    // 1. Check DB if available — READ ONLY. Card orders are approved only by
    // the server-verified webhook / verify endpoint or by an admin, never by
    // polling this route (that granted free Pro on return-URL visits).
    if (hasDbUrl()) {
      const dbOrder = await prisma.order.findFirst({
        where: {
          OR: [
            { id: orderId },
            { stripeSessionId: orderId },
            { adminNotes: { contains: orderId } },
          ],
        },
      });

      if (dbOrder) {
        return NextResponse.json({
          ok: true,
          orderId: dbOrder.id,
          status: dbOrder.status,
          planId: dbOrder.planId,
          isApproved: dbOrder.status === "APPROVED",
          isRejected: dbOrder.status === "REJECTED",
          // Deliberately NOT isPro / expiresAt. This endpoint is unauthenticated
          // and order ids are stored client-side, so returning a user's
          // entitlement state here exposed it to anyone holding one. Entitlement
          // is read from /api/auth/me, which is session-scoped.
        });
      }
    }

    // 2. Check memory store — read only, same rule: no auto-approve here.
    const orders = await fetchAllOrders();
    const memoryOrder = orders.find((o) => o.id === orderId);

    if (memoryOrder) {
      return NextResponse.json({
        ok: true,
        orderId: memoryOrder.id,
        status: memoryOrder.status,
        planId: memoryOrder.planId,
        isApproved: memoryOrder.status === "APPROVED",
        isRejected: memoryOrder.status === "REJECTED",
      });
    }

    return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
  } catch (err) {
    console.error("[Order Status API Error]", err);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
