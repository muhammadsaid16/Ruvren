import { NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-auth";

export async function POST() {
  const res = NextResponse.json({ ok: true, message: "تم تسجيل الخروج" });
  res.cookies.delete(ADMIN_COOKIE_NAME);
  return res;
}
