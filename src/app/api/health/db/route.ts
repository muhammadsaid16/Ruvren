import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasDbUrl } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

export async function GET() {
  const start = performance.now();

  if (!hasDbUrl()) {
    return NextResponse.json(
      {
        ok: false,
        status: "unconfigured",
        message: "Database is not configured in environment variables.",
      },
      { status: 503 }
    );
  }

  try {
    // Run a fast ping query
    await prisma.$queryRaw`SELECT 1 as ping`;
    const latencyMs = Math.round(performance.now() - start);

    return NextResponse.json({
      ok: true,
      status: "connected",
      latencyMs,
      timestamp: new Date().toISOString(),
      provider: "postgresql",
    });
  } catch (error: unknown) {
    console.error("[Database Health Error]", error);
    const latencyMs = Math.round(performance.now() - start);
    const isProd = process.env.NODE_ENV === "production";
    const message = isProd
      ? "Database connection failed"
      : error instanceof Error
      ? error.message
      : "Database connection failed";

    return NextResponse.json(
      {
        ok: false,
        status: "error",
        latencyMs,
        message,
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
