import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  verifyAdminHeaderKey,
  verifyAdminSession,
} from "@/lib/admin-auth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow login and auth endpoints
  if (
    pathname === "/admin/login" ||
    pathname.startsWith("/api/admin/auth")
  ) {
    return NextResponse.next();
  }

  // Check admin session cookie or header
  const sessionCookie = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const adminKeyHeader = request.headers.get("x-admin-key");

  let isAuthorized = false;

  if (verifyAdminHeaderKey(adminKeyHeader)) {
    isAuthorized = true;
  } else if (sessionCookie) {
    const session = await verifyAdminSession(sessionCookie);
    if (session.valid) {
      isAuthorized = true;
    }
  }

  if (!isAuthorized) {
    if (pathname.startsWith("/api/admin")) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export default proxy;

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
