import { NextRequest, NextResponse } from "next/server";
import {
  authenticateUserSession,
  getStudentProfile,
  restoreOrUpsertUser,
  updateUserProfile,
  sanitizeAuthUser,
  type AuthUser,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";

const SESSION_COOKIE = "ruvren_session";

const BANNED_MESSAGE = "This account has been suspended. Please contact support.";

/**
 * Reject a suspended session and clear its cookie, so the client stops
 * presenting a token that can never succeed again.
 */
function rejectBanned() {
  const res = NextResponse.json(
    { ok: false, error: BANNED_MESSAGE, errorCode: "BANNED" },
    { status: 403 }
  );
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const rawBearer = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
    const cookieToken = req.cookies.get(SESSION_COOKIE)?.value;

    const emailQuery = req.nextUrl.searchParams.get("email");
    const idQuery = req.nextUrl.searchParams.get("id");

    const auth = await authenticateUserSession(rawBearer, cookieToken);

    if (auth.valid && auth.userId) {
      let profile = await getStudentProfile(auth.userId);
      if (!profile && auth.email) {
        profile = await getStudentProfile(auth.email);
      }

      // Self-Healing: if the account is missing server-side (e.g. after a redeploy), restore it.
      if (!profile && auth.email) {
        let clientData: Partial<AuthUser> = {};
        const clientHeader = req.headers.get("x-client-session");
        if (clientHeader) {
          try {
            clientData = JSON.parse(Buffer.from(clientHeader, "base64").toString("utf8"));
          } catch {}
        }

        profile = await restoreOrUpsertUser({
          id: auth.userId,
          email: auth.email,
          fullName: clientData.fullName,
          avatarUrl: clientData.avatarUrl,
          isPro: false,
          proPlan: null,
          proExpiresAt: null,
          createdAt: clientData.createdAt,
          ordersCount: clientData.ordersCount,
        });
      }

      if (profile) {
        if (profile.isBanned) return rejectBanned();
        const res = NextResponse.json({
          ok: true,
          user: sanitizeAuthUser(profile),
          token: auth.freshToken || rawBearer || cookieToken,
        });
        if (auth.freshToken) {
          res.cookies.set(SESSION_COOKIE, auth.freshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 30 * 24 * 60 * 60,
            path: "/",
          });
        }
        return res;
      }
    }

    if (emailQuery || idQuery) {
      const profile = await getStudentProfile(emailQuery || idQuery!);
      if (profile && (profile.id === auth.userId || profile.email.toLowerCase() === auth.email?.toLowerCase())) {
        if (profile.isBanned) return rejectBanned();
        return NextResponse.json({ ok: true, user: sanitizeAuthUser(profile) });
      }
    }

    return NextResponse.json({ ok: false, error: "Not authenticated" }, { status: 401 });
  } catch (err) {
    console.error("[Auth Me API] Error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch user profile" },
      { status: 500 }
    );
  }
}

/**
 * Client→server session sync, fired shortly after a logged-in page loads.
 *
 * It returns the server's authoritative view of the account, which the client
 * stores. Because the request carries only profile data from the browser, it
 * can no longer be used to hand yourself Pro or to lift your own ban.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { token, user } = body;

    const authHeader = req.headers.get("authorization");
    const rawBearer = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
    const cookieToken = req.cookies.get(SESSION_COOKIE)?.value;

    const auth = await authenticateUserSession(token || rawBearer, cookieToken);
    if (!auth.valid || !auth.userId || !auth.email) {
      return NextResponse.json({ ok: false, error: "Invalid token" }, { status: 401 });
    }

    const restored = await restoreOrUpsertUser({
      id: auth.userId,
      email: auth.email,
      fullName: user?.fullName,
      avatarUrl: user?.avatarUrl,
      // Entitlements are strictly server-managed: ignore client-side Pro claims
      isPro: false,
      proPlan: null,
      proExpiresAt: null,
      createdAt: user?.createdAt,
      ordersCount: user?.ordersCount,
    });

    if (restored.isBanned) return rejectBanned();

    const res = NextResponse.json({
      ok: true,
      user: sanitizeAuthUser(restored),
      token: auth.freshToken || token || rawBearer || cookieToken,
    });
    if (auth.freshToken) {
      res.cookies.set(SESSION_COOKIE, auth.freshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60,
        path: "/",
      });
    }
    return res;
  } catch (err) {
    console.error("[Auth Me POST Sync Error]:", err);
    return NextResponse.json({ ok: false, error: "Failed to sync user" }, { status: 500 });
  }
}

/**
 * Update the authenticated student's profile (display name and/or avatar).
 */
export async function PATCH(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const rawBearer = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
    const cookieToken = req.cookies.get(SESSION_COOKIE)?.value;

    const auth = await authenticateUserSession(rawBearer, cookieToken);
    if (!auth.valid || !auth.userId) {
      return NextResponse.json({ ok: false, error: "Invalid token" }, { status: 401 });
    }

    const profile = await getStudentProfile(auth.userId);
    if (profile?.isBanned) return rejectBanned();

    const body = await req.json().catch(() => ({}));
    const { fullName, avatarUrl } = body;

    if (typeof fullName === "string" && fullName.trim().length > 100) {
      return NextResponse.json(
        { ok: false, error: "Display name cannot exceed 100 characters" },
        { status: 400 }
      );
    }

    if (typeof avatarUrl === "string" && avatarUrl.length > 500000) {
      return NextResponse.json(
        { ok: false, error: "Avatar image is too large. Max 500KB." },
        { status: 400 }
      );
    }

    const updated = await updateUserProfile(auth.userId, {
      fullName: typeof fullName === "string" ? fullName.trim() : undefined,
      avatarUrl:
        avatarUrl === null ? null : typeof avatarUrl === "string" ? avatarUrl : undefined,
    });

    if (!updated) {
      return NextResponse.json({ ok: false, error: "User not found" }, { status: 404 });
    }

    const res = NextResponse.json({
      ok: true,
      user: sanitizeAuthUser(updated),
      token: auth.freshToken || rawBearer || cookieToken,
    });
    if (auth.freshToken) {
      res.cookies.set(SESSION_COOKIE, auth.freshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60,
        path: "/",
      });
    }
    return res;
  } catch (err) {
    console.error("[Auth Me PATCH Error]:", err);
    return NextResponse.json({ ok: false, error: "Failed to update profile" }, { status: 500 });
  }
}
