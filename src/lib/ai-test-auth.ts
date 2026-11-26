/**
 * Test-only helper: mint a session token for an isolated file-store user.
 * Never import from production code.
 */
import { restoreOrUpsertUser, signUserToken } from "@/lib/user-auth";
import { getAdminStore, saveAdminStoreToDisk } from "@/lib/admin-data";

export interface AiTestUserOpts {
  isPro?: boolean;
  proPlan?: string | null;
  proExpiresAt?: string | null;
  dailyAiCount?: number;
  lastAiDate?: string | null;
  isBanned?: boolean;
}

/** Create a fresh user and return an `Authorization` header value + user id. */
export async function mintAiTestToken(opts: AiTestUserOpts = {}): Promise<{ header: string; userId: string }> {
  const uniq = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const email = `aiquota_${uniq}@test.app`;
  const restored = await restoreOrUpsertUser({
    id: `usr_aiq_${uniq}`,
    email,
    fullName: "AI Quota Tester",
  });

  const store = getAdminStore();
  const row = store.users.find(
    (u) => u.id === restored.id || u.email.toLowerCase() === email
  );
  if (!row) throw new Error("test user was not persisted to the store");
  if (opts.isPro !== undefined) row.isPro = opts.isPro;
  if (opts.proPlan !== undefined) row.proPlan = opts.proPlan;
  if (opts.proExpiresAt !== undefined) row.proExpiresAt = opts.proExpiresAt;
  if (opts.dailyAiCount !== undefined) row.dailyAiCount = opts.dailyAiCount;
  // Real rows always carry lastAiDate (DB default: now()). Stamp today unless
  // the test explicitly simulates a stale day — otherwise the gate would
  // (correctly) treat the row as stale and reset the preset counter to 0.
  row.lastAiDate = opts.lastAiDate !== undefined ? opts.lastAiDate : new Date().toISOString();
  if (opts.isBanned !== undefined) row.isBanned = opts.isBanned;
  saveAdminStoreToDisk();

  return { header: `Bearer ${signUserToken({ id: row.id, email: row.email })}`, userId: row.id };
}

/** Current server-side counter for assertions. */
export function testUserAiCount(userId: string): number {
  const row = getAdminStore().users.find((u) => u.id === userId);
  return row?.dailyAiCount ?? -1;
}
