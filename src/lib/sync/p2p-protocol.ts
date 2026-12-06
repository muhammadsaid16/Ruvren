// ─── Peer-to-peer pairing protocol (transport: WebRTC DataChannel) ───
// Replaces the animated-QR air-gap transport. The wire format and the
// authorization check live here, deliberately free of any PeerJS import, so
// they can be unit-tested in Node and reused if the transport ever changes.
//
// A pairing code is eight digits and the peer id is `ruvren-<code>`. Both
// devices derive the same key and the same handshake secret from that code
// alone, so the user only ever reads or types eight digits.
//
// SECURITY, stated plainly: PeerJS id registration is unauthenticated, so a
// guessed code WILL get a DataChannel. That is why the payload is ENCRYPTED
// (p2p-crypto.ts) — a squatted connection receives ciphertext it cannot
// read. The code is the encryption key and nothing else, so both must be
// present on the device. Layered on top:
//   - eight digits make a live sweep of the space cost days, not hours;
//   - PBKDF2 pushes brute force offline onto the attacker's own CPU;
//   - the sender answers exactly ONE connection, then closes the peer;
//   - the code is single-use and short-lived (destroyed on success, timeout
//     and unmount).
// This is defence in depth. It is not a substitute for an authenticated
// signaling server, and an attacker with real GPU time can still crack a
// 10^8 key space.
//
// Wire messages (JSON over conn.send):
//   { t: "HELLO",   secret, deviceId, name }
//   { t: "DELTA",   iv, ct, since }  background sync, ENCRYPTED delta
//   { t: "PAYLOAD", iv, ct }         sender → receiver, ENCRYPTED bundle
//   { t: "PING" } / { t: "PONG" }    liveness, every 25s while connected
//   { t: "SYNC_SUCCESS", report }    receiver → sender, after a clean merge
//   { t: "SYNC_FAILED",  reason }    receiver → sender, merge refused

export const P2P_ID_PREFIX = "ruvren";
// Eight digits: a live sweep of the whole space costs ~11 days at 10 guesses/s,
// and the payload is encrypted regardless (see p2p-crypto.ts).
export const P2P_CODE_DIGITS = 8;
export const P2P_SECRET_HEX = 8;

/** Heartbeat cadence: short enough to notice a dead tab, long enough to be free. */
export const HEARTBEAT_MS = 25_000;

/** Messages we accept off the wire. Anything else is dropped silently. */
export type P2PMessage =
  | { t: "HELLO"; secret: string; deviceId: string; name?: string }
  | { t: "PAYLOAD"; iv: string; ct: string }
  | { t: "DELTA"; iv: string; ct: string; since: number }
  | { t: "PING" }
  | { t: "PONG" }
  | { t: "SYNC_SUCCESS"; report?: unknown }
  | { t: "SYNC_FAILED"; reason?: string };

/** Why a connection or transfer ended, for user-facing messaging. */
export type P2PFailure =
  | "invalid-code"
  | "unauthorized"
  | "connect-timeout"
  | "data-timeout"
  | "peer-unavailable"
  | "network"
  | "invalid-payload"
  | "same-device"
  | "closed";

function toHex(bytes: number[]): string {
  return bytes.map((b) => (b & 0xff).toString(16).padStart(2, "0")).join("");
}

/** FNV-1a — small, dependency-free, adequate for a handshake secret. */
function fnv1a(input: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Handshake secret for a code. Derived from the code ALONE — both devices
 * must arrive at the same value from nothing but the six digits. It is a
 * consistency check against a stray connection, NOT a secret: anyone who
 * knows the code can compute it.
 */
export function deriveSecret(code: string): string {
  let out = "";
  let seed = 0x811c9dc5;
  while (out.length < P2P_SECRET_HEX) {
    const mixed = `${code}:${seed}`;
    out += toHex([fnv1a(mixed, seed), fnv1a(mixed, seed ^ 0x5bf03635)]);
    seed = (seed * 33 + 0x9e3779b9) >>> 0;
  }
  return out.slice(0, P2P_SECRET_HEX);
}

/** `null` for anything that is not six digits. */
export function normalizeCode(raw: string): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return digits.length === P2P_CODE_DIGITS ? digits : null;
}

/** Cryptographically random code of P2P_CODE_DIGITS digits. */
export function generateCode(): string {
  const limit = 10 ** P2P_CODE_DIGITS;
  const bytes = new Uint32Array(2);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
    // 2^64 value modulo the digit space; the bias is negligible at 10^8.
    const v = (bytes[0] * 2 ** 32 + bytes[1]) % limit;
    return String(v).padStart(P2P_CODE_DIGITS, "0");
  }
  return String(Math.floor(Math.random() * limit)).padStart(P2P_CODE_DIGITS, "0");
}

export interface ParsedId {
  code: string;
}

/**
 * Accepts the full peer id (`ruvren-482910`) or a bare code typed by the user
 * (`482910`). `null` when no code can be read.
 */
export function parsePeerId(raw: string): ParsedId | null {
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text) return null;
  const withoutPrefix = text.startsWith(`${P2P_ID_PREFIX}-`) ? text.slice(P2P_ID_PREFIX.length + 1) : text;
  const code = normalizeCode(withoutPrefix.split("-").filter(Boolean)[0] ?? "");
  return code ? { code } : null;
}

/** The id both devices agree on from the six digits alone. */
export function buildPeerId(code: string): string {
  return `${P2P_ID_PREFIX}-${code}`;
}

export function isHello(msg: unknown): msg is Extract<P2PMessage, { t: "HELLO" }> {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as { t?: unknown; secret?: unknown };
  return m.t === "HELLO" && typeof m.secret === "string";
}

export function isPayload(msg: unknown): msg is Extract<P2PMessage, { t: "PAYLOAD" }> {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as { t?: unknown; iv?: unknown; ct?: unknown };
  return (
    m.t === "PAYLOAD" &&
    typeof m.iv === "string" && m.iv.length > 0 &&
    typeof m.ct === "string" && m.ct.length > 0
  );
}

/** Background delta: an encrypted delta payload plus the bookmark it covers. */
export function isDelta(msg: unknown): msg is Extract<P2PMessage, { t: "DELTA" }> {
  if (!msg || typeof msg !== "object") return false;
  const m = msg as { t?: unknown; iv?: unknown; ct?: unknown; since?: unknown };
  return (
    m.t === "DELTA" &&
    typeof m.iv === "string" && m.iv.length > 0 &&
    typeof m.ct === "string" && m.ct.length > 0 &&
    typeof m.since === "number"
  );
}

export function isPing(msg: unknown): msg is { t: "PING" } {
  return !!msg && typeof msg === "object" && (msg as { t?: unknown }).t === "PING";
}

export function isPong(msg: unknown): msg is { t: "PONG" } {
  return !!msg && typeof msg === "object" && (msg as { t?: unknown }).t === "PONG";
}

export function isSyncSuccess(msg: unknown): msg is Extract<P2PMessage, { t: "SYNC_SUCCESS" }> {
  return !!msg && typeof msg === "object" && (msg as { t?: unknown }).t === "SYNC_SUCCESS";
}

export function isSyncFailed(msg: unknown): msg is Extract<P2PMessage, { t: "SYNC_FAILED" }> {
  return !!msg && typeof msg === "object" && (msg as { t?: unknown }).t === "SYNC_FAILED";
}

/**
 * Constant-time-ish comparison. The secret is public to anyone who knows the
 * code, so this guards against a sloppy match, not a determined attacker.
 */
export function secretsMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}