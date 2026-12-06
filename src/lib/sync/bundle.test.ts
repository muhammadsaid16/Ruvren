// ─── Sync bundle tests ──────────────────────────────────────
// The transport-agnostic payload rules: compression round-trip, scoped
// collection against a throwaway database, and the guards that refuse
// garbage before it can touch the db.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { encodeBundle } from "@/lib/sync";
import {
  applyIncomingBundle,
  collectSubjectScope,
  compressBundle,
  decompressBundle,
  summarizeBundle,
} from "@/lib/sync/bundle";

// ─── Compression ────────────────────────────────────────────

describe("compressBundle / decompressBundle", () => {
  it("round-trips a bundle string", () => {
    const json = JSON.stringify({ format: "openstudy-sync", rows: { flashcards: [{ a: 1 }] } });
    expect(decompressBundle(compressBundle(json))).toBe(json);
  });

  it("rejects empty input and garbage", () => {
    expect(decompressBundle("")).toBeNull();
    expect(decompressBundle("!!!not-a-payload!!!")).toBeNull();
  });
});

// ─── Scoped collection ──────────────────────────────────────

describe("collectSubjectScope", () => {
  let database: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("openstudy-bundle-scope-test");
    database = new OpenStudyDB("openstudy-bundle-scope-test");
    await database.subjects.bulkAdd([
      { id: "s1", name: "Physics", color: "#fff", icon: "x", createdAt: new Date(0), updatedAt: new Date(0) },
      { id: "s2", name: "Arabic", color: "#fff", icon: "x", createdAt: new Date(0), updatedAt: new Date(0) },
    ]);
    await database.topics.bulkAdd([
      { id: "t1", subjectId: "s1", name: "T1", order: 0, createdAt: new Date(0), updatedAt: new Date(0) },
      { id: "t2", subjectId: "s2", name: "T2", order: 0, createdAt: new Date(0), updatedAt: new Date(0) },
    ]);
    await database.bundles.bulkAdd([
      { id: "b1", name: "B1", color: "#fff", topicId: "t1", subjectId: "s1", createdAt: new Date(0), updatedAt: new Date(0) },
    ]);
    await database.flashcards.bulkAdd([
      { id: "c1", bundleId: "b1", subjectId: "s1", front: "q", back: "a", difficulty: 1, easeFactor: 2.5, intervalDays: 0, nextReview: new Date(0), lastReview: null, reviewCount: 0, consecutiveAgain: 0, isLeech: false, createdAt: new Date(0), updatedAt: new Date(0) },
      { id: "c9", subjectId: "s2", front: "q", back: "a", difficulty: 1, easeFactor: 2.5, intervalDays: 0, nextReview: new Date(0), lastReview: null, reviewCount: 0, consecutiveAgain: 0, isLeech: false, createdAt: new Date(0), updatedAt: new Date(0) },
    ]);
    await database.notes.bulkAdd([
      { id: "n1", topicId: "t1", title: "N1", content: "", isPinned: false, createdAt: new Date(0), updatedAt: new Date(0) },
      { id: "n9", topicId: "t2", title: "N9", content: "", isPinned: false, createdAt: new Date(0), updatedAt: new Date(0) },
    ]);
  });

  afterEach(async () => {
    database.close();
    await Dexie.delete("openstudy-bundle-scope-test");
  });

  it("collects only the subject subtree", async () => {
    const payload = await collectSubjectScope(database, "s1");
    const ids = (table: "subjects" | "topics" | "bundles" | "flashcards" | "notes") =>
      (payload.rows[table] ?? []).map((e) => (e.row as { id: string }).id).sort();
    expect(ids("subjects")).toEqual(["s1"]);
    expect(ids("topics")).toEqual(["t1"]);
    expect(ids("bundles")).toEqual(["b1"]);
    expect(ids("flashcards")).toEqual(["c1"]);
    expect(ids("notes")).toEqual(["n1"]);
  });

  it("builds a scoped bundle the sender can summarize", async () => {
    const summary = summarizeBundle(encodeBundle(await collectSubjectScope(database, "s1")));
    expect(summary).toMatchObject({ subjects: 1, flashcards: 1, notes: 1 });
  });

  it("summarizeBundle rejects non-bundles", () => {
    expect(summarizeBundle("not json")).toBeNull();
    expect(summarizeBundle(JSON.stringify({ hello: 1 }))).toBeNull();
  });
});

// ─── Apply guards ───────────────────────────────────────────

describe("applyIncomingBundle guards", () => {
  it("refuses garbage and non-bundles without touching the db", async () => {
    expect(await applyIncomingBundle("!!!")).toEqual({ ok: false, error: "bundle.invalid" });
    const notBundle = compressBundle(JSON.stringify({ hello: 1 }));
    expect(await applyIncomingBundle(notBundle)).toEqual({ ok: false, error: "bundle.invalid" });
  });
});