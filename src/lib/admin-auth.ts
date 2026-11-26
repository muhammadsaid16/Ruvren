import { cookies } from "next/headers";
import { NextRequest } from "next/server";

export const DEFAULT_ADMIN_EMAILS = [
  "newmosaeed@gmail.com",
  "seif10algaml@gmail.com",
];

export function getAuthorizedAdminEmails(): string[] {
  const envEmails = process.env.ADMIN_EMAIL;
  if (!envEmails) {
    // Fail-closed in production: no implicit admins. Keep the historic
    // defaults only for local dev / test so existing setups keep working.
    if (process.env.NODE_ENV === "production") return [];
    return DEFAULT_ADMIN_EMAILS;
  }
  return envEmails
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const authorized = getAuthorizedAdminEmails();
  return authorized.includes(email.trim().toLowerCase());
}

export const ADMIN_COOKIE_NAME = "ruvren_admin_session";

/**
 * Retrieves configured admin secret. Fails closed if not set.
 */
export function getAdminSecret(): string | null {
  const secret = process.env.ADMIN_SECRET_KEY || process.env.ADMIN_PASSWORD;
  return secret?.trim() || null;
}

/**
 * Constant-time string comparison to prevent timing attacks.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  // Always compare over the max length so mismatched lengths do not leak
  // via an early return (length oracle).
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * Verifies admin header key with constant-time equality check.
 */
export function verifyAdminHeaderKey(adminKeyHeader?: string | null): boolean {
  if (!adminKeyHeader) return false;
  const secret = getAdminSecret();
  if (!secret) return false;
  return timingSafeEqual(adminKeyHeader.trim(), secret);
}

/**
 * Web Crypto HMAC-SHA256 digest generator (Node & Edge compatible).
 */
async function computeHmacSha256(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Signs an authorized admin session token using HMAC-SHA256.
 * Format: email:timestamp:signature
 */
export async function signAdminSession(email: string): Promise<string> {
  const secret = getAdminSecret();
  if (!secret) {
    throw new Error("Admin secret is not configured in server environment.");
  }

  const normalizedEmail = email.trim().toLowerCase();
  const timestamp = Date.now().toString();
  const payload = `${normalizedEmail}:${timestamp}`;
  const signature = await computeHmacSha256(secret, payload);

  return `${payload}:${signature}`;
}

/**
 * Verifies an HMAC-SHA256 signed admin session token.
 * Validates expiration (7 days) and authorized email lists.
 */
export async function verifyAdminSession(
  cookieValue?: string | null
): Promise<{ valid: boolean; email?: string }> {
  if (!cookieValue) return { valid: false };
  const secret = getAdminSecret();
  if (!secret) return { valid: false };

  try {
    const decoded = decodeURIComponent(cookieValue);
    const parts = decoded.split(":");
    if (parts.length !== 3) return { valid: false };

    const [email, timestampStr, signature] = parts;
    const timestamp = parseInt(timestampStr, 10);
    if (!timestamp || isNaN(timestamp)) return { valid: false };

    // Enforce 7-day expiration and clock skew bound (max 1 minute in future)
    const MAX_SESSION_AGE_MS = 7 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    if (now - timestamp > MAX_SESSION_AGE_MS || timestamp > now + 60_000) {
      return { valid: false };
    }

    // Verify authorized email
    if (!isAuthorizedAdminEmail(email)) {
      return { valid: false };
    }

    // Recompute expected HMAC and verify with constant-time comparison
    const payload = `${email.toLowerCase()}:${timestampStr}`;
    const expectedSig = await computeHmacSha256(secret, payload);

    if (!timingSafeEqual(signature, expectedSig)) {
      return { valid: false };
    }

    return { valid: true, email };
  } catch {
    return { valid: false };
  }
}

/**
 * Validates whether the incoming NextRequest has an authorized admin session.
 */
export async function isAuthenticatedAdmin(req: NextRequest | Request): Promise<{
  authorized: boolean;
  email?: string;
}> {
  try {
    // 1. Check API header key
    const adminKeyHeader = req.headers.get("x-admin-key");
    if (verifyAdminHeaderKey(adminKeyHeader)) {
      return { authorized: true, email: "root@ruvren.local" };
    }

    // 2. Check session cookie
    let cookieValue: string | undefined;
    if ("cookies" in req && typeof (req as NextRequest).cookies?.get === "function") {
      cookieValue = (req as NextRequest).cookies.get(ADMIN_COOKIE_NAME)?.value;
    } else {
      const cookieStore = await cookies();
      cookieValue = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    }

    if (!cookieValue) return { authorized: false };

    const session = await verifyAdminSession(cookieValue);
    if (session.valid && session.email) {
      return { authorized: true, email: session.email };
    }

    return { authorized: false };
  } catch {
    return { authorized: false };
  }
}
