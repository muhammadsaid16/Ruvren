// ─── Live delta path ─────────────────────────────────────────────
//
// A write on one device must reach the linked peer straight away, not at the
// next full snapshot. installSyncHooks() reports local writes; the transport
// pushes them over the open channel.
//
// The rule that makes this safe: a row that ARRIVED from the peer must never
// be sent back to it. applySyncPayload() holds withStampsPaused() for exactly
// that reason, and the test below proves it — otherwise the two devices would
// trade the same row forever.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import {
  applySyncPayload,
  installSyncHooks,
  onLocalChange,
  type LocalChange,
  type SyncPayload,
} from "@/lib/sync";

const base = new Date("2026-10-01T00:00:00Z").getTime();

class LiveDB extends Dexie {
  subjects!: Dexie.Table<Record<string, unknown>, string>;
  bundles!: Dexie.Table<Record<string, unknown>, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      subjects: "id, name, updatedAt",
      bundles: "id, name, subjectId, updatedAt",
      tombstones: "id, table, entityId, deletedAt",
    });
  }
}

describe("local writes are reported for the live channel", () => {
  let db: LiveDB;
  let changes: LocalChange[];
  let stop: () => void;

  beforeEach(async () => {
    await Dexie.delete("live-a");
    db = new LiveDB("live-a");
    installSyncHooks(db as never, { tables: ["subjects", "bundles"] });
    changes = [];
    stop = onLocalChange((c) => changes.push(c));
  });

  afterEach(async () => {
    stop();
    db.close();
    await Dexie.delete("live-a");
  });

  it("reports an insert with the whole row and its stamps", async () => {
    await db.subjects.add({ id: "s1", name: "Physics", createdAt: new Date(base) });

    expect(changes).toHaveLength(1);
    expect(changes[0].kind).toBe("upsert");
    expect(changes[0].table).toBe("subjects");
    expect(changes[0].key).toBe("s1");
    expect(changes[0].record?.name).toBe("Physics");
    expect(changes[0].record?.updatedAt).toBeTruthy();
    expect(changes[0].record?.rev).toBe(1);
  });

  it("reports an update with the NEW value, not the old one", async () => {
    await db.subjects.add({ id: "s1", name: "Physics", createdAt: new Date(base) });
    changes = [];

    await db.subjects.update("s1", { name: "Chemistry" });

    expect(changes).toHaveLength(1);
    expect(changes[0].kind).toBe("upsert");
    expect(changes[0].record?.name).toBe("Chemistry");
    expect(Number(changes[0].record?.rev)).toBe(2);
  });

  it("reports a delete", async () => {
    await db.subjects.add({ id: "s1", name: "Physics", createdAt: new Date(base) });
    changes = [];

    await db.subjects.delete("s1");

    expect(changes).toHaveLength(1);
    expect(changes[0].kind).toBe("remove");
    expect(changes[0].key).toBe("s1");
  });

  it("says nothing when a row that came from the peer is applied", async () => {
    // This is the echo guard. An incoming payload is applied with the stamps
    // paused, so the peer's own row is never reported back to it.
    const payload: SyncPayload = {
      deviceId: "peer-b",
      since: 0,
      builtAt: base,
      rows: {
        subjects: [
          {
            key: "s9",
            row: {
              id: "s9",
              name: "From the peer",
              createdAt: new Date(base),
              updatedAt: new Date(base),
              rev: 3,
              lastDeviceId: "peer-b",
            },
          },
        ],
      },
      tombstones: [],
      mediaOmitted: [],
    };

    await applySyncPayload(db as never, payload);

    expect(changes).toHaveLength(0);
    expect(await db.subjects.get("s9")).toBeTruthy();
  });

  it("carries a local insert all the way to the other device", async () => {
    // The whole round trip: write here, push the reported row, apply it there.
    await db.subjects.add({ id: "s1", name: "Physics", createdAt: new Date(base) });
    const change = changes[0];

    await Dexie.delete("live-b");
    const peer = new LiveDB("live-b");
    installSyncHooks(peer as never, { tables: ["subjects", "bundles"] });
    const peerChanges: LocalChange[] = [];
    const stopPeer = onLocalChange((c) => peerChanges.push(c));

    await applySyncPayload(peer as never, {
      deviceId: "live-a",
      since: 0,
      builtAt: base,
      rows: { subjects: [{ key: String(change.key), row: change.record as never }] },
      tombstones: [],
      mediaOmitted: [],
    });

    expect((await peer.subjects.get("s1"))?.name).toBe("Physics");
    // And the peer does not send it back.
    expect(peerChanges).toHaveLength(0);

    stopPeer();
    peer.close();
    await Dexie.delete("live-b");
  });
});
