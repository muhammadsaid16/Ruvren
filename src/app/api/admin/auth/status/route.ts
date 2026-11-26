import { NextResponse } from "next/server";
import { isAuthenticatedAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, authorized: false }, { status: 401 });
  }

  return NextResponse.json({ ok: true, authorized: true, email: auth.email });
}
