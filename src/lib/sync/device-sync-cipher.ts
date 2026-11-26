// ─── Pure JavaScript SHA-256, HMAC-SHA-256, and Stream Cipher ─────────
//
// Works across secure (HTTPS) and non-secure (plain HTTP / local LAN IP)
// environments without requiring window.crypto.subtle.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function toBytes(data: Uint8Array | string): Uint8Array {
  if (typeof data === "string") {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(data);
    }
    const buf = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) {
      buf[i] = data.charCodeAt(i) & 0xff;
    }
    return buf;
  }
  return data;
}

/**
 * Pure JavaScript SHA-256 implementation (FIPS 180-4 standard).
 */
export function sha256(data: Uint8Array | string): Uint8Array {
  const bytes = toBytes(data);
  const bitLength = bytes.length * 8;

  const withPaddingLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(withPaddingLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const hi = Math.floor(bitLength / 0x100000000);
  const lo = bitLength >>> 0;
  view.setUint32(withPaddingLength - 8, hi, false);
  view.setUint32(withPaddingLength - 4, lo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < withPaddingLength; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (((w[i - 16] + s0) | 0) + ((w[i - 7] + s1) | 0)) | 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = ((((h + S1) | 0) + ((ch + K[i]) | 0)) | 0) + w[i] | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

/**
 * Pure JavaScript HMAC-SHA-256 implementation (RFC 2104).
 */
export function hmacSha256(keyData: Uint8Array | string, messageData: Uint8Array | string): Uint8Array {
  let key = toBytes(keyData);
  const message = toBytes(messageData);

  if (key.length > 64) {
    key = sha256(key);
  }
  const paddedKey = new Uint8Array(64);
  paddedKey.set(key);

  const oKeyPad = new Uint8Array(64);
  const iKeyPad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    oKeyPad[i] = paddedKey[i] ^ 0x5c;
    iKeyPad[i] = paddedKey[i] ^ 0x36;
  }

  const innerMsg = new Uint8Array(64 + message.length);
  innerMsg.set(iKeyPad, 0);
  innerMsg.set(message, 64);
  const innerHash = sha256(innerMsg);

  const outerMsg = new Uint8Array(64 + 32);
  outerMsg.set(oKeyPad, 0);
  outerMsg.set(innerHash, 64);
  return sha256(outerMsg);
}

/**
 * Constant-time byte array comparison.
 */
export function constantTimeCompare(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Helper to encode Uint8Array to base64.
 */
export function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Helper to decode base64 to Uint8Array.
 */
export function base64ToUint8(b64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(b64, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Derives a 32-byte shared sync key from the pairing code:
 * key = SHA-256("app.device-sync.v1|" + pairingCode)
 */
export function deriveSyncKey(pairingCode: string): Uint8Array {
  return sha256(`app.device-sync.v1|${pairingCode}`);
}

/**
 * Encrypt a plaintext message into an authenticated envelope:
 *   keystream  = SHA-256(key || nonce || counterBE32) for counter = 0, 1, 2...
 *   ciphertext = plaintext XOR keystream
 *   tag        = HMAC-SHA-256(key, nonce || ciphertext)[0..16]
 *   envelope   = base64(nonce || tag || ciphertext)
 */
export function encryptPayload(key: Uint8Array, plaintext: Uint8Array | string): string {
  const plainBytes = toBytes(plaintext);
  const nonce = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(nonce);
  } else {
    for (let i = 0; i < nonce.length; i++) {
      nonce[i] = Math.floor(Math.random() * 256);
    }
  }

  const ciphertext = new Uint8Array(plainBytes.length);
  const blockInput = new Uint8Array(32 + 16 + 4);
  blockInput.set(key, 0);
  blockInput.set(nonce, 32);
  const blockView = new DataView(blockInput.buffer, blockInput.byteOffset, blockInput.byteLength);

  let counter = 0;
  let offset = 0;
  while (offset < plainBytes.length) {
    blockView.setUint32(48, counter, false);
    const streamBlock = sha256(blockInput);
    const take = Math.min(32, plainBytes.length - offset);
    for (let i = 0; i < take; i++) {
      ciphertext[offset + i] = plainBytes[offset + i] ^ streamBlock[i];
    }
    offset += take;
    counter++;
  }

  const macData = new Uint8Array(16 + ciphertext.length);
  macData.set(nonce, 0);
  macData.set(ciphertext, 16);
  const fullMac = hmacSha256(key, macData);
  const tag = fullMac.slice(0, 16);

  const envelopeBytes = new Uint8Array(16 + 16 + ciphertext.length);
  envelopeBytes.set(nonce, 0);
  envelopeBytes.set(tag, 16);
  envelopeBytes.set(ciphertext, 32);

  return uint8ToBase64(envelopeBytes);
}

/**
 * Decrypt an authenticated envelope. Verifies tag constant-time before decrypting.
 * Returns null if authentication fails or envelope is invalid.
 */
export function decryptPayload(key: Uint8Array, envelopeB64: string): Uint8Array | null {
  try {
    const raw = base64ToUint8(envelopeB64);
    if (raw.length < 32) return null; // Minimum 16 bytes nonce + 16 bytes tag

    const nonce = raw.slice(0, 16);
    const tag = raw.slice(16, 32);
    const ciphertext = raw.slice(32);

    const macData = new Uint8Array(16 + ciphertext.length);
    macData.set(nonce, 0);
    macData.set(ciphertext, 16);
    const fullMac = hmacSha256(key, macData);
    const expectedTag = fullMac.slice(0, 16);

    if (!constantTimeCompare(tag, expectedTag)) {
      return null;
    }

    const plaintext = new Uint8Array(ciphertext.length);
    const blockInput = new Uint8Array(32 + 16 + 4);
    blockInput.set(key, 0);
    blockInput.set(nonce, 32);
    const blockView = new DataView(blockInput.buffer, blockInput.byteOffset, blockInput.byteLength);

    let counter = 0;
    let offset = 0;
    while (offset < ciphertext.length) {
      blockView.setUint32(48, counter, false);
      const streamBlock = sha256(blockInput);
      const take = Math.min(32, ciphertext.length - offset);
      for (let i = 0; i < take; i++) {
        plaintext[offset + i] = ciphertext[offset + i] ^ streamBlock[i];
      }
      offset += take;
      counter++;
    }

    return plaintext;
  } catch {
    return null;
  }
}

/**
 * Creates an HMAC authentication proof over a challenge nonce:
 * proof = HMAC-SHA-256(key, "app.device-sync.auth|" + nonce)
 */
export function createAuthProof(key: Uint8Array, nonce: string): string {
  const hmac = hmacSha256(key, `app.device-sync.auth|${nonce}`);
  return uint8ToBase64(hmac);
}

/**
 * Verifies an auth proof against the expected nonce using constant-time comparison.
 */
export function verifyAuthProof(key: Uint8Array, nonce: string, proofB64: string): boolean {
  try {
    const expectedHmac = hmacSha256(key, `app.device-sync.auth|${nonce}`);
    const proofBytes = base64ToUint8(proofB64);
    return constantTimeCompare(expectedHmac, proofBytes);
  } catch {
    return false;
  }
}
