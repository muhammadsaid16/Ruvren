// ─── Review state travels, but two devices disagreeing badly ───
//
// A review writes two things: an immutable review log, and the card's new
// scheduling state with a fresh updatedAt. The log always merges, because
// its id is unique and nothing overwrites it. The card state merges
// last-write-wins, so the most recently stamped review wins.
//
// That is fine for the normal case — review on one device, sync, the other
// device takes it. It is not fine when the SAME card was reviewed on both
// devices before the sync, and this file pins down exactly what happens.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { applySyncPayload, collectSince } from "@/lib/sync";

const base = new Date("2026-10-10T00:00:00Z").getTime();
const day = 86_400_000;
describe("card review state across devices", () => {
  let a: OpenStudyDB;
  let b: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("rev-a");
    await Dexie.delete("rev-b");
    a = new OpenStudyDB("rev-a");
    b = new OpenStudyDB("rev-b");
    for (const db of [a, b]) {
      await db.subjects.add({
        id: "s1", name: "P", color: "#fff", icon: "x", createdAt: new Date(base), updatedAt: new Date(base),
      } as never);
      await db.bundles.add({
        id: "b1", name: "D", color: "#fff", subjectId: "s1", createdAt: new Date(base), updatedAt: new Date(base),
      } as never);
      await db.flashcards.add({
        id: "c1", subjectId: "s1", bundleId: "b1", front: "q", back: "a", difficulty: 1, easeFactor: 2.5,
        intervalDays: 0, nextReview: new Date(base), lastReview: null, reviewCount: 0, consecutiveAgain: 0,
        isLeech: false, createdAt: new Date(base), updatedAt: new Date(base),
      } as never);
    }
  });

  afterEach(async () => {
    a.close();
    b.close();
    await Dexie.delete("rev-a");
    await Dexie.delete("rev-b");
  });

  it("carries the review and the card state to the other device", async () => {
    // Device A reviews the card once.
    await a.reviewLogs.add({
      id: "rA", flashcardId: "c1", quality: 4, reviewedAt: new Date(base + day), updatedAt: new Date(base + day),
    } as never);
    await a.flashcards.update("c1", {
      fsrsStability: 3.4, fsrsDifficulty: 5.1, intervalDays: 3,
      reviewCount: 1, lastReview: new Date(base + day), updatedAt: new Date(base + day),
    } as never);

    await applySyncPayload(b, await collectSince(a, 0));

    // The review history arrived…
    expect(await b.reviewLogs.get("rA")).toBeTruthy();
    // …and so did the scheduling state it produced.
    const c = await b.flashcards.get("c1");
    expect(c?.fsrsStability).toBe(3.4);
    expect(c?.reviewCount).toBe(1);
    expect(c?.intervalDays).toBe(3);
  });

  it("keeps BOTH review logs when each device reviewed the same card", async () => {
    await a.reviewLogs.add({
      id: "rA", flashcardId: "c1", quality: 4, reviewedAt: new Date(base + day), updatedAt: new Date(base + day),
    } as never);
    await b.reviewLogs.add({
      id: "rB", flashcardId: "c1", quality: 2, reviewedAt: new Date(base + 2 * day), updatedAt: new Date(base + 2 * day),
    } as never);

    await applySyncPayload(b, await collectSince(a, 0));
    await applySyncPayload(a, await collectSince(b, 0));

    // History is additive and never lost, in both directions.
    expect(await a.reviewLogs.count()).toBe(2);
    expect(await b.reviewLogs.count()).toBe(2);
  });

  it("resolves the card state by newest stamp, so one review's effect is dropped", async () => {
    // This is the limitation, stated as a test rather than discovered by a user.
    await a.reviewLogs.add({
      id: "rA", flashcardId: "c1", quality: 4, reviewedAt: new Date(base + day), updatedAt: new Date(base + day),
    } as never);
    await a.flashcards.update("c1", {
      fsrsStability: 3.4, intervalDays: 3, reviewCount: 1, updatedAt: new Date(base + day),
    } as never);

    await b.reviewLogs.add({
      id: "rB", flashcardId: "c1", quality: 2, reviewedAt: new Date(base + 2 * day), updatedAt: new Date(base + 2 * day),
    } as never);
    await b.flashcards.update("c1", {
      fsrsStability: 1.2, intervalDays: 1, reviewCount: 2, updatedAt: new Date(base + 2 * day),
    } as never);

    await applySyncPayload(b, await collectSince(a, 0));
    await applySyncPayload(a, await collectSince(b, 0));

    const both = [await a.flashcards.get("c1"), await b.flashcards.get("c1")];
    for (const c of both) {
      // B's review was stamped later, so B's state wins on BOTH devices.
      expect(c?.fsrsStability).toBe(1.2);
      expect(c?.intervalDays).toBe(1);
      // reviewCount came along with the winning row, so it reflects one
      // device's tally, not the two reviews that actually happened.
      expect(c?.reviewCount).toBe(2);
    }

    // The dropped review still exists in history — it is just not reflected
    // in the schedule.
    const onA = await a.reviewLogs.toArray();
    expect(onA).toHaveLength(2);
  });

  it("gives the win to the later clock, even when that review is genuinely older", async () => {
    // Device B's clock is 5 hours fast. Its stamp is later, so its state wins
    // even though its review happened first in real time.
    const realTime = base + day;
    const skewed = realTime + 5 * 3600_000;

    await a.reviewLogs.add({ id: "rA", flashcardId: "c1", quality: 4, reviewedAt: realTime, updatedAt: realTime } as never);
    await a.flashcards.update("c1", { fsrsStability: 6.0, reviewCount: 1, updatedAt: realTime } as never);

    await b.reviewLogs.add({ id: "rB", flashcardId: "c1", quality: 1, reviewedAt: skewed, updatedAt: skewed } as never);
    await b.flashcards.update("c1", { fsrsStability: 0.9, reviewCount: 1, updatedAt: skewed } as never);

    await applySyncPayload(a, await collectSince(b, 0));

    const c = await a.flashcards.get("c1");
    expect(c?.fsrsStability).toBe(0.9); // B wins on the stamp, not on reality
  });
});