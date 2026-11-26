// ─── Peer-to-peer pairing protocol tests ──────────────────────
// The wire rules only: code generation/normalization, secret derivation,
// id parsing, and the authorization match. No WebRTC, no network —
// the transport is a DataChannel, the contract is strings.

import { describe, expect, it } from "vitest";
import {
  P2P_CODE_DIGITS,
  P2P_SECRET_HEX,
  buildPeerId,
  deriveSecret,
  generateCode,
  isHello,
  isPayload,
  isSyncFailed,
  isSyncSuccess,
  normalizeCode,
  parsePeerId,
  secretsMatch,
} from "@/lib/sync/p2p-protocol";

// Eight digits, matching P2P_CODE_DIGITS — normalizeCode rejects anything else.
const CODE = "48291347";

describe("generateCode", () => {
  it("always yields exactly P2P_CODE_DIGITS digits", () => {
    for (let i = 0; i < 200; i++) {
      expect(generateCode()).toMatch(new RegExp(`^\\d{${P2P_CODE_DIGITS}}$`));
    }
  });

  it("does not repeat itself across many draws", () => {
    const seen = new Set(Array.from({ length: 500 }, () => generateCode()));
    // Collisions are possible at 10^8 but 500 draws colliding much is a bug.
    expect(seen.size).toBeGreaterThan(495);
  });
});

describe("normalizeCode", () => {
  it("accepts a full code and tolerates human formatting", () => {
    expect(normalizeCode(CODE)).toBe(CODE);
    expect(normalizeCode(` ${CODE.slice(0, 4)} ${CODE.slice(4)} `)).toBe(CODE);
    expect(normalizeCode(`${CODE.slice(0, 4)}-${CODE.slice(4)}`)).toBe(CODE);
  });

  it("rejects anything that is not exactly P2P_CODE_DIGITS digits", () => {
    expect(normalizeCode("")).toBeNull();
    expect(normalizeCode(CODE.slice(0, 7))).toBeNull();
    expect(normalizeCode(`${CODE}1`)).toBeNull();
    expect(normalizeCode("abcdefgh")).toBeNull();
  });
});

describe("deriveSecret", () => {
  it("is deterministic, so two devices agree from the same code", () => {
    expect(deriveSecret(CODE)).toBe(deriveSecret(CODE));
  });

  it("differs per code", () => {
    expect(deriveSecret(CODE)).not.toBe(deriveSecret("48291468"));
  });

  it("emits eight lowercase hex characters", () => {
    expect(deriveSecret(CODE)).toMatch(new RegExp(`^[0-9a-f]{${P2P_SECRET_HEX}}$`));
  });
});

describe("parsePeerId", () => {
  it("reads a full peer id", () => {
    expect(parsePeerId(`ruvren-${CODE}`)).toEqual({ code: CODE });
  });

  it("reads a bare code typed by the user", () => {
    expect(parsePeerId(CODE)).toEqual({ code: CODE });
  });

  it("is case and whitespace insensitive", () => {
    expect(parsePeerId(`  RUVREN-${CODE} `)).toEqual({ code: CODE });
  });

  it("returns null for junk", () => {
    expect(parsePeerId("")).toBeNull();
    expect(parsePeerId("nope")).toBeNull();
    expect(parsePeerId("1234567")).toBeNull();
  });
});

describe("buildPeerId", () => {
  it("round-trips through parsePeerId", () => {
    const id = buildPeerId(CODE);
    expect(id).toBe(`ruvren-${CODE}`);
    expect(parsePeerId(id)).toEqual({ code: CODE });
  });

  it("gives both devices the SAME id and secret from the digits alone", () => {
    // The pairing contract: what the sender registers is exactly what the
    // receiver dials, and both derive the same key, from nothing but the code.
    expect(buildPeerId(CODE)).toBe(buildPeerId(parsePeerId(CODE)!.code));
    expect(deriveSecret(CODE)).toBe(deriveSecret(parsePeerId(CODE)!.code));
  });
});

describe("secretsMatch", () => {
  it("matches identical secrets", () => {
    expect(secretsMatch("ab12cd34", "ab12cd34")).toBe(true);
  });

  it("rejects different, empty and length-mismatched secrets", () => {
    expect(secretsMatch("ab12cd34", "ab12cd35")).toBe(false);
    expect(secretsMatch("", "")).toBe(false);
    expect(secretsMatch("ab12cd34", "")).toBe(false);
    expect(secretsMatch("ab12cd34", "ab12cd34ff")).toBe(false);
  });
});

describe("message guards", () => {
  it("recognizes a well-formed HELLO", () => {
    expect(isHello({ t: "HELLO", secret: "ab12cd34", deviceId: "dev-1" })).toBe(true);
    expect(isHello({ t: "HELLO" })).toBe(false);
    expect(isHello({ t: "PAYLOAD", iv: "a", ct: "b" })).toBe(false);
  });

  it("recognizes a PAYLOAD only when it carries ciphertext", () => {
    expect(isPayload({ t: "PAYLOAD", iv: "aXY=", ct: "bGk=" })).toBe(true);
    expect(isPayload({ t: "PAYLOAD", iv: "aXY=" })).toBe(false);
    expect(isPayload({ t: "PAYLOAD", iv: "", ct: "bGk=" })).toBe(false);
    // A plaintext bundle must never satisfy the guard.
    expect(isPayload({ t: "PAYLOAD", bundle: "{\"format\":\"openstudy-sync\"}" })).toBe(false);
  });

  it("recognizes the acknowledgements", () => {
    expect(isSyncSuccess({ t: "SYNC_SUCCESS", report: { inserted: 1 } })).toBe(true);
    expect(isSyncFailed({ t: "SYNC_FAILED", reason: "invalid-payload" })).toBe(true);
    expect(isSyncSuccess({ t: "PAYLOAD", iv: "a", ct: "b" })).toBe(false);
  });

  it("rejects non-objects and null", () => {
    for (const guard of [isHello, isPayload, isSyncSuccess, isSyncFailed]) {
      expect(guard(null)).toBe(false);
      expect(guard(undefined)).toBe(false);
      expect(guard("PAYLOAD")).toBe(false);
      expect(guard(42)).toBe(false);
    }
  });
});