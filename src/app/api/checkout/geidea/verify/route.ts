import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { approveOrderById, fetchAllOrders, hasDbUrl } from "@/lib/admin-data";
import { queryGeideaOrderByReference } from "@/lib/geidea";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Server-verified card confirmation for the return-URL flow.
 * The client calls this with the merchant reference from ?ref= after Geidea
 * redirects back. We query Geidea servers first — only a Paid/Success order
 * gets approved. Anything else stays PENDING for admin review.
 */
export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = rateLimit(`geidea:verify:${ip}`, 15, 60_000);
    if (!rl.ok) {
      return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
    }

    const { merchantReferenceId } = (await req.json().catch(() => ({}))) as {
      merchantReferenceId?: string;
    };
    if (!merchantReferenceId || typeof merchantReferenceId !== "string") {
      return NextResponse.json({ ok: false, error: "Missing reference" }, { status: 400 });
    }
    const ref = merchantReferenceId.trim();
    if (!ref) {
      return NextResponse.json({ ok: false, error: "Missing reference" }, { status: 400 });
    }

    const verification = await queryGeideaOrderByReference(ref);
    if (!verification.found || !verification.paid) {
      return NextResponse.json({
        ok: true,
        verified: false,
        status: "PENDING",
        message: "Payment not confirmed yet. Left pending for review.",
      });
    }

    // Find local order (DB first, then file fallback).
    let orderId: string | null = null;
    let planId: string | null = null;
    if (hasDbUrl()) {
      const dbOrder = await prisma.order.findFirst({
        where: {
          OR: [{ id: ref }, { adminNotes: { contains: ref } }, { stripeSessionId: ref }],
        },
      });
      if (dbOrder) {
        orderId = dbOrder.id;
        planId = dbOrder.planId;
        if (dbOrder.status !== "APPROVED") {
          await approveOrderById(dbOrder.id);
        }
      }
    }
    if (!orderId) {
      const orders = await fetchAllOrders();
      const mem = orders.find((o) => o.id === ref);
      if (mem) {
        orderId = mem.id;
        planId = mem.planId;
        if (mem.status !== "APPROVED") {
          await approveOrderById(mem.id);
        }
      }
    }

    if (!orderId) {
      return NextResponse.json({ ok: false, error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, verified: true, orderId, planId, status: "APPROVED" });
  } catch (err) {
    console.error("[Geidea Verify Error]", err);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
