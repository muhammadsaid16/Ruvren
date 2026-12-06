import { NextRequest, NextResponse } from "next/server";
import { registerStudentUser, sanitizeAuthUser } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, fullName, password, deviceId } = body || {};

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json(
        { ok: false, error: "Please provide a valid email address." },
        { status: 400 }
      );
    }

    const result = await registerStudentUser({
      email,
      fullName,
      password,
      deviceId,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error, errorCode: result.errorCode },
        { status: result.errorCode === "USER_EXISTS" ? 409 : 400 }
      );
    }

    const response = NextResponse.json({
      ok: true,
      user: sanitizeAuthUser(result.user!),
      token: result.token,
    });

    if (result.token) {
      response.cookies.set("ruvren_session", result.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 30 * 24 * 60 * 60, // 30 days
        path: "/",
      });
    }

    return response;
  } catch (err) {
    console.error("[Auth Register API] Error:", err);
    return NextResponse.json(
      { ok: false, error: "An unexpected error occurred. Please try again." },
      { status: 500 }
    );
  }
}
