import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  fetchAllAds,
  createNewAd,
  toggleAdActive,
  deleteAdById,
  isAdminDataError,
  type AdminAd,
} from "@/lib/admin-data";
import { isAuthenticatedAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

function fail(err: unknown, fallback: string) {
  if (isAdminDataError(err)) {
    console.error("[Admin Ads] data error:", err);
    return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
  }
  console.error("[Admin Ads] unexpected error:", err);
  return NextResponse.json({ ok: false, error: fallback }, { status: 500 });
}

/** Ad slots render in the shell and on the dashboard, so refresh both. */
function revalidateAdSurfaces() {
  revalidatePath("/admin/ads");
  revalidatePath("/", "layout");
}

export async function GET(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const ads = await fetchAllAds();
    return NextResponse.json({ ok: true, ads });
  } catch (err) {
    return fail(err, "Failed to load ads");
  }
}

export async function POST(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    action?: string;
    id?: string;
    isActive?: boolean;
    data?: Omit<AdminAd, "id" | "impressions" | "clicks">;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const { action, id, isActive, data } = body;

  try {
    if (action === "CREATE") {
      if (!data?.advertiserName || !data?.title || !data?.imageUrl || !data?.targetUrl) {
        return NextResponse.json(
          { ok: false, error: "Missing required ad fields" },
          { status: 400 }
        );
      }
      const newAd = await createNewAd(data);
      revalidateAdSurfaces();
      return NextResponse.json({ ok: true, ad: newAd });
    }

    if (action === "TOGGLE") {
      if (!id || typeof isActive !== "boolean") {
        return NextResponse.json(
          { ok: false, error: "Missing id or isActive" },
          { status: 400 }
        );
      }
      const ok = await toggleAdActive(id, isActive);
      if (!ok) {
        return NextResponse.json({ ok: false, error: "Ad not found" }, { status: 404 });
      }
      revalidateAdSurfaces();
      return NextResponse.json({ ok: true });
    }

    if (action === "DELETE") {
      if (!id) {
        return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });
      }
      const ok = await deleteAdById(id);
      if (!ok) {
        return NextResponse.json({ ok: false, error: "Ad not found" }, { status: 404 });
      }
      revalidateAdSurfaces();
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return fail(err, "Failed to update ad");
  }
}
