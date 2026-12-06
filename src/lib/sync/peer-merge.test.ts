// ─── Two equal peers: a delete travels both ways ────────────────
//
// The app used to model one device as the "Main" (sync authority) and the
// other as a "Secondary". That hierarchy is gone: two paired devices are
// equal peers holding one library, so either side may create, edit or delete
// and the change must land on the other.
//
// The protection that matters is not rank, it is time: a local edit that is
// NEWER than an incoming delete wins ("edited-since-delete"). Deleting work
// someone did on another device is the one outcome a study app must never
// produce silently.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { applySyncPayload, collectSince, type SyncPayload } from "@/lib/sync";

const base = new Date("2026-10-01T00:00:00Z").getTime();
const day = 86_400_000;

function payloadFrom(tombstones: SyncPayload["tombstones"], deviceId: string): SyncPayload {
  return {
    deviceId,
    since: 0,
    builtAt: base + 2 * day,
    rows: {},
    tombstones,
    mediaOmitted: [],
  };
}

const deleteStone = [
  { id: "bundles:b1", table: "bundles" as const, entityId: "b1", key: "b1", deletedAt: base + day, rev: 1, deviceId: "peer-b" },
];

describe("an incoming delete is applied on either peer", () => {
  let db: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("peer-a");
    db = new OpenStudyDB("peer-a");
    await db.subjects.add({
      id: "s1", name: "P", color: "#fff", icon: "x", createdAt: new Date(base), updatedAt: new Date(base),
    } as never);
    await db.bundles.add({
      id: "b1", name: "Deck", color: "#fff", subjectId: "s1", createdAt: new Date(base), updatedAt: new Date(base),
    } as never);
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete("peer-a");
  });

  it("deletes the row and records the tombstone", async () => {
    const report = await applySyncPayload(db, payloadFrom(deleteStone, "peer-b"));

    expect(await db.bundles.get("b1")).toBeFalsy();
    expect(report.deleted).toBe(1);
    // The tombstone is kept, so a stale copy of the row cannot resurrect it.
    const stones = await db.tombstones.toArray();
    expect(stones.some((t) => t.entityId === "b1")).toBe(true);
  });

  it("still applies everything ELSE in the same payload", async () => {
    const payload = payloadFrom(deleteStone, "peer-b");
    payload.rows = {
      bundles: [{ key: "b2", row: { id: "b2", name: "New", color: "#fff", subjectId: "s1", createdAt: new Date(base), updatedAt: new Date(base) } }],
    };
    const report = await applySyncPayload(db, payload);

    expect(await db.bundles.get("b1")).toBeFalsy();
    expect(await db.bundles.get("b2")).toBeTruthy();
    expect(report.inserted).toBeGreaterThan(0);
    expect(report.deleted).toBe(1);
  });

  it("keeps a local edit that is NEWER than the incoming delete", async () => {
    // peer-a rewrites the deck after peer-b deleted it: the edit is the last
    // word, so the delete must not throw it away.
    await db.bundles.update("b1", { name: "Renamed", updatedAt: new Date(base + 5 * day) } as never);

    const report = await applySyncPayload(db, payloadFrom(deleteStone, "peer-b"));

    expect((await db.bundles.get("b1"))?.name).toBe("Renamed");
    expect(report.keptOverTombstone).toBe(1);
    expect(report.deleted).toBe(0);
  });

  it("does not resurrect a row that is older than the tombstone", async () => {
    await applySyncPayload(db, payloadFrom(deleteStone, "peer-b"));

    // A stale payload still carrying the deck (updatedAt before the delete).
    const stale: SyncPayload = {
      deviceId: "peer-c",
      since: 0,
      builtAt: base + day,
      rows: {
        bundles: [{
          key: "b1",
          row: { id: "b1", name: "Deck", color: "#fff", subjectId: "s1", createdAt: new Date(base), updatedAt: new Date(base) },
        }],
      },
      tombstones: [],
      mediaOmitted: [],
    };
    await applySyncPayload(db, stale);

    expect(await db.bundles.get("b1")).toBeFalsy();
  });
});

describe("a delete travels in both directions", () => {
  let a: OpenStudyDB;
  let b: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("peer-left");
    await Dexie.delete("peer-right");
    a = new OpenStudyDB("peer-left");
    b = new OpenStudyDB("peer-right");
    for (const d of [a, b]) {
      await d.bundles.add({
        id: "b1", name: "Deck", color: "#fff", subjectId: "s1", createdAt: new Date(base), updatedAt: new Date(base),
      } as never);
    }
  });

  afterEach(async () => {
    a.close();
    b.close();
    await Dexie.delete("peer-left");
    await Dexie.delete("peer-right");
  });

  it("propagates from the left peer to the right one", async () => {
    await a.bundles.delete("b1");
    await a.tombstones.add({
      id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1",
      deletedAt: base + 5 * day, rev: 1, deviceId: "left",
    } as never);

    const report = await applySyncPayload(b, await collectSince(a, 0));

    expect(await b.bundles.get("b1")).toBeFalsy();
    expect(report.deleted).toBe(1);
  });

  it("propagates from the right peer to the left one, just the same", async () => {
    await b.bundles.delete("b1");
    await b.tombstones.add({
      id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1",
      deletedAt: base + 5 * day, rev: 1, deviceId: "right",
    } as never);

    const report = await applySyncPayload(a, await collectSince(b, 0));

    expect(await a.bundles.get("b1")).toBeFalsy();
    expect(report.deleted).toBe(1);
  });

  it("converges when both sides exchange in the same round", async () => {
    // The right peer edits, the left one deletes; the exchange crosses.
    await b.bundles.update("b1", { name: "Edited", updatedAt: new Date(base + 5 * day) } as never);
    await a.bundles.delete("b1");
    await a.tombstones.add({
      id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1",
      deletedAt: base + day, rev: 1, deviceId: "left",
    } as never);

    const fromA = await collectSince(a, 0);
    const fromB = await collectSince(b, 0);
    await applySyncPayload(b, fromA);
    await applySyncPayload(a, fromB);

    // The edit is newer than the delete, so it wins on both devices and the
    // library converges instead of one side silently losing the deck.
    expect((await a.bundles.get("b1"))?.name).toBe("Edited");
    expect((await b.bundles.get("b1"))?.name).toBe("Edited");
  });
});
