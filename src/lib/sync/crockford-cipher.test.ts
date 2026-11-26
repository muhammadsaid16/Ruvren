import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import {
  sha256,
  hmacSha256,
  constantTimeCompare,
  deriveSyncKey,
  encryptPayload,
  decryptPayload,
  createAuthProof,
  verifyAuthProof,
} from "./device-sync-cipher";
import {
  generatePairingCode,
  normalizePairingCode,
  isValidPairingCode,
  deriveHostPeerId,
  deriveGuestPeerId,
} from "./crockford";

describe("device-sync-cipher", () => {
  it("matches Node crypto sha256 output", () => {
    const testCases = [
      "",
      "hello world",
      "app.device-sync.v1|RUV-9F5Y-KKBQ-QA8P",
      "Unicode test: مرحبا بك في روفرن",
    ];

    for (const msg of testCases) {
      const nodeHash = crypto.createHash("sha256").update(msg).digest("hex");
      const ourHash = Buffer.from(sha256(msg)).toString("hex");
      expect(ourHash).toBe(nodeHash);
    }
  });

  it("matches Node crypto hmac-sha256 output", () => {
    const keys = ["secret-key", "short", "a-very-long-key-that-exceeds-sixty-four-bytes-in-length-and-must-be-hashed-first"];
    const messages = ["test payload", "", "another test message with numbers 1234567890"];

    for (const key of keys) {
      for (const msg of messages) {
        const nodeHmac = crypto.createHmac("sha256", key).update(msg).digest("hex");
        const ourHmac = Buffer.from(hmacSha256(key, msg)).toString("hex");
        expect(ourHmac).toBe(nodeHmac);
      }
    }
  });

  it("performs constant-time comparison correctly", () => {
    const a = new Uint8Array([1, 2, 3, 4]);
    const b = new Uint8Array([1, 2, 3, 4]);
    const c = new Uint8Array([1, 2, 3, 5]);
    const d = new Uint8Array([1, 2, 3]);

    expect(constantTimeCompare(a, b)).toBe(true);
    expect(constantTimeCompare(a, c)).toBe(false);
    expect(constantTimeCompare(a, d)).toBe(false);
  });

  it("encrypts and decrypts payloads correctly", () => {
    const key = deriveSyncKey("RUV-9F5Y-KKBQ-QA8P");
    const secretMessage = JSON.stringify({
      table: "notes",
      record: { id: "n1", title: "Study plan for Pathology" },
    });

    const envelope = encryptPayload(key, secretMessage);
    const decrypted = decryptPayload(key, envelope);
    expect(decrypted).not.toBeNull();
    expect(new TextDecoder().decode(decrypted!)).toBe(secretMessage);
  });

  it("rejects tampered ciphertext or wrong keys", () => {
    const keyA = deriveSyncKey("RUV-9F5Y-KKBQ-QA8P");
    const keyB = deriveSyncKey("RUV-1111-2222-3333");
    const envelope = encryptPayload(keyA, "sensitive data");

    // Decrypt with wrong key
    expect(decryptPayload(keyB, envelope)).toBeNull();

    // Tamper with envelope
    const raw = Buffer.from(envelope, "base64");
    raw[raw.length - 1] ^= 0x01; // flip last bit
    const tampered = raw.toString("base64");
    expect(decryptPayload(keyA, tampered)).toBeNull();
  });

  it("verifies handshake auth proof", () => {
    const key = deriveSyncKey("RUV-9F5Y-KKBQ-QA8P");
    const nonce = "challenge-random-nonce-1234";

    const proof = createAuthProof(key, nonce);
    expect(verifyAuthProof(key, nonce, proof)).toBe(true);
    expect(verifyAuthProof(key, "wrong-nonce", proof)).toBe(false);

    const wrongKey = deriveSyncKey("OTHER-CODE");
    expect(verifyAuthProof(wrongKey, nonce, proof)).toBe(false);
  });
});

describe("crockford pairing code", () => {
  it("normalizes user inputs cleanly and resolves ambiguous characters", () => {
    // I/L -> 1, O -> 0, U -> V
    expect(normalizePairingCode("ilou")).toBe("110V");
    expect(normalizePairingCode("I-L-O-U")).toBe("110V");
    expect(normalizePairingCode("ruv-9f5y-kkbq-qa8p")).toBe("9F5YKKBQQA8P");
    expect(normalizePairingCode("RXT-9F5Y-KKBQ-QA8P")).toBe("9F5YKKBQQA8P");
    expect(normalizePairingCode("  9f5y kkbq qa8p  ")).toBe("9F5YKKBQQA8P");
  });

  it("generates valid pairing codes", () => {
    for (let i = 0; i < 10; i++) {
      const { raw, formatted } = generatePairingCode();
      expect(raw.length).toBe(12);
      expect(isValidPairingCode(raw)).toBe(true);
      expect(normalizePairingCode(formatted)).toBe(raw);
    }
  });

  it("derives deterministic host and guest peer IDs", () => {
    const code = "9F5YKKBQQA8P";
    const host1 = deriveHostPeerId(code);
    const host2 = deriveHostPeerId("RUV-9F5Y-KKBQ-QA8P");
    expect(host1).toBe(host2);
    expect(host1.startsWith("ruvren-")).toBe(true);

    const guest1 = deriveGuestPeerId(code);
    const guest2 = deriveGuestPeerId("ruv-9f5y-kkbq-qa8p");
    expect(guest1).toBe(guest2);
    expect(guest1.startsWith("ruvren-g")).toBe(true);
    expect(host1).not.toBe(guest1);
  });
});
