import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAuthenticatedAdmin } from "@/lib/admin-auth";
import {
  fetchAllUsers,
  updateUserProStatus,
  toggleUserBan,
  deleteUser,
  isAdminDataError,
} from "@/lib/admin-data";

export const dynamic = "force-dynamic";

function fail(err: unknown, fallback: string) {
  if (isAdminDataError(err)) {
    console.error("[Admin Users] data error:", err);
    return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
  }
  console.error("[Admin Users] unexpected error:", err);
  return NextResponse.json({ ok: false, error: fallback }, { status: 500 });
}

export async function GET(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || undefined;
  const filter = searchParams.get("filter") || undefined;

  try {
    const users = await fetchAllUsers(q, filter);
    return NextResponse.json({ ok: true, users });
  } catch (err) {
    return fail(err, "Failed to load users");
  }
}

export async function PATCH(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    userId?: string;
    action?: string;
    planId?: string;
    durationDays?: number;
    email?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const { userId, action, planId, durationDays, email } = body;

  if (!userId || !action) {
    return NextResponse.json(
      { ok: false, error: "Missing required fields (userId, action)" },
      { status: 400 }
    );
  }

  try {
    switch (action) {
      case "upgrade": {
        const ok = await updateUserProStatus(userId, true, planId || "semester", durationDays, email);
        if (!ok) {
          return NextResponse.json({ ok: false, error: "User not found" }, { status: 404 });
        }
        revalidatePath("/admin/users");
        return NextResponse.json({ ok: true });
      }

      case "revoke": {
        const ok = await updateUserProStatus(userId, false, undefined, undefined, email);
        if (!ok) {
          return NextResponse.json({ ok: false, error: "User not found" }, { status: 404 });
        }
        revalidatePath("/admin/users");
        return NextResponse.json({ ok: true });
      }

      case "ban": {
        const ok = await toggleUserBan(userId, true);
        if (!ok) {
          return NextResponse.json({ ok: false, error: "User not found" }, { status: 404 });
        }
        revalidatePath("/admin/users");
        return NextResponse.json({ ok: true });
      }

      case "unban": {
        const ok = await toggleUserBan(userId, false);
        if (!ok) {
          return NextResponse.json({ ok: false, error: "User not found" }, { status: 404 });
        }
        revalidatePath("/admin/users");
        return NextResponse.json({ ok: true });
      }

      case "delete": {
        const ok = await deleteUser(userId, body.email);
        revalidatePath("/admin/users");
        return NextResponse.json({ ok });
      }

      default:
        return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
    }
  } catch (err) {
    return fail(err, "Failed to update the user");
  }
}

export async function DELETE(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  const email = searchParams.get("email") || undefined;

  if (!userId && !email) {
    return NextResponse.json({ ok: false, error: "Missing userId or email" }, { status: 400 });
  }

  try {
    // `deleteUser` is idempotent and truthful: it answers "does this account
    // still exist?" — including when the row existed only as a customer
    // synthesised from order history, which is what used to return `false`
    // *after* the tombstone had already been recorded.
    const ok = await deleteUser(userId || "", email);
    revalidatePath("/admin/users");
    return NextResponse.json({ ok });
  } catch (err) {
    return fail(err, "Failed to delete the user");
  }
}
