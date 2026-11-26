// ─── Crockford Base32 & Pairing Identifier Derivation ─────────
//
// Crockford's Base32 alphabet avoids ambiguous characters:
// 0123456789ABCDEFGHJKMNPQRSTVWXYZ (32 chars)
// I and L map to 1, O maps to 0, U maps to V.
//
// Peer IDs are derived deterministically using pure JS SHA-256:
//   host peer id  = "ruvren-" + base32(SHA-256("peer|" + code))[0..16]
//   guest peer id = "ruvren-g" + base32(SHA-256("peer-guest|" + code))[0..16]
//
// The Token Trick:
//   A stable token per peer id is saved under "sync:token:<peer id>".
//   When reloading, PeerJS passes this token to the broker, allowing the
//   reloaded device to reclaim its peer ID without "ID is taken" errors.

import { sha256 } from "./device-sync-cipher";

export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const DISPLAY_PREFIX = "RUV";

/**
 * Encode raw bytes into Crockford Base32 string (lowercase or uppercase).
 */
export function encodeCrockford(bytes: Uint8Array): string {
  let result = "";
  let buffer = 0;
  let bitsLeft = 0;

  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | bytes[i];
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      bitsLeft -= 5;
      const index = (buffer >> bitsLeft) & 31;
      result += CROCKFORD_ALPHABET[index];
    }
  }

  if (bitsLeft > 0) {
    const index = (buffer << (5 - bitsLeft)) & 31;
    result += CROCKFORD_ALPHABET[index];
  }

  return result;
}

/**
 * Generates a fresh 12-character Crockford pairing code (60 bits of entropy).
 * Formatted as RUV-XXXX-XXXX-XXXX for human readability.
 */
export function generatePairingCode(): { raw: string; formatted: string } {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  const raw = encodeCrockford(bytes).slice(0, 12);
  const formatted = `${DISPLAY_PREFIX}-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
  return { raw, formatted };
}

/**
 * Normalise every input:
 * 1. Convert to uppercase.
 * 2. Drop spaces, dashes, dots, and separators.
 * 3. Resolve confused characters: I & L -> 1, O -> 0, U -> V.
 * 4. Drop display prefix only when the full formatted form was typed.
 */
export function normalizePairingCode(input: string): string {
  if (!input) return "";

  let cleaned = input.trim().toUpperCase();

  // Check if user entered full 15/16 char format with prefix like RUV-XXXX-XXXX-XXXX or RXT-XXXX...
  // Only drop prefix if input starts with PREFIX- and has full length, so random code starting with RUV is not mangled.
  const prefixMatch = cleaned.match(/^(RUV|RXT)[-\s_]?([0-9A-Z-\s_]{12,18})$/);
  if (prefixMatch) {
    cleaned = prefixMatch[2];
  }

  // Strip all non-alphanumeric separators (dashes, spaces, underscores, colons)
  cleaned = cleaned.replace(/[-_\s:.]/g, "");

  // Resolve confused characters
  let normalized = "";
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "I" || ch === "L") {
      normalized += "1";
    } else if (ch === "O") {
      normalized += "0";
    } else if (ch === "U") {
      normalized += "V";
    } else {
      normalized += ch;
    }
  }

  return normalized;
}

/**
 * Validates whether the normalized code is a valid 12-character Crockford string.
 */
export function isValidPairingCode(normalizedCode: string): boolean {
  if (normalizedCode.length !== 12) return false;
  for (let i = 0; i < normalizedCode.length; i++) {
    if (!CROCKFORD_ALPHABET.includes(normalizedCode[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Format a 12-char normalized code as RUV-XXXX-XXXX-XXXX for display.
 */
export function formatDisplayCode(normalizedCode: string): string {
  if (normalizedCode.length <= 4) return normalizedCode;
  if (normalizedCode.length <= 8) return `${normalizedCode.slice(0, 4)}-${normalizedCode.slice(4)}`;
  return `${DISPLAY_PREFIX}-${normalizedCode.slice(0, 4)}-${normalizedCode.slice(4, 8)}-${normalizedCode.slice(8, 12)}`;
}

/**
 * Deterministically derive the Host Peer ID from the normalized pairing code.
 * host peer id = "ruvren-" + base32(SHA-256("peer|" + code))[0..16]
 */
export function deriveHostPeerId(code: string): string {
  const norm = normalizePairingCode(code);
  const hash = sha256(`peer|${norm}`);
  const b32 = encodeCrockford(hash).toLowerCase();
  return `ruvren-${b32.slice(0, 16)}`;
}

/**
 * Deterministically derive the Guest Peer ID from the normalized pairing code.
 * guest peer id = "ruvren-g" + base32(SHA-256("peer-guest|" + code))[0..16]
 */
export function deriveGuestPeerId(code: string): string {
  const norm = normalizePairingCode(code);
  const hash = sha256(`peer-guest|${norm}`);
  const b32 = encodeCrockford(hash).toLowerCase();
  return `ruvren-g${b32.slice(0, 16)}`;
}

/**
 * Generate a random fallback guest ID if guest ID is taken by another phone.
 */
export function deriveRandomGuestPeerId(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `ruvren-g-${encodeCrockford(bytes).toLowerCase().slice(0, 12)}`;
}

/**
 * The Token Trick:
 * Returns the stable 16-byte token for a given peer ID from localStorage,
 * or generates and stores a new one.
 */
export function getPeerToken(peerId: string): string {
  if (typeof window === "undefined" || !window.localStorage) {
    return "00112233445566778899aabbccddeeff";
  }

  const key = `sync:token:${peerId}`;
  let token = window.localStorage.getItem(key);
  if (!token) {
    const bytes = new Uint8Array(16);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    token = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    window.localStorage.setItem(key, token);
  }
  return token;
}

/**
 * Clears the stored token for a given peer ID.
 */
export function clearPeerToken(peerId: string): void {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.removeItem(`sync:token:${peerId}`);
  }
}
