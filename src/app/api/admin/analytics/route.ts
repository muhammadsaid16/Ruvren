import { NextResponse } from "next/server";
import { isAuthenticatedAdmin } from "@/lib/admin-auth";
import { getAnalyticsStats } from "@/lib/analytics";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized access" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const timeframeParam = searchParams.get("timeframe");
  const timeframe = timeframeParam === "today" || timeframeParam === "7d" || timeframeParam === "14d" || timeframeParam === "30d"
    ? timeframeParam
    : "30d";

  const stats = await getAnalyticsStats(timeframe);

  return NextResponse.json({
    ok: true,
    timeframe,
    ...stats,
  });
}
