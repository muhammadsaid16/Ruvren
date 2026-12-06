// ─── Pairing payload encryption tests ────────────────────────
// The security-critical property: a squatted DataChannel yields bytes the
// attacker cannot read, and only the correct code opens them.

import { describe, expect, it } from "vitest";
import { derivePairingKey, sealBundle, unsealBundle } from "@/lib/sync/p2p-crypto";

const CODE = "482913";
const OTHER_CODE = "482914";
const BUNDLE = JSON.stringify({
  format: "openstudy-sync",
  version: 1,
  deviceId: "device-a",
  rows: { flashcards: [{ front: "secret question", back: "secret answer" }] },
});

describe("sealBundle / unsealBundle", () => {
  it("round-trips the bundle with the correct code", async () => {
    const sealed = await sealBundle(CODE, BUNDLE);
    expect(await unsealBundle(CODE, sealed)).toBe(BUNDLE);
  });

  it("never puts the plaintext on the wire", async () => {
    const sealed = await sealBundle(CODE, BUNDLE);
    expect(sealed.ct).not.toContain("secret question");
    expect(sealed.ct).not.toContain("openstudy-sync");
    expect(sealed.ct).not.toContain("device-a");
    // base64 of real ciphertext, not the input
    expect(sealed.ct.length).toBeGreaterThan(20);
  });

  it("yields nothing to a receiver holding the wrong code", async () => {
    const sealed = await sealBundle(CODE, BUNDLE);
    // This is the whole point: guessing the peer id is not enough.
    expect(await unsealBundle(OTHER_CODE, sealed)).toBeNull();
  });

  it("produces a fresh ciphertext each time (random IV)", async () => {
    const a = await sealBundle(CODE, BUNDLE);
    const b = await sealBundle(CODE, BUNDLE);
    expect(a.ct).not.toBe(b.ct);
    expect(a.iv).not.toBe(b.iv);
    // Both still open.
    expect(await unsealBundle(CODE, a)).toBe(BUNDLE);
    expect(await unsealBundle(CODE, b)).toBe(BUNDLE);
  });

  it("rejects a tampered ciphertext", async () => {
    const sealed = await sealBundle(CODE, BUNDLE);
    const flipped = sealed.ct.slice(0, -2) + (sealed.ct.endsWith("A") ? "BB" : "AA");
    expect(await unsealBundle(CODE, { ...sealed, ct: flipped })).toBeNull();
  });

  it("rejects a tampered IV", async () => {
    const sealed = await sealBundle(CODE, BUNDLE);
    const bytes = sealed.iv.split("");
    bytes[0] = bytes[0] === "A" ? "B" : "A";
    expect(await unsealBundle(CODE, { ...sealed, iv: bytes.join("") })).toBeNull();
  });

  it("returns null for garbage rather than throwing", async () => {
    expect(await unsealBundle(CODE, { iv: "!!!", ct: "!!!" })).toBeNull();
    expect(await unsealBundle(CODE, { iv: "", ct: "" })).toBeNull();
  });
});

describe("derivePairingKey", () => {
  it("is deterministic per code and distinct across codes", async () => {
    const a = await derivePairingKey(CODE);
    const b = await derivePairingKey(CODE);
    const c = await derivePairingKey(OTHER_CODE);
    // Non-extractable keys expose no bytes, so compare via behaviour.
    const sealed = await sealBundle(CODE, "x");
    expect(await unsealBundle(CODE, sealed)).toBe("x");
    expect(await unsealBundle(OTHER_CODE, sealed)).toBeNull();
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    expect(c).toBeTruthy();
  });
});