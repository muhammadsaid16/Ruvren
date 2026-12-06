import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasDbUrl, getAdminStore, saveAdminStoreToDisk } from "@/lib/admin-data";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = rateLimit(`ad:track:${ip}`, 60, 60_000);
    if (!rl.ok) {
      return NextResponse.json({ ok: false, error: "Rate limit exceeded" }, { status: 429 });
    }

    const { adId, type } = (await req.json()) as { adId: string; type: "impression" | "click" };

    if (!adId || !type) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    if (hasDbUrl()) {
      try {
        if (type === "impression") {
          await prisma.sponsoredAd.update({
            where: { id: adId },
            data: { impressions: { increment: 1 } },
          });
        } else if (type === "click") {
          await prisma.sponsoredAd.update({
            where: { id: adId },
            data: { clicks: { increment: 1 } },
          });
        }
      } catch {
        const store = getAdminStore();
        const target = store.ads.find((a) => a.id === adId);
        if (target) {
          if (type === "impression") target.impressions += 1;
          if (type === "click") target.clicks += 1;
          saveAdminStoreToDisk();
        }
      }
    } else {
      const store = getAdminStore();
      const target = store.ads.find((a) => a.id === adId);
      if (target) {
        if (type === "impression") target.impressions += 1;
        if (type === "click") target.clicks += 1;
        saveAdminStoreToDisk();
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
