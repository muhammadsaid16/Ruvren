// ─── A deletion must not resurrect ─────────────────────────────
//
// Reported from a real pair: a deck was deleted on the Secondary, both
// devices synced, and the deck ended up GONE from the Main and PRESENT on
// the Secondary — the exact inverse of what should have happened.
//
// Both halves come from one cause. applySyncPayload never consulted this
// device's own tombstones when deciding an incoming row, so a row we had
// deleted arrived, found no local copy, and was inserted. Meanwhile the
// tombstone itself still travelled the other way and deleted the deck on
// the device that never deleted it.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { applySyncPayload, collectSince, resolveRow, type SyncPayload } from "@/lib/sync";

const t0 = new Date("2024-06-01T00:00:00Z").getTime();
const t2 = new Date("2024-06-03T00:00:00Z").getTime();

function deckRow(at: number) {
  return {
    key: "b1",
    row: {
      id: "b1", name: "Deck", color: "#fff", subjectId: "s1",
      createdAt: new Date(t0), updatedAt: new Date(at),
    },
  };
}

describe("deleting on one device stays deleted", () => {
  let main: OpenStudyDB;
  let phone: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("res-main");
    await Dexie.delete("res-phone");
    main = new OpenStudyDB("res-main");
    phone = new OpenStudyDB("res-phone");
    for (const db of [main, phone]) {
      await db.subjects.add({
        id: "s1", name: "Physics", color: "#fff", icon: "x", createdAt: new Date(t0), updatedAt: new Date(t0),
      } as never);
      await db.bundles.add({
        id: "b1", name: "Deck", color: "#fff", subjectId: "s1", createdAt: new Date(t0), updatedAt: new Date(t0),
      } as never);
    }
  });

  afterEach(async () => {
    main.close();
    phone.close();
    await Dexie.delete("res-main");
    await Dexie.delete("res-phone");
  });

  it("does not resurrect a deck the Secondary already deleted", async () => {
    // The phone deletes the deck. This writes its tombstone locally.
    await phone.bundles.delete("b1");
    await phone.tombstones.add({
      id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1",
      deletedAt: t2, rev: 1, deviceId: "phone",
    } as never);

    // The Main still has the deck and pushes it, because it was never deleted
    // there. This is the identical exchange the app performs.
    const fromMain = await collectSince(main, 0);
    expect(fromMain.rows.bundles?.length).toBe(1);

    await applySyncPayload(phone, fromMain);

    // The deck must still be gone from the device that deleted it.
    expect(await phone.bundles.get("b1")).toBeFalsy();
  });

  it("propagates the delete to the Main, so it ends up deleted on BOTH", async () => {
    await phone.bundles.delete("b1");
    await phone.tombstones.add({
      id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1",
      deletedAt: t2, rev: 1, deviceId: "phone",
    } as never);

    const fromPhone = await collectSince(phone, 0);

    // Main receives the phone's payload: the tombstone deletes, and the deck
    // row is not resurrected there either.
    await applySyncPayload(main, fromPhone);
    expect(await main.bundles.get("b1")).toBeFalsy();

    // And when the Main answers with its own full library, it no longer carries
    // the deck, so nothing can bring it back.
    const back = await collectSince(main, 0);
    expect(back.rows.bundles ?? []).toEqual([]);
  });

  it("survives a full two-way exchange in the order the app runs it", async () => {
    // Phone deletes, then both sides exchange their whole library in both
    // directions, which is what one Sync Now press does on each device.
    await phone.bundles.delete("b1");
    await phone.tombstones.add({
      id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1",
      deletedAt: t2, rev: 1, deviceId: "phone",
    } as never);

    await applySyncPayload(phone, await collectSince(main, 0));
    await applySyncPayload(main, await collectSince(phone, 0));
    await applySyncPayload(phone, await collectSince(main, 0));

    expect(await main.bundles.get("b1")).toBeFalsy();
    expect(await phone.bundles.get("b1")).toBeFalsy();
  });

  it("still lets a genuinely newer edit resurrect the row", async () => {
    // The other device edited the row AFTER we deleted it. That edit is newer
    // than the delete, so the tombstone must not swallow it either.
    await phone.bundles.delete("b1");
    await phone.tombstones.add({
      id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1",
      deletedAt: t2, rev: 1, deviceId: "phone",
    } as never);

    const payload: SyncPayload = {
      deviceId: "main", since: 0, builtAt: t2,
      rows: { bundles: [deckRow(t2 + 5_000)] },
      tombstones: [], mediaOmitted: [],
    };
    const report = await applySyncPayload(phone, payload);
    expect(report.inserted).toBe(1);
    expect(await phone.bundles.get("b1")).toBeTruthy();
  });

  it("keeps a row that was only ever deleted remotely", async () => {
    // A tombstone arriving with the payload still deletes on the receiver, for
    // a row that exists there.
    const payload: SyncPayload = {
      deviceId: "phone", since: 0, builtAt: t2,
      rows: {}, tombstones: [
        { id: "bundles:b1", table: "bundles", entityId: "b1", key: "b1", deletedAt: t2, rev: 1, deviceId: "phone" },
      ], mediaOmitted: [],
    };
    expect(await main.bundles.get("b1")).toBeTruthy();
    await applySyncPayload(main, payload);
    expect(await main.bundles.get("b1")).toBeFalsy();
  });
});

describe("resolveRow against a local tombstone", () => {
  const stone = { deletedAt: t2, deviceId: "phone" };
  const row = { updatedAt: new Date(t0) };

  it("skips an incoming row older than the delete", () => {
    expect(resolveRow({ local: undefined, remote: row, tombstone: stone })).toEqual({
      action: "none", reason: "already-deleted",
    });
  });

  it("inserts an incoming row newer than the delete", () => {
    const decision = resolveRow({
      local: undefined,
      remote: { updatedAt: new Date(t2 + 5_000) },
      tombstone: stone,
    });
    expect(decision.action).toBe("insert");
  });

  it("inserts a row when there is no local tombstone at all", () => {
    expect(resolveRow({ local: undefined, remote: row, tombstone: null })).toEqual({
      action: "insert", reason: "new-row",
    });
  });
});

describe("a stale tombstone must not delete a newer row", () => {
  const base = new Date("2026-10-01T00:00:00Z").getTime();
  const day = 86_400_000;

  it("keeps a deck created after the tombstone was raised", () => {
    // The deck was deleted on the other device on the 1st. This device created
    // its deck on the 5th. Same id, genuinely different deck.
    const decision = resolveRow({
      local: { updatedAt: new Date(base + 5 * day), rev: 1 },
      remote: undefined,
      tombstone: { deletedAt: base + 1 * day, deviceId: "other" },
      localCreatedAt: base + 5 * day,
    });
    expect(decision.action).toBe("keep");
  });

  it("still deletes when the tombstone is newer than the row", () => {
    const decision = resolveRow({
      local: { updatedAt: base, rev: 1 },
      remote: undefined,
      tombstone: { deletedAt: base + 5 * day, deviceId: "other" },
      localCreatedAt: base,
    });
    expect(decision.action).toBe("delete");
  });

  it("still deletes when created_at is unknown, so pre-sync rows behave", () => {
    const decision = resolveRow({
      local: { updatedAt: base, rev: 1 },
      remote: undefined,
      tombstone: { deletedAt: base + day, deviceId: "other" },
      localCreatedAt: null,
    });
    expect(decision.action).toBe("delete");
  });
});
