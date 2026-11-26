// ─── End-to-end background sync ──────────────────────────────
//
// The pieces are tested in isolation elsewhere. This walks the whole path one
// background exchange takes: collect a delta, encrypt it under the key,
// decrypt it with the same key, and merge the reviews into a second device.
// A wrong key must yield nothing at all rather than a half-readable payload.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { sealBundle, unsealBundle } from "@/lib/sync/p2p-crypto";
import { isDelta } from "@/lib/sync/p2p-protocol";
import {
  applyDelta,
  classifyDelta,
  countReviews,
  decodeDelta,
  encodeDelta,
} from "@/lib/sync/p2p-delta";

/** A shared secret of the shape a pairing key has, for the wire format. */
function sharedKey(): string {
  return `v${Math.random().toString(16).slice(2)}${Date.now().toString(16)}`;
}

const t0 = new Date("2024-06-01T00:00:00Z").getTime();
const t1 = new Date("2024-06-02T00:00:00Z").getTime();

async function seed(db: OpenStudyDB) {
  await db.subjects.add({
    id: "s1", name: "Physics", color: "#fff", icon: "x", createdAt: new Date(t0), updatedAt: new Date(t0),
  } as never);
  await db.bundles.add({
    id: "b1", name: "Deck", color: "#fff", subjectId: "s1", createdAt: new Date(t0), updatedAt: new Date(t0),
  } as never);
  await db.flashcards.add({
    id: "c1", subjectId: "s1", bundleId: "b1", front: "q", back: "a", difficulty: 1, easeFactor: 2.5,
    intervalDays: 0, nextReview: new Date(t0), lastReview: null, reviewCount: 0, consecutiveAgain: 0,
    isLeech: false, createdAt: new Date(t0), updatedAt: new Date(t0),
  } as never);
}

describe("background exchange, end to end", () => {
  let phone: OpenStudyDB;
  let laptop: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("live-phone");
    await Dexie.delete("live-laptop");
    phone = new OpenStudyDB("live-phone");
    laptop = new OpenStudyDB("live-laptop");
    await seed(phone);
    await seed(laptop);
  });

  afterEach(async () => {
    phone.close();
    laptop.close();
    await Dexie.delete("live-phone");
    await Dexie.delete("live-laptop");
  });

  it("carries a phone review to the laptop through the encrypted wire format", async () => {
    const key = sharedKey();

    // The student reviews three cards on the phone.
    for (let i = 1; i <= 3; i++) {
      await phone.reviewLogs.add({
        id: `r${i}`, flashcardId: "c1", quality: 4,
        reviewedAt: new Date(t1 + i), updatedAt: new Date(t1 + i),
      } as never);
    }

    // The laptop sends its (empty) delta first; the phone answers with its own.
    const json = await encodeDelta(phone, t1);
    const sealed = await sealBundle(key, json);
    const message = { t: "DELTA" as const, iv: sealed.iv, ct: sealed.ct, since: t1 };
    expect(isDelta(message)).toBe(true);

    const opened = await unsealBundle(key, { iv: message.iv, ct: message.ct });
    expect(opened).not.toBeNull();

    const payload = decodeDelta(opened!);
    expect(payload).toBeTruthy();
    expect(countReviews(payload!)).toBe(3);
    expect(classifyDelta(payload!).reviewsOnly).toBe(true);

    await applyDelta(laptop, payload!, { includeContent: true });
    expect(await laptop.reviewLogs.count()).toBe(3);
  });

  it("yields nothing to a device that does not hold the key", async () => {
    const key = sharedKey();
    const otherKey = sharedKey();

    await phone.reviewLogs.add({
      id: "r1", flashcardId: "c1", quality: 4, reviewedAt: new Date(t1), updatedAt: new Date(t1),
    } as never);

    const sealed = await sealBundle(key, await encodeDelta(phone, t1));

    // The wrong key must produce null, never a partial payload.
    expect(await unsealBundle(otherKey, { iv: sealed.iv, ct: sealed.ct })).toBeNull();
    expect(await unsealBundle(key, { iv: sealed.iv, ct: sealed.ct })).not.toBeNull();
  });

  it("leaves the laptop untouched when a delta carries only content and it declines", async () => {
    const key = sharedKey();
    const before = await laptop.reviewLogs.count();

    await phone.flashcards.update("c1", { front: "rewritten", updatedAt: new Date(t1) } as never);
    const sealed = await sealBundle(key, await encodeDelta(phone, t0));
    const opened = await unsealBundle(key, { iv: sealed.iv, ct: sealed.ct });
    const payload = decodeDelta(opened!);
    expect(classifyDelta(payload!).reviewsOnly).toBe(false);

    await applyDelta(laptop, payload!, { includeContent: false });
    expect((await laptop.flashcards.get("c1"))?.front).toBe("q");
    expect(await laptop.reviewLogs.count()).toBe(before);
  });
});