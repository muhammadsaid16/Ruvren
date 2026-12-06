import { NextRequest, NextResponse } from "next/server";
import { verifyUserToken, getStudentProfile } from "@/lib/user-auth";
import { grantGracePro, isAdminDataError } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

const GRACE_HOURS = 24;

/**
 * Grant a 24-hour Pro grace window and persist it on the account.
 *
 * The window used to live only in `localStorage`, so `logout()` wiped it and a
 * re-login (or a second device) came back as Free. Storing it as a real
 * `proExpiresAt` means entitlement is derived the same way for a grace window,
 * an admin grant and a paid plan — and it lapses on its own.
 */
export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");
    const bearer = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
    const token = bearer || req.cookies.get("ruvren_session")?.value;

    if (!token) {
      return NextResponse.json(
        { ok: false, error: "Sign in to start a trial." },
        { status: 401 }
      );
    }

    const verified = verifyUserToken(token);
    if (!verified.valid || !verified.userId) {
      return NextResponse.json({ ok: false, error: "Invalid session." }, { status: 401 });
    }

    const profile =
      (await getStudentProfile(verified.userId)) ||
      (verified.email ? await getStudentProfile(verified.email) : null);

    if (!profile) {
      return NextResponse.json({ ok: false, error: "Account not found." }, { status: 404 });
    }

    if (profile.isBanned) {
      return NextResponse.json(
        { ok: false, error: "This account has been suspended.", errorCode: "BANNED" },
        { status: 403 }
      );
    }

    if (profile.isPro) {
      return NextResponse.json(
        { ok: false, error: "Account already has active Pro access." },
        { status: 400 }
      );
    }

    if (profile.proExpiresAt) {
      return NextResponse.json(
        { ok: false, error: "Trial has already been redeemed for this account." },
        { status: 403 }
      );
    }

    const { ok, proExpiresAt } = await grantGracePro(profile.id, GRACE_HOURS);

    if (!ok) {
      return NextResponse.json(
        { ok: false, error: "Could not start the trial." },
        { status: 503 }
      );
    }

    return NextResponse.json({ ok: true, proExpiresAt, hours: GRACE_HOURS });
  } catch (err) {
    if (isAdminDataError(err)) {
      console.error("[Auth Grace] data error:", err);
      return NextResponse.json({ ok: false, error: err.userMessage }, { status: 503 });
    }
    console.error("[Auth Grace] Error:", err);
    return NextResponse.json({ ok: false, error: "Failed to start the trial." }, { status: 500 });
  }
}
