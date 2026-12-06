import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Geidea orders are approved by an administrator. A callback alone cannot
// prove payment, so receiving one must not activate a subscription.
export async function POST() {
  return NextResponse.json({ ok: true, message: "Order remains pending for manual review." });
}

export async function GET() {
  return NextResponse.json({ ok: true, status: "Geidea orders require manual review" });
}
