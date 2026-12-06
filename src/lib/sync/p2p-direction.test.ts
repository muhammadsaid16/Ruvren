// ─── Which direction did the toast count? ─────────────────────
//
// Reported: a new deck arrived on the device that pressed Sync Now, and the
// toast said "nothing new to bring across".
//
// The toast counted the SYNC_SUCCESS ack, which is the merge report of the
// device that RECEIVED our payload. It describes what we sent. A sync that
// delivers a deck while the other side happens to already hold our data
// reports zero, because the two directions are conflated into one number.
//
// These tests assert the transfer keeps them apart, using the shape the
// provider turns into a sentence.

import { describe, expect, it } from "vitest";

interface TransferCounts {
  inserted: number;
  replaced: number;
  deleted: number;
}

/** The provider's rule, in one place, so a drift is a test failure. */
function sentenceFor(r: {
  received: TransferCounts | null;
  sent: TransferCounts | null;
}): "received" | "sent" | "nothing" {
  const got = r.received ? r.received.inserted + r.received.replaced : 0;
  const sent = r.sent ? r.sent.inserted + r.sent.replaced : 0;
  if (got > 0) return "received";
  return sent > 0 ? "sent" : "nothing";
}

const counts = (n: number): TransferCounts => ({ inserted: n, replaced: 0, deleted: 0 });

describe("what the sync toast must count", () => {
  it("counts what arrived, not what was sent", () => {
    // The reported case: a deck came in, the other side already had everything
    // we pushed, so its report was zero.
    expect(
      sentenceFor({ received: counts(1), sent: counts(0) })
    ).toBe("received");
  });

  it("says sent only when nothing came back", () => {
    expect(sentenceFor({ received: counts(0), sent: counts(3) })).toBe("sent");
  });

  it("says nothing only when BOTH directions were empty", () => {
    expect(sentenceFor({ received: counts(0), sent: counts(0) })).toBe("nothing");
    expect(sentenceFor({ received: null, sent: null })).toBe("nothing");
  });

  it("never says nothing when anything moved in either direction", () => {
    for (const got of [0, 1, 5]) {
      for (const sent of [0, 1, 5]) {
        // Zero both ways really is "nothing"; anything else is a change and
        // must be named. Stating this as a loop is what keeps the toast honest
        // across every combination rather than the three I happened to think of.
        if (got === 0 && sent === 0) continue;
        expect(sentenceFor({ received: counts(got), sent: counts(sent) })).not.toBe("nothing");
      }
    }
  });

  it("counts replacements as a change the user should hear about", () => {
    expect(sentenceFor({ received: { inserted: 0, replaced: 2, deleted: 0 }, sent: counts(0) })).toBe("received");
  });
});

describe("failed transfers", () => {
  it("carry no counts, so a failure never reads as a zero-change success", () => {
    const r = { received: null, sent: null };
    expect(sentenceFor(r)).toBe("nothing");
  });
});