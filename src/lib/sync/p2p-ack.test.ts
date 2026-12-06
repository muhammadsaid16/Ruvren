// ─── Sender acknowledgement handling ─────────────────────────
// Regression: the sender ignored SYNC_SUCCESS, so it stayed unsettled until
// the receiver tore the channel down, saw the socket close, and reported
// "the other device disconnected" for a sync that had actually worked.

import { describe, expect, it } from "vitest";
import { isSyncSuccess, isSyncFailed, isPayload } from "@/lib/sync/p2p-protocol";

describe("acknowledgement messages", () => {
  it("recognises the success ack the receiver sends after a merge", () => {
    expect(isSyncSuccess({ t: "SYNC_SUCCESS", report: { inserted: 283, replaced: 0 } })).toBe(true);
  });

  it("recognises a refusal with a reason", () => {
    expect(isSyncFailed({ t: "SYNC_FAILED", reason: "same-device" })).toBe(true);
    expect(isSyncFailed({ t: "SYNC_FAILED", reason: "invalid-payload" })).toBe(true);
  });

  it("never confuses an ack with a payload", () => {
    const ack = { t: "SYNC_SUCCESS", report: {} };
    expect(isPayload(ack)).toBe(false);
    expect(isSyncSuccess({ t: "PAYLOAD", iv: "a", ct: "b" })).toBe(false);
  });

  it("does not mistake the encrypted payload for an ack", () => {
    // The sender's data handler must still pass the encrypted payload through
    // its own path; only acks terminate the session.
    const payload = { t: "PAYLOAD", iv: "aXY=", ct: "bGk=" };
    expect(isSyncSuccess(payload)).toBe(false);
    expect(isSyncFailed(payload)).toBe(false);
  });
});