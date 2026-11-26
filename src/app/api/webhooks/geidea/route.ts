import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { calculatePlanExpiry, hasDbUrl, getAdminStore, saveAdminStoreToDisk } from "@/lib/admin-data";
import { sendTelegramNotification, escapeHtml } from "@/lib/telegram";
import { queryGeideaOrderByReference } from "@/lib/geidea";
import { formatNumericDate } from "@/lib/format";

export const dynamic = "force-dynamic";

function safeParseJson(str: string | null | undefined): Record<string, unknown> {
  if (!str) return {};
  try {
    const res = JSON.parse(str);
    return typeof res === "object" && res !== null ? res : { text: str };
  } catch {
    return { text: str };
  }
}

export async function POST(req: Request) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body = (await req.json().catch(() => ({}))) as any;

    const responseCode = body.responseCode || body.order?.responseCode;
    const bodySuccess = responseCode === "000" || body.status === "Success";
    const sessionId = body.sessionId || body.session?.id;
    const merchantReferenceId = body.merchantReferenceId || body.order?.merchantReferenceId;

    if (!merchantReferenceId) {
      return NextResponse.json({ ok: false, error: "Missing merchantReferenceId for verification" }, { status: 400 });
    }

    if (!bodySuccess) {
      console.warn("[Geidea Webhook] Payment not successful:", { responseCode, status: body.status });
      return NextResponse.json({ ok: true, message: "Ignored unsuccessful status" });
    }

    // Never trust the webhook body alone: confirm with Geidea servers.
    // A spoofed POST with { responseCode: "000" } must not grant Pro.
    const verification = await queryGeideaOrderByReference(String(merchantReferenceId));
    if (!verification.found || !verification.paid) {
      console.warn("[Geidea Webhook] Server verification failed, leaving order PENDING:", {
        merchantReferenceId,
        verification,
      });
      return NextResponse.json({ ok: true, message: "Unverified — left PENDING for admin review" });
    }

    if (hasDbUrl()) {
      // Find the order by merchantReferenceId, id, or sessionId
      const orConditions = [
        ...(merchantReferenceId
          ? [{ id: merchantReferenceId }, { adminNotes: { contains: merchantReferenceId } }]
          : []),
        ...(sessionId ? [{ stripeSessionId: sessionId }] : []),
      ];
      if (orConditions.length === 0) {
        return NextResponse.json({ ok: false, error: "Missing reference" }, { status: 400 });
      }
      const matchedOrder = await prisma.order.findFirst({
        where: {
          paymentMethod: "geidea",
          status: "PENDING",
          OR: orConditions,
        },
        include: { user: true },
      });

      if (matchedOrder) {
        if (
          verification.amount !== undefined &&
          Math.abs(Number(verification.amount) - Number(matchedOrder.amount)) > 0.01
        ) {
          console.warn("[Geidea Webhook] Amount mismatch:", {
            paid: verification.amount,
            expected: matchedOrder.amount,
          });
          return NextResponse.json(
            { ok: false, error: "Payment amount mismatch" },
            { status: 400 }
          );
        }

        const expiresAt = calculatePlanExpiry(matchedOrder.planId);

        await prisma.$transaction([
          prisma.order.update({
            where: { id: matchedOrder.id },
            data: {
              status: "APPROVED",
              reviewedAt: new Date(),
              adminNotes: JSON.stringify({
                ...safeParseJson(matchedOrder.adminNotes),
                webhookVerifiedAt: new Date().toISOString(),
                geideaResponseCode: responseCode,
                geideaServerVerified: true,
              }),
            },
          }),
          prisma.user.update({
            where: { id: matchedOrder.userId },
            data: {
              isPro: true,
              proPlan: matchedOrder.planId,
              proExpiresAt: expiresAt,
            },
          }),
        ]);

        // Telegram admin notification (escaped — webhook body is untrusted)
        await sendTelegramNotification(
          `💳 <b>Geidea Card Payment Verified!</b>\n` +
          `User: ${escapeHtml(matchedOrder.user.email)}\n` +
          `Plan: ${escapeHtml(matchedOrder.planId)}\n` +
          `Amount: ${escapeHtml(String(matchedOrder.amount))} EGP\n` +
          `Pro Unlocked Until: ${escapeHtml(formatNumericDate(expiresAt, "en-US"))}`
        );

        console.log("[Geidea Webhook] Order approved and Pro activated:", matchedOrder.id);
      }
    } else {
      // Offline / fallback admin store
      const store = getAdminStore();
      const matchedOrder = store.orders.find((o) => {
        if (o.status !== "PENDING" || o.paymentMethod !== "geidea") return false;
        if (merchantReferenceId && o.id === merchantReferenceId) return true;
        return false;
      });

      if (matchedOrder) {
        if (
          verification.amount !== undefined &&
          Math.abs(Number(verification.amount) - Number(matchedOrder.amount)) > 0.01
        ) {
          console.warn("[Geidea Webhook] Amount mismatch:", {
            paid: verification.amount,
            expected: matchedOrder.amount,
          });
          return NextResponse.json(
            { ok: false, error: "Payment amount mismatch" },
            { status: 400 }
          );
        }

        const expiresAt = calculatePlanExpiry(matchedOrder.planId);
        matchedOrder.status = "APPROVED";
        matchedOrder.expiresAt = expiresAt.toISOString();

        const user = store.users.find((u) => u.email === matchedOrder.userEmail);
        if (user) {
          user.isPro = true;
          user.proPlan = matchedOrder.planId;
          user.proExpiresAt = expiresAt.toISOString();
        }
        saveAdminStoreToDisk();
      }
    }

    return NextResponse.json({ ok: true, received: true });
  } catch (err) {
    console.error("[Geidea Webhook Error]", err);
    return NextResponse.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, status: "Geidea webhook active" });
}
