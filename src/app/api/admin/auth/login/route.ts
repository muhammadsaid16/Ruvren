import { NextResponse } from "next/server";
import {
  isAuthorizedAdminEmail,
  signAdminSession,
  getAdminSecret,
  timingSafeEqual,
  ADMIN_COOKIE_NAME,
} from "@/lib/admin-auth";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export async function POST(req: Request) {
  try {
    // Rate limit: 5 login attempts per 15 minutes per IP
    const ip = clientIp(req);
    const rl = rateLimit(`admin:login:${ip}`, 5, 15 * 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "محاولات تسجيل دخول كثيرة جداً. يرجى الانتظار 15 دقيقة والمحاولة مجدداً.",
        },
        { status: 429 }
      );
    }

    const { email, secretKey } = await req.json();

    const normalizedEmail = (email || "").trim().toLowerCase();
    const configuredPassword = getAdminSecret();

    if (!configuredPassword) {
      console.error("[Admin Auth Error] Neither ADMIN_SECRET_KEY nor ADMIN_PASSWORD is set.");
      return NextResponse.json(
        { ok: false, error: "خدمة تسجيل دخول المسؤولين غير مهيأة في الخادم." },
        { status: 500 }
      );
    }

    // Validate password with timing-safe comparison
    if (!secretKey || !timingSafeEqual(secretKey.trim(), configuredPassword)) {
      return NextResponse.json(
        { ok: false, error: "كلمة المرور غير صحيحة. يرجى إدخال كلمة مرور المشرف السرية." },
        { status: 401 }
      );
    }

    // Validate email against authorized admin whitelist
    if (!normalizedEmail || !isAuthorizedAdminEmail(normalizedEmail)) {
      return NextResponse.json(
        { ok: false, error: "هذا البريد غير مصرح له بالدخول كمسؤول في النظام." },
        { status: 403 }
      );
    }

    // Generate cryptographic HMAC-SHA256 session token
    const sessionToken = await signAdminSession(normalizedEmail);

    const res = NextResponse.json({
      ok: true,
      email: normalizedEmail,
      message: "تم تسجيل الدخول بنجاح",
    });

    res.cookies.set(ADMIN_COOKIE_NAME, encodeURIComponent(sessionToken), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return res;
  } catch (err) {
    console.error("[Admin Auth Exception]", err);
    return NextResponse.json(
      { ok: false, error: "حدث خطأ أثناء تسجيل الدخول" },
      { status: 500 }
    );
  }
}
