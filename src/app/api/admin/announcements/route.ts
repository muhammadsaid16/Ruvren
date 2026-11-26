import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAuthenticatedAdmin } from "@/lib/admin-auth";
import {
  fetchAnnouncement,
  updateAnnouncement,
  isAdminDataError,
  type AdminAnnouncement,
} from "@/lib/admin-data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const announcement = await fetchAnnouncement();
    return NextResponse.json({ ok: true, announcement });
  } catch (err) {
    if (isAdminDataError(err)) {
      console.error("[Admin Announcement GET Error]", err);
      return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
    }
    console.error("[Admin Announcement GET Error]", err);
    return NextResponse.json(
      { ok: false, error: "Failed to load the announcement" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: Partial<AdminAnnouncement>;
  try {
    body = (await req.json()) as Partial<AdminAnnouncement>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const updated = await updateAnnouncement(body);

    // The banner lives in the root layout, so refresh the whole shell. Without
    // this the admin sees their own cached view until a hard reload.
    revalidatePath("/", "layout");

    return NextResponse.json({ ok: true, announcement: updated });
  } catch (err) {
    if (isAdminDataError(err)) {
      console.error("[Admin Announcement Update Error]", err);
      return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
    }
    console.error("[Admin Announcement Update Error]", err);
    return NextResponse.json(
      { ok: false, error: "Failed to update announcement" },
      { status: 500 }
    );
  }
}
