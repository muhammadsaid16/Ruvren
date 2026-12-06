import { NextResponse } from "next/server";
import { fetchAnnouncement, isAdminDataError } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

/**
 * Public read of the announcement banner.
 *
 * One source of truth: the `Announcement` row. There used to be a
 * `ruvren_topbar_active` cookie consulted here that could override the stored
 * value per browser — so whether the banner appeared depended on which device
 * (or which past admin toggle) had written that cookie, and a phone could
 * disagree with the laptop that had just published. Stored state now wins,
 * always.
 *
 * `no-store` on both ends: the browser and any intermediary must not answer
 * with a banner that was retired minutes ago.
 */
export async function GET() {
  try {
    const announcement = await fetchAnnouncement();
    return NextResponse.json(
      { ok: true, announcement },
      { headers: { "Cache-Control": "no-store, max-age=0, must-revalidate" } }
    );
  } catch (err) {
    if (isAdminDataError(err)) {
      return NextResponse.json(
        { ok: false, error: err.userMessage },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[Public Announcement API Error]", err);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch announcement" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
