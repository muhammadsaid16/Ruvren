// ─── Pairing payload encryption (transport security) ─────────
// The six/eight-digit code is a spoken pairing code, so it is guessable: the
// PeerJS signaling server hands a DataChannel to whoever asks first. Rather
// than trying to stop that — which would need an authenticated signaling
// server, i.e. infrastructure — the library itself is encrypted.
//
// The receiver gets ciphertext and cannot read it without the key, and the
// key comes from PBKDF2 over the code. So a successful guess now buys an
// attacker nothing readable.
//
// What this does and does not buy:
//   + An intercepted / squatted DataChannel yields opaque bytes, not notes.
//   + Brute force moves OFFLINE onto the attacker's CPU and is slowed by
//     PBKDF2 iterations, instead of being a live race against one 30s window.
//   - The key space is still the code: 10^8 for eight digits. A determined
//     attacker with GPU time can still crack it. This is honest defence in
//     depth, not a substitute for an authenticated server.
//
// Both sides derive the key from the code alone, so nothing else is exchanged.

const PBKDF2_ITERATIONS = 210_000;
const SALT = new TextEncoder().encode("ruvren/p2p/v1");

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) {
    throw new Error("Web Crypto unavailable — pairing sync needs a secure context");
  }
  return c.subtle;
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** AES-GCM key for a pairing code. Same code ⇒ same key on both devices. */
export async function derivePairingKey(code: string): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", encoder.encode(code), "PBKDF2", false, [
    "deriveKey",
  ]);
  return subtle().deriveKey(
    { name: "PBKDF2", salt: SALT as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export interface SealedPayload {
  iv: string;
  ct: string;
}

/** Encrypt a bundle string with the code's key. */
export async function sealBundle(code: string, bundleJson: string): Promise<SealedPayload> {
  const key = await derivePairingKey(code);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    encoder.encode(bundleJson)
  );
  return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

/**
 * Decrypt a sealed payload. Returns null for a wrong code or any tampering —
 * AES-GCM authentication makes both indistinguishable, which is what we want.
 */
export async function unsealBundle(code: string, sealed: SealedPayload): Promise<string | null> {
  try {
    const key = await derivePairingKey(code);
    const plain = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(sealed.iv) as BufferSource },
      key,
      fromBase64(sealed.ct) as BufferSource
    );
    return decoder.decode(plain);
  } catch {
    return null;
  }
}