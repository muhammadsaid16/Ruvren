import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import {
  saveAdminStoreToDisk,
  loadAdminStoreFromDisk,
  hasDbUrl,
  getAdminStore,
  isProEffective,
  type AdminUser,
} from "@/lib/admin-data";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  passwordHash?: string | null;
  isPro: boolean;
  proPlan: string | null;
  proExpiresAt: string | null;
  isBanned: boolean;
  dailyAiCount: number;
  referralSource?: string | null;
  createdAt: string;
  ordersCount?: number;
}

export interface AuthResult {
  ok: boolean;
  user?: AuthUser;
  token?: string;
  error?: string;
  errorCode?: "INVALID_INPUT" | "USER_EXISTS" | "NOT_FOUND" | "WRONG_PASSWORD" | "PASSWORD_REQUIRED" | "BANNED" | "SERVER_ERROR";
}

declare global {
  var __devAuthSecret: string | undefined;
}

let cachedAuthSecret: string | null = null;
const DEV_SECRET_FILE = path.join(process.cwd(), ".dev-auth-secret");

export function getAuthSecret(): string {
  if (cachedAuthSecret) return cachedAuthSecret;
  const envSecret =
    process.env.AUTH_SECRET ||
    process.env.ADMIN_SECRET_KEY ||
    process.env.NEXTAUTH_SECRET;

  if (envSecret?.trim()) {
    let cleaned = envSecret.trim();
    if (
      (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))
    ) {
      cleaned = cleaned.slice(1, -1);
    }
    cachedAuthSecret = cleaned;
    return cachedAuthSecret;
  }

  if (process.env.NODE_ENV === "production") {
    try {
      if (fs.existsSync(DEV_SECRET_FILE)) {
        const saved = fs.readFileSync(DEV_SECRET_FILE, "utf8").trim();
        if (saved) {
          cachedAuthSecret = saved;
          return saved;
        }
      }
    } catch {}
    throw new Error("[Security] AUTH_SECRET or ADMIN_SECRET_KEY must be configured in production.");
  }

  try {
    if (fs.existsSync(DEV_SECRET_FILE)) {
      const saved = fs.readFileSync(DEV_SECRET_FILE, "utf8").trim();
      if (saved) {
        cachedAuthSecret = saved;
        return saved;
      }
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(DEV_SECRET_FILE, generated, "utf8");
    cachedAuthSecret = generated;
    return generated;
  } catch {
    if (!globalThis.__devAuthSecret) {
      globalThis.__devAuthSecret = crypto.randomBytes(32).toString("hex");
    }
    cachedAuthSecret = globalThis.__devAuthSecret;
    return cachedAuthSecret;
  }
}

const TOKEN_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/**
 * Hash a password securely with PBKDF2
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, "sha512").toString("hex");
  return `${salt}:${hash}`;
}

/**
 * Verify password against stored salt:hash
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, hash] = storedHash.split(":");
    if (!salt || !hash) return false;
    const verifyHash = crypto.pbkdf2Sync(password, salt, 10000, 64, "sha512").toString("hex");
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(verifyHash, "hex"));
  } catch {
    return false;
  }
}

/**
 * Create a signed session token for authenticated users
 */
export function signUserToken(user: { id: string; email: string }): string {
  const payload = `${user.id}:${user.email.toLowerCase().trim()}:${Date.now()}`;
  const sig = crypto.createHmac("sha256", getAuthSecret()).update(payload).digest("hex");
  return `${payload}:${sig}`;
}

/**
 * Verify session token
 */
export function verifyUserToken(token: string): { valid: boolean; userId?: string; email?: string } {
  if (!token || typeof token !== "string") return { valid: false };
  const parts = token.split(":");
  if (parts.length !== 4) return { valid: false };

  const [id, email, tsStr, sig] = parts;
  const ts = parseInt(tsStr, 10);
  const now = Date.now();
  if (isNaN(ts) || now - ts > TOKEN_EXPIRY_MS || ts > now + 60_000) {
    return { valid: false }; // expired
  }

  const payload = `${id}:${email}:${tsStr}`;
  const expectedSig = crypto.createHmac("sha256", getAuthSecret()).update(payload).digest("hex");

  try {
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expectedSig, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false };
    }
  } catch {
    return { valid: false };
  }

  return { valid: true, userId: id, email };
}

/**
 * Authenticate session from either bearer token or cookie token,
 * with self-healing re-verification if server secret was rotated.
 */
export async function authenticateUserSession(
  bearerToken?: string | null,
  cookieToken?: string | null
): Promise<{ valid: boolean; userId?: string; email?: string; freshToken?: string }> {
  const cleanBearer =
    bearerToken && bearerToken !== "undefined" && bearerToken !== "null"
      ? bearerToken.trim()
      : null;
  const cleanCookie =
    cookieToken && cookieToken !== "undefined" && cookieToken !== "null"
      ? cookieToken.trim()
      : null;

  // 1. Try bearer token
  if (cleanBearer) {
    const verified = verifyUserToken(cleanBearer);
    if (verified.valid && verified.userId && verified.email) {
      return { valid: true, userId: verified.userId, email: verified.email };
    }
  }

  // 2. Try cookie token
  if (cleanCookie) {
    const verified = verifyUserToken(cleanCookie);
    if (verified.valid && verified.userId && verified.email) {
      return { valid: true, userId: verified.userId, email: verified.email };
    }
  }

  return { valid: false };
}

function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

/**
 * Strip anything the browser has no business holding before it is serialised
 * into a response.
 *
 * The password hash in particular was being returned by login/register/me and
 * cached in the client's `localStorage`. The server always reads the hash from
 * the stored row when verifying a password, so the client never needed it.
 */
export function sanitizeAuthUser<T extends { passwordHash?: string | null }>(
  user: T
): Omit<T, "passwordHash"> {
  const safe: T = { ...user };
  delete safe.passwordHash;
  return safe;
}

/**
 * Is this display name a stand-in rather than something the user chose?
 *
 * Accounts created from a device id (or before an OAuth profile arrived) are
 * parked on `"Student"`. Such a name may be replaced by a real one on restore,
 * whereas a name the user actually has is left alone.
 */
function isPlaceholderName(name?: string | null): boolean {
  const trimmed = (name || "").trim();
  return trimmed === "" || trimmed === "Student";
}

/** Shape of the columns we read back off a `User` row. */
type UserRow = {
  id: string;
  email: string;
  fullName: string | null;
  avatarUrl: string | null;
  isPro: boolean;
  proPlan: string | null;
  proExpiresAt: Date | null;
  isBanned: boolean;
  dailyAiCount: number;
  createdAt: Date;
  passwordHash?: string | null;
  referralSource?: string | null;
};

/**
 * Single mapping from a stored row to the client-facing user.
 *
 * `isPro` is derived through {@link isProEffective} rather than copied from the
 * column, so an expired subscription reads as Free and an unexpired 24-hour
 * grace window reads as Pro — without needing a second boolean to be kept in
 * sync by hand.
 */
function toAuthUser(u: UserRow): AuthUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName || u.email.split("@")[0] || "Student",
    avatarUrl: u.avatarUrl || null,
    passwordHash: u.passwordHash ?? null,
    isPro: isProEffective(u),
    proPlan: u.proPlan,
    proExpiresAt: u.proExpiresAt ? u.proExpiresAt.toISOString() : null,
    isBanned: u.isBanned,
    dailyAiCount: u.dailyAiCount,
    referralSource: u.referralSource ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

/**
 * Restore an account the client still holds a valid token for, or create it.
 *
 * **Security boundary:** this is reached on every page load (the client POSTs
 * `/api/auth/me` shortly after mount), and its input comes from the browser.
 * Only *profile* fields may be written from that input. Entitlement
 * (`isPro` / `proPlan` / `proExpiresAt`) and moderation (`isBanned`) are
 * server-owned: an existing row is never overwritten from client data.
 *
 * The previous version wrote the client's values over the row wholesale, which
 * meant a browser with a stale cached session:
 *   - **un-banned** a banned account on its next page load, and
 *   - **reverted a freshly granted Pro subscription** back to Free,
 * both of which is exactly what the admin panel reported as "the change
 * disappears after a reload".
 */
export async function restoreOrUpsertUser(
  user: Partial<AuthUser> & { id: string; email: string }
): Promise<AuthUser> {
  const cleanEmail = normalizeEmail(user.email);
  const fullName = (user.fullName || "").trim() || cleanEmail.split("@")[0] || "Student";

  if (hasDbUrl()) {
    try {
      const existing = await prisma.user.findFirst({
        where: { OR: [{ email: cleanEmail }, { id: user.id }] },
      });

      if (existing) {
        const updated = await prisma.user.update({
          where: { id: existing.id },
          data: {
            // Fill gaps only — never clobber what the server already knows.
            fullName: isPlaceholderName(existing.fullName) ? fullName : existing.fullName,
            avatarUrl: existing.avatarUrl || user.avatarUrl || null,
          },
        });
        return toAuthUser(updated);
      }

      const created = await prisma.user.create({
        data: {
          id: user.id,
          email: cleanEmail,
          fullName,
          avatarUrl: user.avatarUrl || null,
          passwordHash: user.passwordHash || null,
          // A brand-new row has no server-side history, so the client's view is
          // the best available starting point.
          isPro: Boolean(user.isPro),
          proPlan: user.proPlan || null,
          proExpiresAt: user.proExpiresAt ? new Date(user.proExpiresAt) : null,
          createdAt: user.createdAt ? new Date(user.createdAt) : new Date(),
        },
      });
      return toAuthUser(created);
    } catch (err) {
      console.warn("[User Auth] restoreOrUpsertUser DB upsert failed:", err);
    }
  }

  loadAdminStoreFromDisk();
  const store = getAdminStore();
  const idx = store.users.findIndex(
    (u) => u.id === user.id || u.email.toLowerCase() === cleanEmail
  );

  if (idx >= 0) {
    const existing = store.users[idx];
    store.users[idx] = {
      ...existing,
      fullName: isPlaceholderName(existing.fullName) ? fullName : existing.fullName,
      avatarUrl: existing.avatarUrl || user.avatarUrl || null,
      ordersCount: Math.max(existing.ordersCount || 0, user.ordersCount || 0),
    };
    saveAdminStoreToDisk();
    return { ...store.users[idx], isPro: isProEffective(store.users[idx]) };
  }

  const created: AdminUser = {
    id: user.id,
    email: cleanEmail,
    fullName,
    avatarUrl: user.avatarUrl || null,
    passwordHash: user.passwordHash || null,
    isPro: Boolean(user.isPro),
    proPlan: user.proPlan || null,
    proExpiresAt: user.proExpiresAt || null,
    isBanned: false,
    dailyAiCount: typeof user.dailyAiCount === "number" ? user.dailyAiCount : 0,
    referralSource: user.referralSource || null,
    createdAt: user.createdAt || new Date().toISOString(),
    ordersCount: typeof user.ordersCount === "number" ? user.ordersCount : 0,
  };
  store.users.unshift(created);
  saveAdminStoreToDisk();
  return { ...created, isPro: isProEffective(created) };
}

/**
 * Update an existing user's display name and/or avatar.
 */
export async function updateUserProfile(
  userId: string,
  updates: { fullName?: string | null; avatarUrl?: string | null }
): Promise<AuthUser | null> {
  const newName =
    updates.fullName !== undefined
      ? (updates.fullName ? updates.fullName.trim() : "")
      : undefined;
  const newAvatar =
    updates.avatarUrl !== undefined ? (updates.avatarUrl || null) : undefined;

  if (hasDbUrl()) {
    try {
      const updated = await prisma.user.update({
        where: { id: userId },
        data: {
          ...(newName !== undefined ? { fullName: newName || null } : {}),
          ...(newAvatar !== undefined ? { avatarUrl: newAvatar } : {}),
        },
      });
      return toAuthUser(updated);
    } catch (err) {
      console.warn("[User Auth] updateUserProfile DB failed:", err);
    }
  }

  loadAdminStoreFromDisk();
  const store = getAdminStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx >= 0) {
    store.users[idx] = {
      ...store.users[idx],
      ...(newName !== undefined ? { fullName: newName } : {}),
      ...(newAvatar !== undefined ? { avatarUrl: newAvatar } : {}),
    };
    saveAdminStoreToDisk();
    return { ...store.users[idx], isPro: isProEffective(store.users[idx]) };
  }

  return null;
}

/**
 * Register a new student account, linking their Student/Device ID
 */
export async function registerStudentUser(params: {
  email: string;
  fullName?: string;
  password?: string;
  deviceId?: string;
}): Promise<AuthResult> {
  const email = normalizeEmail(params.email);
  if (!email || !email.includes("@")) {
    return { ok: false, errorCode: "INVALID_INPUT", error: "Please enter a valid email address." };
  }

  const fullName = (params.fullName || "").trim() || email.split("@")[0] || "Student";
  const passwordHash = params.password && params.password.length >= 4 ? hashPassword(params.password) : null;
  const preferredId = (params.deviceId || "").trim() || `usr_${crypto.randomBytes(6).toString("hex")}`;

  try {
    if (hasDbUrl()) {
      // Check existing user
      const existing = await prisma.user.findUnique({
        where: { email },
      });

      if (existing) {
        return {
          ok: false,
          errorCode: "USER_EXISTS",
          error: "An account with this email already exists. Please log in instead.",
        };
      }

      // Check if ID is taken, if so fallback to random
      let finalId = preferredId;
      const idConflict = await prisma.user.findUnique({
        where: { id: finalId },
      });
      if (idConflict) {
        finalId = `usr_${crypto.randomBytes(6).toString("hex")}`;
      }

      const created = await prisma.user.create({
        data: {
          id: finalId,
          email,
          fullName,
          passwordHash,
          isPro: false,
        },
      });

      const user: AuthUser = {
        id: created.id,
        email: created.email,
        fullName: created.fullName || fullName,
        avatarUrl: created.avatarUrl || null,
        isPro: created.isPro,
        proPlan: created.proPlan,
        proExpiresAt: created.proExpiresAt ? created.proExpiresAt.toISOString() : null,
        isBanned: created.isBanned,
        dailyAiCount: created.dailyAiCount,
        createdAt: created.createdAt.toISOString(),
      };

      // Also track in memory fallback & disk store
      const store = getAdminStore();
      const idx = store.users.findIndex((u) => u.id === user.id || u.email === user.email);
      if (idx >= 0) store.users[idx] = user;
      else store.users.push(user);
      saveAdminStoreToDisk();

      const token = signUserToken(user);
      return { ok: true, user, token };
    }
  } catch (err) {
    console.warn("[User Auth] Prisma create failed, falling back to memory store:", err);
  }

  // Memory Store Fallback
  const store = getAdminStore();
  const existingMem = store.users.find((u) => u.email === email);
  if (existingMem) {
    return {
      ok: false,
      errorCode: "USER_EXISTS",
      error: "An account with this email already exists. Please log in instead.",
    };
  }

  // Prevent duplicate ID collision if another user already registered on this device
  let finalId = preferredId;
  if (!finalId || store.users.some((u) => u.id === finalId)) {
    finalId = `usr_${crypto.randomBytes(6).toString("hex")}`;
  }

  const user: AuthUser = {
    id: finalId,
    email,
    fullName,
    avatarUrl: null,
    passwordHash,
    isPro: false,
    proPlan: null,
    proExpiresAt: null,
    isBanned: false,
    dailyAiCount: 0,
    createdAt: new Date().toISOString(),
  };

  store.users.push(user);
  saveAdminStoreToDisk();
  const token = signUserToken(user);
  return { ok: true, user, token };
}

/**
 * Login an existing student account
 */
export async function loginStudentUser(params: {
  email: string;
  password?: string;
  deviceId?: string;
}): Promise<AuthResult> {
  const email = normalizeEmail(params.email);
  if (!email || !email.includes("@")) {
    return { ok: false, errorCode: "INVALID_INPUT", error: "Please enter a valid email address." };
  }

  try {
    if (hasDbUrl()) {
      const dbUser = await prisma.user.findUnique({
        where: { email },
      });

      if (!dbUser) {
        return {
          ok: false,
          errorCode: "NOT_FOUND",
          error: "No account found with this email. Please create an account first.",
        };
      }

      if (dbUser.isBanned) {
        return {
          ok: false,
          errorCode: "BANNED",
          error: "This account has been suspended. Please contact support.",
        };
      }

      // If the account does not have a password set (e.g. OAuth-only or device-created),
      // password-based login must fail closed.
      if (!dbUser.passwordHash) {
        return {
          ok: false,
          errorCode: "PASSWORD_REQUIRED",
          error: "This account was registered without a password. Please sign in using Google OAuth.",
        };
      }

      if (!params.password) {
        return {
          ok: false,
          errorCode: "PASSWORD_REQUIRED",
          error: "This account has a password. Please enter it to continue.",
        };
      }
      const isValid = verifyPassword(params.password, dbUser.passwordHash);
      if (!isValid) {
        return {
          ok: false,
          errorCode: "WRONG_PASSWORD",
          error: "Incorrect password. Please try again.",
        };
      }

      const user = toAuthUser(dbUser);

      const token = signUserToken(user);

      // Ensure user is synced to admin store and persisted to disk
      const store = getAdminStore();
      const idx = store.users.findIndex((u) => u.id === user.id || u.email.toLowerCase() === user.email.toLowerCase());
      if (idx >= 0) store.users[idx] = { ...store.users[idx], ...user };
      else store.users.unshift(user);
      saveAdminStoreToDisk();

      return { ok: true, user, token };
    }
  } catch (err) {
    console.warn("[User Auth] Prisma login failed, falling back to memory store:", err);
  }

  // Memory fallback
  const store = getAdminStore();
  const memUser = store.users.find((u) => u.email.toLowerCase() === email);
  if (!memUser) {
    return {
      ok: false,
      errorCode: "NOT_FOUND",
      error: "No account found with this email. Please create an account first.",
    };
  }

  const activeUser = memUser;
  if (!activeUser) {
    return {
      ok: false,
      errorCode: "NOT_FOUND",
      error: "No account found with this email. Please create an account first.",
    };
  }

  if (activeUser.isBanned) {
    return {
      ok: false,
      errorCode: "BANNED",
      error: "This account has been suspended. Please contact support.",
    };
  }

  if (!activeUser.passwordHash) {
    return {
      ok: false,
      errorCode: "PASSWORD_REQUIRED",
      error: "This account was registered without a password. Please sign in using Google OAuth.",
    };
  }

  if (!params.password) {
    return {
      ok: false,
      errorCode: "PASSWORD_REQUIRED",
      error: "This account has a password. Please enter it to continue.",
    };
  }
  const isValid = verifyPassword(params.password, activeUser.passwordHash);
  if (!isValid) {
    return {
      ok: false,
      errorCode: "WRONG_PASSWORD",
      error: "Incorrect password. Please try again.",
    };
  }

  const token = signUserToken(activeUser);
  return { ok: true, user: activeUser, token };
}

/**
 * Fetch fresh user profile by ID or Email
 */
export async function getStudentProfile(identifier: string): Promise<AuthUser | null> {
  const clean = identifier.trim().toLowerCase();
  try {
    if (hasDbUrl()) {
      const dbUser = await prisma.user.findFirst({
        where: {
          OR: [{ id: identifier }, { email: clean }],
        },
      });

      if (dbUser) {
        return toAuthUser(dbUser);
      }
    }
  } catch (err) {
    console.warn("[User Auth] getStudentProfile DB query failed:", err);
  }

  const store = getAdminStore();
  const memUser = store.users.find(
    (u) => u.id === identifier || u.email.toLowerCase() === clean
  );
  if (!memUser) return null;
  return {
    id: memUser.id,
    email: memUser.email,
    fullName: memUser.fullName || memUser.email.split("@")[0] || "Student",
    avatarUrl: memUser.avatarUrl || null,
    isPro: isProEffective(memUser),
    proPlan: memUser.proPlan,
    proExpiresAt: memUser.proExpiresAt,
    isBanned: memUser.isBanned,
    dailyAiCount: memUser.dailyAiCount,
    createdAt: memUser.createdAt,
  };
}

/**
 * Register or login an OAuth student (e.g. Google)
 */
export async function loginOrRegisterOAuthStudent(params: {
  email: string;
  fullName?: string;
  avatarUrl?: string | null;
  deviceId?: string;
}): Promise<AuthResult> {
  const email = normalizeEmail(params.email);
  if (!email || !email.includes("@")) {
    return { ok: false, errorCode: "INVALID_INPUT", error: "Please provide a valid email address." };
  }

  const fullName = (params.fullName || "").trim() || email.split("@")[0] || "Student";
  const preferredId = (params.deviceId || "").trim() || `usr_${crypto.randomBytes(6).toString("hex")}`;

  try {
    if (hasDbUrl()) {
      let dbUser = await prisma.user.findUnique({
        where: { email },
      });

      if (dbUser) {
        if (dbUser.isBanned) {
          return {
            ok: false,
            errorCode: "BANNED",
            error: "This account has been suspended. Please contact support.",
          };
        }

        // Update avatar or name if provided
        if (params.avatarUrl || (fullName && fullName !== "Student")) {
          try {
            dbUser = await prisma.user.update({
              where: { email },
              data: {
                ...(params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
                ...(fullName && fullName !== "Student" ? { fullName } : {}),
              },
            });
          } catch (err) {
            // Sign-in still succeeds; only the profile refresh is skipped.
            console.error("[auth] Could not update the profile during OAuth login:", err);
          }
        }

        const user = toAuthUser(dbUser);

        const store = getAdminStore();
        const idx = store.users.findIndex((u) => u.id === user.id || u.email === user.email);
        if (idx >= 0) store.users[idx] = user;
        else store.users.push(user);
        saveAdminStoreToDisk();

        const token = signUserToken(user);
        return { ok: true, user, token };
      }

      // Create new OAuth student
      let finalId = preferredId;
      const idConflict = await prisma.user.findUnique({
        where: { id: finalId },
      });
      if (idConflict) {
        finalId = `usr_${crypto.randomBytes(6).toString("hex")}`;
      }

      const created = await prisma.user.create({
        data: {
          id: finalId,
          email,
          fullName,
          avatarUrl: params.avatarUrl || null,
          passwordHash: null,
          isPro: false,
        },
      });

      const user = toAuthUser(created);

      const store = getAdminStore();
      const idx = store.users.findIndex((u) => u.id === user.id || u.email === user.email);
      if (idx >= 0) store.users[idx] = user;
      else store.users.push(user);
      saveAdminStoreToDisk();

      const token = signUserToken(user);
      return { ok: true, user, token };
    }
  } catch (err) {
    console.warn("[User Auth] Prisma OAuth login/register failed, falling back to memory store:", err);
  }

  // Memory/Disk Fallback
  const store = getAdminStore();
  let memUser = store.users.find((u) => u.email.toLowerCase() === email);

  if (memUser) {
    if (memUser.isBanned) {
      return {
        ok: false,
        errorCode: "BANNED",
        error: "This account has been suspended. Please contact support.",
      };
    }
    if (params.avatarUrl) memUser.avatarUrl = params.avatarUrl;
    if (fullName && fullName !== "Student") memUser.fullName = fullName;
  } else {
    let finalId = preferredId;
    if (!finalId || store.users.some((u) => u.id === finalId)) {
      finalId = `usr_${crypto.randomBytes(6).toString("hex")}`;
    }

    const newUser: AdminUser = {
      id: finalId,
      email,
      fullName,
      avatarUrl: params.avatarUrl || null,
      passwordHash: null,
      isPro: false,
      proPlan: null,
      proExpiresAt: null,
      isBanned: false,
      dailyAiCount: 0,
      createdAt: new Date().toISOString(),
    };
    store.users.push(newUser);
    memUser = newUser;
  }

  saveAdminStoreToDisk();
  const activeUser = memUser;
  if (!activeUser) {
    return {
      ok: false,
      errorCode: "SERVER_ERROR",
      error: "Failed to establish user account.",
    };
  }
  const token = signUserToken(activeUser);
  return { ok: true, user: activeUser, token };
}
