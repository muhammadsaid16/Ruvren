import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Dynamic host determination (works with local dev, tunnels, and Vercel production)
  const forwardedProto = req.headers.get("x-forwarded-proto");
  const forwardedHost = req.headers.get("x-forwarded-host");
  const host = req.headers.get("host");

  const configuredOrigin = process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL;
  let origin = configuredOrigin ? configuredOrigin.replace(/\/+$/, "") : "";
  if (!origin) {
    if (forwardedProto && forwardedHost) {
      origin = `${forwardedProto}://${forwardedHost}`;
    } else if (host) {
      origin = `${host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https"}://${host}`;
    } else {
      origin = req.nextUrl.origin || "http://localhost:3000";
    }
  }

  // Preserve requested return page and device identity
  const rawReturnUrl = req.nextUrl.searchParams.get("returnUrl") || "/";
  const returnUrl = rawReturnUrl.startsWith("/") && !rawReturnUrl.startsWith("//") ? rawReturnUrl : "/";
  const deviceId = req.nextUrl.searchParams.get("deviceId") || "";

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    const dest = new URL(returnUrl, origin);
    dest.searchParams.set("auth_error", "google_oauth_misconfigured");
    return NextResponse.redirect(dest.toString());
  }

  const redirectUri = `${origin}/api/auth/google/callback`;

  // Cryptographic nonce state to prevent CSRF
  const stateData = {
    nonce: crypto.randomBytes(16).toString("hex"),
    returnUrl,
    deviceId,
    ts: Date.now(),
  };
  const stateStr = Buffer.from(JSON.stringify(stateData)).toString("base64url");

  const googleUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  googleUrl.searchParams.set("client_id", clientId);
  googleUrl.searchParams.set("redirect_uri", redirectUri);
  googleUrl.searchParams.set("response_type", "code");
  googleUrl.searchParams.set("scope", "openid email profile");
  googleUrl.searchParams.set("prompt", "select_account");
  googleUrl.searchParams.set("access_type", "online");
  googleUrl.searchParams.set("state", stateStr);

  const response = NextResponse.redirect(googleUrl.toString());
  response.cookies.set("ruvren_oauth_state", stateData.nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 15 * 60, // 15 minutes
    path: "/",
  });

  return response;
}
