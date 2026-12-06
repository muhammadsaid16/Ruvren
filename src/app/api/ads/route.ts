import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notifySponsorInquiry } from "@/lib/telegram";
import { notifyDiscordSponsorInquiry } from "@/lib/discord";
import { fetchAllAds, pickLiveAd, hasDbUrl, isAdminDataError } from "@/lib/admin-data";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import type { AdPlacement } from "@prisma/client";

/**
 * Serve one eligible ad for a public slot.
 *
 * A slot may only show an ad that is active *and* within its date window, and
 * a deleted ad is hard-deleted so it cannot be served at all. When the database
 * is configured but unreachable this answers 503 rather than "no ad": silently
 * reporting an empty slot is how a deleted ad could appear to stick around on
 * one surface while vanishing on another.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const placement = (searchParams.get("placement") || "SIDEBAR") as AdPlacement;

  try {
    if (hasDbUrl()) {
      const now = new Date();
      const ad = await prisma.sponsoredAd.findFirst({
        where: {
          isActive: true,
          placement,
          startDate: { lte: now },
          OR: [{ endDate: null }, { endDate: { gte: now } }],
        },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json(
        { ok: true, ad },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const live = pickLiveAd(await fetchAllAds(), placement);
    return NextResponse.json(
      { ok: true, ad: live },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (isAdminDataError(err)) {
      console.error("[Ads API] data error:", err);
      return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
    }
    console.error("[Ads API Error]", err);
    return NextResponse.json({ ok: false, error: "Failed to load ad" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = rateLimit(`ad:inquiry:${ip}`, 5, 10 * 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { ok: false, error: "Too many inquiries submitted. Please wait." },
        { status: 429 }
      );
    }

    const { name, contact, message } = await req.json();

    if (!contact || !name) {
      return NextResponse.json({ ok: false, error: "Missing name or contact" }, { status: 400 });
    }

    // Fire alerts to Telegram and Discord in parallel
    const inquiryData = {
      name,
      contact,
      message: message || "General sponsorship inquiry",
    };

    await Promise.allSettled([
      notifySponsorInquiry(inquiryData),
      notifyDiscordSponsorInquiry(inquiryData),
    ]);

    return NextResponse.json({
      ok: true,
      message: "Inquiry received. The Ruvren team will contact you shortly.",
    });
  } catch (err) {
    console.error("[Ad Inquiry Error]", err);
    return NextResponse.json({ ok: false, error: "Server error" }, { status: 500 });
  }
}
