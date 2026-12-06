import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { fetchAllOrders, approveOrderById, rejectOrderById, isAdminDataError } from "@/lib/admin-data";
import { isAuthenticatedAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

function fail(err: unknown, fallback: string) {
  if (isAdminDataError(err)) {
    console.error("[Admin Orders] data error:", err);
    return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
  }
  console.error("[Admin Orders] unexpected error:", err);
  return NextResponse.json({ ok: false, error: fallback }, { status: 500 });
}

export async function GET(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const orders = await fetchAllOrders();
    return NextResponse.json({ ok: true, orders });
  } catch (err) {
    return fail(err, "Failed to load orders");
  }
}

export async function POST(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let orderId: string | undefined;
  let action: string | undefined;
  try {
    ({ orderId, action } = await req.json());
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  if (!orderId || !action) {
    return NextResponse.json({ ok: false, error: "Missing parameters" }, { status: 400 });
  }

  try {
    // A `false` here means the order genuinely was not in the database — the
    // old route answered 200/ok:true for that, which is why the first click
    // looked like a mysterious failure and only a retry "worked".
    if (action === "APPROVE") {
      const ok = await approveOrderById(orderId);
      if (!ok) {
        return NextResponse.json(
          { ok: false, error: "Order not found. It may have been removed already." },
          { status: 404 }
        );
      }
      revalidatePath("/admin");
      revalidatePath("/admin/orders");
      return NextResponse.json({
        ok: true,
        message: "Order approved and Pro activated",
      });
    }

    if (action === "REJECT") {
      const ok = await rejectOrderById(orderId);
      if (!ok) {
        return NextResponse.json(
          { ok: false, error: "Order not found. It may have been removed already." },
          { status: 404 }
        );
      }
      revalidatePath("/admin");
      revalidatePath("/admin/orders");
      return NextResponse.json({ ok: true, message: "Order rejected" });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return fail(err, "Failed to process order update");
  }
}
