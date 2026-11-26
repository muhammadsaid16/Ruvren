import { NextResponse } from "next/server";
import { isAuthenticatedAdmin, getAuthorizedAdminEmails } from "@/lib/admin-auth";
import { dataMode, hasDbUrl } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

function isConfigured(name: string): boolean {
  const v = process.env[name];
  return Boolean(v && v.trim().length > 0);
}

export async function GET(req: Request) {
  const auth = await isAuthenticatedAdmin(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    ok: true,
    dataMode: dataMode(),
    hasDbUrl: hasDbUrl(),
    adminEmailsConfigured: getAuthorizedAdminEmails().length > 0,
    checks: {
      ADMIN_SECRET_KEY_or_PASSWORD: isConfigured("ADMIN_SECRET_KEY") || isConfigured("ADMIN_PASSWORD"),
      ADMIN_EMAIL: isConfigured("ADMIN_EMAIL"),
      DATABASE_URL: isConfigured("DATABASE_URL") || isConfigured("POSTGRES_PRISMA_URL") || isConfigured("POSTGRES_URL"),
      DIRECT_URL: isConfigured("DIRECT_URL"),
      GEIDEA_MERCHANT_KEY: isConfigured("GEIDEA_MERCHANT_KEY"),
      GEIDEA_API_PASSWORD: isConfigured("GEIDEA_API_PASSWORD"),
      NEXT_PUBLIC_APP_URL: isConfigured("NEXT_PUBLIC_APP_URL"),
      TELEGRAM_BOT_TOKEN: isConfigured("TELEGRAM_BOT_TOKEN"),
      TELEGRAM_CHAT: isConfigured("TELEGRAM_CHAT_ID") || isConfigured("TELEGRAM_ADMIN_CHAT_ID"),
      DISCORD_WEBHOOK_URL: isConfigured("DISCORD_WEBHOOK_URL"),
    },
  });
}
