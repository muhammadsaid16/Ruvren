import { NextResponse } from "next/server";
import { recordPageView } from "@/lib/analytics";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    // Rate limit: max 120 page view tracks per minute per IP
    const rl = rateLimit(`analytics:track:${ip}`, 120, 60_000);
    if (!rl.ok) {
      return NextResponse.json({ ok: false }, { status: 429 });
    }

    const { path } = (await req.json().catch(() => ({}))) as { path?: string };
    if (!path || typeof path !== "string") {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const userAgent = req.headers.get("user-agent") || "";
    await recordPageView(path, ip, userAgent);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
