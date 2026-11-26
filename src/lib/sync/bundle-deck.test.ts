// ─── Deck-scope transfer tests ───────────────────────────────
// Sharing ONE deck must move that deck and its cards — and nothing else.
// The subject, its topics, its notes and its other decks stay behind.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { encodeBundle, decodeBundle } from "@/lib/sync";
import {
  applyMirror,
  collectDeckScope,
  encodeScope,
  listSyncDecks,
  scopeOfPayload,
} from "@/lib/sync/bundle";

const now = new Date("2024-06-01T00:00:00Z");

describe("one-deck transfer", () => {
  let main: OpenStudyDB;
  let recv: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("dk-main");
    await Dexie.delete("dk-recv");
    main = new OpenStudyDB("dk-main");
    recv = new OpenStudyDB("dk-recv");

    await main.subjects.bulkAdd([
      { id: "s1", name: "Physics", color: "#fff", icon: "x", createdAt: now, updatedAt: now },
    ]);
    await main.topics.bulkAdd([
      { id: "t1", subjectId: "s1", name: "T1", order: 0, createdAt: now, updatedAt: now },
    ]);
    await main.bundles.bulkAdd([
      { id: "b1", name: "Deck One", color: "#fff", topicId: "t1", subjectId: "s1", createdAt: now, updatedAt: now },
      { id: "b2", name: "Deck Two", color: "#fff", topicId: "t1", subjectId: "s1", createdAt: now, updatedAt: now },
    ]);
    await main.flashcards.bulkAdd([
      { id: "c1", bundleId: "b1", topicId: "t1", subjectId: "s1", front: "q1", back: "a1", difficulty: 1, easeFactor: 2.5, intervalDays: 0, nextReview: now, lastReview: null, reviewCount: 0, consecutiveAgain: 0, isLeech: false, createdAt: now, updatedAt: now },
      { id: "c2", bundleId: "b2", topicId: "t1", subjectId: "s1", front: "q2", back: "a2", difficulty: 1, easeFactor: 2.5, intervalDays: 0, nextReview: now, lastReview: null, reviewCount: 0, consecutiveAgain: 0, isLeech: false, createdAt: now, updatedAt: now },
    ]);
    await main.notes.bulkAdd([
      { id: "n1", topicId: "t1", title: "N1", content: "", isPinned: false, createdAt: now, updatedAt: now },
    ]);
  });

  afterEach(async () => {
    main.close();
    recv.close();
    await Dexie.delete("dk-main");
    await Dexie.delete("dk-recv");
  });

  it("collects the deck and its cards, and nothing else", async () => {
    const payload = await collectDeckScope(main, "b1");
    expect(payload.rows.bundles?.map((e) => (e.row as { id: string }).id)).toEqual(["b1"]);
    expect(payload.rows.flashcards?.map((e) => (e.row as { id: string }).id)).toEqual(["c1"]);
    // The subject, its topic and its notes must NOT be dragged along.
    expect(payload.rows.subjects).toBeUndefined();
    expect(payload.rows.topics).toBeUndefined();
    expect(payload.rows.notes).toBeUndefined();
  });

  it("lands only that deck on an empty receiver", async () => {
    const payload = await collectDeckScope(main, "b1");
    await applyMirror(recv, payload, { kind: "deck", bundleId: "b1" });

    expect(await recv.bundles.count()).toBe(1);
    expect((await recv.bundles.get("b1"))?.name).toBe("Deck One");
    expect(await recv.flashcards.count()).toBe(1);
    // No subject, no topic, no notes came with it.
    expect(await recv.subjects.count()).toBe(0);
    expect(await recv.topics.count()).toBe(0);
    expect(await recv.notes.count()).toBe(0);
  });

  it("leaves the receiver's other decks alone when mirroring one deck", async () => {
    await recv.bundles.bulkAdd([
      { id: "b2", name: "Their own deck", color: "#fff", createdAt: now, updatedAt: now } as never,
    ]);
    await recv.flashcards.bulkAdd([
      { id: "c2", bundleId: "b2", front: "mine", back: "mine", difficulty: 1, easeFactor: 2.5, intervalDays: 0, nextReview: now, lastReview: null, reviewCount: 0, consecutiveAgain: 0, isLeech: false, createdAt: now, updatedAt: now } as never,
    ]);

    const payload = await collectDeckScope(main, "b1");
    await applyMirror(recv, payload, { kind: "deck", bundleId: "b1" });

    // The shared deck arrived…
    expect(await recv.bundles.get("b1")).toBeTruthy();
    expect(await recv.flashcards.get("c1")).toBeTruthy();
    // …and their own deck survived.
    expect(await recv.bundles.get("b2")).toBeTruthy();
    expect(await recv.flashcards.get("c2")).toBeTruthy();
  });

  it("removes extra cards inside the shared deck only", async () => {
    await recv.bundles.put({ id: "b1", name: "Deck One", color: "#fff", createdAt: now, updatedAt: now } as never);
    await recv.flashcards.bulkAdd([
      { id: "cStray", bundleId: "b1", front: "stale", back: "stale", difficulty: 1, easeFactor: 2.5, intervalDays: 0, nextReview: now, lastReview: null, reviewCount: 0, consecutiveAgain: 0, isLeech: false, createdAt: now, updatedAt: now } as never,
    ]);

    const payload = await collectDeckScope(main, "b1");
    await applyMirror(recv, payload, { kind: "deck", bundleId: "b1" });

    expect(await recv.flashcards.get("cStray")).toBeUndefined();
    expect(await recv.flashcards.get("c1")).toBeTruthy();
  });

  it("round-trips the deck scope through the bundle", async () => {
    expect(encodeScope({ kind: "full" })).toBe("full");
    expect(encodeScope({ kind: "subject", subjectId: "s1" })).toBe("subject:s1");
    expect(encodeScope({ kind: "deck", bundleId: "b1" })).toBe("deck:b1");

    const payload = await collectDeckScope(main, "b1");
    const decoded = decodeBundle(encodeBundle({ ...payload, scope: "deck:b1" }));
    expect(decoded.ok).toBe(true);
    expect(scopeOfPayload(decoded.payload!)).toEqual({ kind: "deck", bundleId: "b1" });
  });

  it("offers only decks that hold cards", async () => {
    const options = await listSyncDecks(main);
    expect(options.map((o) => o.id)).toEqual(["b1", "b2"]);

    await main.bundles.put({ id: "empty", name: "Empty", color: "#fff", createdAt: now, updatedAt: now } as never);
    const after = await listSyncDecks(main);
    expect(after.map((o) => o.id)).not.toContain("empty");
  });
});