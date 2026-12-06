import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import {
  fetchAllCoupons,
  createNewCoupon,
  deleteCouponById,
  isAdminDataError,
  type AdminCoupon,
} from "@/lib/admin-data";
import { isAuthenticatedAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

function fail(err: unknown, fallback: string) {
  if (isAdminDataError(err)) {
    console.error("[Admin Coupons] data error:", err);
    return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
  }
  console.error("[Admin Coupons] unexpected error:", err);
  return NextResponse.json({ ok: false, error: fallback }, { status: 500 });
}

export async function GET(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const coupons = await fetchAllCoupons();
    return NextResponse.json({ ok: true, coupons });
  } catch (err) {
    return fail(err, "Failed to load coupons");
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
    data?: Omit<AdminCoupon, "id" | "usedCount">;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const { action, id, data } = body;

  try {
    if (action === "CREATE") {
      if (!data?.code || !data.code.trim()) {
        return NextResponse.json({ ok: false, error: "Missing coupon code" }, { status: 400 });
      }
      const newCoupon = await createNewCoupon(data);
      revalidatePath("/admin/coupons");
      return NextResponse.json({ ok: true, coupon: newCoupon });
    }

    if (action === "DELETE") {
      if (!id) {
        return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });
      }
      const ok = await deleteCouponById(id);
      if (!ok) {
        return NextResponse.json({ ok: false, error: "Coupon not found" }, { status: 404 });
      }
      revalidatePath("/admin/coupons");
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return fail(err, "Failed to process coupon");
  }
}
