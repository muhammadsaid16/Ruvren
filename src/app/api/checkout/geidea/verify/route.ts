import { NextResponse } from "next/server";

// Keep a clear response for clients using the former verification URL.
export async function POST() {
  return NextResponse.json(
    { ok: false, error: "Geidea payment verification has been removed. Orders require manual review." },
    { status: 410 },
  );
}
