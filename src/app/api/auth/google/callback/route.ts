import { NextRequest, NextResponse } from "next/server";
import { loginOrRegisterOAuthStudent } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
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

  const redirectUri = `${origin}/api/auth/google/callback`;
  const code = req.nextUrl.searchParams.get("code");
  const stateStr = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");
  const cookieNonce = req.cookies.get("ruvren_oauth_state")?.value;

  let returnUrl = "/";
  let deviceId = "";
  let nonce = "";

  if (stateStr) {
    try {
      const decoded = JSON.parse(Buffer.from(stateStr, "base64url").toString("utf8"));
      if (decoded.nonce && typeof decoded.nonce === "string") {
        nonce = decoded.nonce;
      }
      if (decoded.returnUrl && typeof decoded.returnUrl === "string") {
        returnUrl = decoded.returnUrl;
      }
      if (decoded.deviceId && typeof decoded.deviceId === "string") {
        deviceId = decoded.deviceId;
      }
    } catch {
      // ignore
    }
  }

  // Prevent open redirect vulnerabilities
  if (!returnUrl.startsWith("/") || returnUrl.startsWith("//")) {
    returnUrl = "/";
  }

  // Prevent OAuth CSRF by validating nonce
  if (!cookieNonce || !nonce || cookieNonce !== nonce) {
    const dest = new URL(returnUrl, origin);
    dest.searchParams.set("auth_error", "state_mismatch");
    const res = NextResponse.redirect(dest.toString());
    res.cookies.delete("ruvren_oauth_state");
    return res;
  }

  if (oauthError || !code) {
    const dest = new URL(returnUrl, origin);
    dest.searchParams.set("auth_error", oauthError || "no_code");
    const res = NextResponse.redirect(dest.toString());
    res.cookies.delete("ruvren_oauth_state");
    return res;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    const dest = new URL(returnUrl, origin);
    dest.searchParams.set("auth_error", "google_oauth_misconfigured");
    return NextResponse.redirect(dest.toString());
  }

  try {
    // Exchange Google authorization code for tokens
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
      console.error("[Google OAuth Callback] Token exchange failed:", tokenData);
      const dest = new URL(returnUrl, origin);
      dest.searchParams.set("auth_error", "token_exchange_failed");
      return NextResponse.redirect(dest.toString());
    }

    // Fetch verified Google userinfo
    const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    const googleUser = await userRes.json();
    if (!userRes.ok || !googleUser.email) {
      console.error("[Google OAuth Callback] Failed to fetch userinfo:", googleUser);
      const dest = new URL(returnUrl, origin);
      dest.searchParams.set("auth_error", "profile_fetch_failed");
      return NextResponse.redirect(dest.toString());
    }

    // Link or register student user
    const authResult = await loginOrRegisterOAuthStudent({
      email: googleUser.email,
      fullName: googleUser.name || googleUser.given_name || googleUser.email.split("@")[0],
      avatarUrl: googleUser.picture || null,
      deviceId,
    });

    if (!authResult.ok || !authResult.user) {
      const dest = new URL(returnUrl, origin);
      dest.searchParams.set("auth_error", authResult.errorCode || "auth_failed");
      return NextResponse.redirect(dest.toString());
    }

    // Success: return with session cookie (never leak session token in URL query parameter)
    const dest = new URL(returnUrl, origin);
    dest.searchParams.set("auth_success", "google");

    const res = NextResponse.redirect(dest.toString());
    if (authResult.token) {
      res.cookies.set("ruvren_session", authResult.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60, // 30 days
        path: "/",
      });
    }
    res.cookies.delete("ruvren_oauth_state");
    return res;
  } catch (err) {
    console.error("[Google OAuth Callback] Unhandled error:", err);
    const dest = new URL(returnUrl, origin);
    dest.searchParams.set("auth_error", "server_error");
    return NextResponse.redirect(dest.toString());
  }
}
