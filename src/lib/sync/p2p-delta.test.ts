// ─── Background delta tests ──────────────────────────────────
// Reviews are facts and must always merge; content edits are decisions and
// must be separable. Nothing here touches the network.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import type { SyncPayload } from "@/lib/sync";
import {
  applyDelta,
  classifyDelta,
  collectDelta,
  countContent,
  countReviews,
  decodeDelta,
  encodeDelta,
} from "@/lib/sync/p2p-delta";

const t0 = new Date("2024-06-01T00:00:00Z").getTime();
const t1 = new Date("2024-06-02T00:00:00Z").getTime();

function payload(over: Partial<SyncPayload> = {}): SyncPayload {
  return {
    deviceId: "remote-device",
    since: 0,
    builtAt: t1,
    rows: {},
    tombstones: [],
    mediaOmitted: ["cardImages", "wallpapers"],
    ...over,
  };
}

function cardRow(id: string, at: number) {
  return {
    key: id,
    row: {
      id,
      subjectId: "s1",
      bundleId: "b1",
      front: "edited",
      back: "answer",
      difficulty: 5,
      easeFactor: 2.5,
      intervalDays: 3,
      fsrsStability: 4.2,
      fsrsDifficulty: 5.1,
      nextReview: new Date(at),
      lastReview: new Date(at),
      reviewCount: 3,
      consecutiveAgain: 0,
      isLeech: false,
      createdAt: new Date(t0),
      updatedAt: new Date(at),
    },
  };
}

function logRow(id: string, at: number) {
  return {
    key: id,
    row: {
      id,
      flashcardId: "c1",
      quality: 4,
      reviewedAt: new Date(at),
      updatedAt: new Date(at),
    },
  };
}

describe("classifyDelta", () => {
  it("calls a reviews-only delta reviewsOnly", () => {
    const p = payload({ rows: { reviewLogs: [logRow("r1", t1)] } });
    const s = classifyDelta(p);
    expect(s.reviews).toBe(1);
    expect(s.content).toBe(0);
    expect(s.reviewsOnly).toBe(true);
    expect(s.empty).toBe(false);
  });

  it("treats content edits as content", () => {
    const s = classifyDelta(payload({ rows: { flashcards: [cardRow("c1", t1)] } }));
    expect(s.content).toBe(1);
    expect(s.reviewsOnly).toBe(false);
  });

  it("treats a delete as content, not as a review", () => {
    const s = classifyDelta(
      payload({
        tombstones: [
          { id: "notes:n1", table: "notes", entityId: "n1", key: "n1", deletedAt: t1, rev: 1, deviceId: "d" },
        ],
      })
    );
    expect(s.deletions).toBe(1);
    expect(s.reviewsOnly).toBe(false);
  });

  it("reports an empty delta as empty", () => {
    const s = classifyDelta(payload());
    expect(s.empty).toBe(true);
  });

  it("counts both kinds when both arrive", () => {
    const s = classifyDelta(
      payload({
        rows: { reviewLogs: [logRow("r1", t1), logRow("r2", t1)], flashcards: [cardRow("c1", t1)] },
      })
    );
    expect(s.reviews).toBe(2);
    expect(s.content).toBe(1);
  });
});

describe("counting helpers", () => {
  it("counts reviews and content separately", () => {
    const p = payload({
      rows: { reviewLogs: [logRow("r1", t1)], flashcards: [cardRow("c1", t1)] },
    });
    expect(countReviews(p)).toBe(1);
    expect(countContent(p)).toBe(1);
  });
});

describe("collectDelta / encodeDelta / decodeDelta", () => {
  let db: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("delta-src");
    db = new OpenStudyDB("delta-src");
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
  });

  afterEach(async () => {
    db.close();
    await Dexie.delete("delta-src");
  });

  it("ships only rows changed after the bookmark", async () => {
    // Nothing has changed yet: the delta is empty.
    const none = await collectDelta(db, t1);
    expect(classifyDelta(none).empty).toBe(true);

    // A review now, and the delta carries exactly it.
    await db.reviewLogs.add({
      id: "r1", flashcardId: "c1", quality: 4, reviewedAt: new Date(t1 + 1000), updatedAt: new Date(t1 + 1000),
    } as never);

    const delta = await collectDelta(db, t1);
    expect(delta.rows.reviewLogs?.length).toBe(1);
    expect(countReviews(delta)).toBe(1);
  });

  it("round-trips through the wire encoding", async () => {
    await db.reviewLogs.add({
      id: "r1", flashcardId: "c1", quality: 4, reviewedAt: new Date(t1 + 1), updatedAt: new Date(t1 + 1),
    } as never);
    const json = await encodeDelta(db, t1);
    const back = decodeDelta(json);
    expect(back).toBeTruthy();
    expect(countReviews(back!)).toBe(1);
  });

  it("refuses a string that is not a bundle", () => {
    expect(decodeDelta("not a bundle")).toBeNull();
  });
});

describe("applyDelta", () => {
  let recv: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("delta-recv");
    recv = new OpenStudyDB("delta-recv");
  });

  afterEach(async () => {
    recv.close();
    await Dexie.delete("delta-recv");
  });

  it("merges reviews even when content is declined", async () => {
    const p = payload({
      rows: {
        reviewLogs: [logRow("r1", t1)],
        flashcards: [cardRow("c1", t1)],
      },
    });
    await applyDelta(recv, p, { includeContent: false });

    // The review landed…
    expect(await recv.reviewLogs.count()).toBe(1);
    // …and the card edit did not.
    expect(await recv.flashcards.count()).toBe(0);
  });

  it("merges everything when content is accepted", async () => {
    const p = payload({
      rows: {
        reviewLogs: [logRow("r1", t1)],
        flashcards: [cardRow("c1", t1)],
      },
    });
    await applyDelta(recv, p, { includeContent: true });
    expect(await recv.reviewLogs.count()).toBe(1);
    expect(await recv.flashcards.count()).toBe(1);
  });

  it("applies no deletes when content is declined", async () => {
    await recv.notes.add({
      id: "n1", title: "keep me", content: "", isPinned: false, createdAt: new Date(t0), updatedAt: new Date(t0),
    } as never);
    const p = payload({
      tombstones: [
        { id: "notes:n1", table: "notes", entityId: "n1", key: "n1", deletedAt: t1, rev: 9, deviceId: "d" },
      ],
    });
    await applyDelta(recv, p, { includeContent: false });
    expect(await recv.notes.get("n1")).toBeTruthy();
  });
});