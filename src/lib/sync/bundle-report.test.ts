// ─── Report honesty tests ────────────────────────────────────
// A row the receiver already has and that wins last-write-wins is SKIPPED.
// Skips were not counted per table, so a subject transfer that correctly
// delivered the subject reported zero subjects — "it moved the decks, not
// the subject".

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { collectSubjectScope, applyMirror } from "@/lib/sync/bundle";

const now = new Date("2024-06-01T00:00:00Z");

describe("subject transfer onto a device that already has the subject", () => {
  let main: OpenStudyDB;
  let recv: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("rep-main");
    await Dexie.delete("rep-recv");
    main = new OpenStudyDB("rep-main");
    recv = new OpenStudyDB("rep-recv");

    await main.subjects.bulkAdd([
      { id: "s1", name: "Physics", color: "#fff", icon: "x", createdAt: now, updatedAt: now, rev: 1, lastDeviceId: "devA" },
    ]);
    await main.topics.bulkAdd([
      { id: "t1", subjectId: "s1", name: "T1", order: 0, createdAt: now, updatedAt: now },
    ]);
    await main.bundles.bulkAdd([
      { id: "b1", name: "Deck", color: "#fff", topicId: "t1", subjectId: "s1", createdAt: now, updatedAt: now },
    ]);
    await main.flashcards.bulkAdd([
      { id: "c1", bundleId: "b1", topicId: "t1", subjectId: "s1", front: "q", back: "a", difficulty: 1, easeFactor: 2.5, intervalDays: 0, nextReview: now, lastReview: null, reviewCount: 0, consecutiveAgain: 0, isLeech: false, createdAt: now, updatedAt: now },
    ]);
  });

  afterEach(async () => {
    main.close();
    recv.close();
    await Dexie.delete("rep-main");
    await Dexie.delete("rep-recv");
  });

  it("counts a skipped subject in perTable, so it never reads as zero", async () => {
    await recv.subjects.put({
      id: "s1", name: "Physics", color: "#fff", icon: "x",
      createdAt: now, updatedAt: now, rev: 1, lastDeviceId: "devA",
    } as never);

    const payload = await collectSubjectScope(main, "s1");
    const report = await applyMirror(recv, payload, { kind: "subject", subjectId: "s1" });

    // The subject was skipped (local copy identical) — but it IS present, so
    // the report must account for it rather than claiming nothing arrived.
    expect(report.skipped).toBeGreaterThan(0);
    expect(report.perTable.subjects).toBe(1);
    // Its decks and cards still landed.
    expect(await recv.bundles.count()).toBe(1);
    expect(await recv.flashcards.count()).toBe(1);
  });

  it("counts a skipped subject the receiver had edited more recently", async () => {
    await recv.subjects.put({
      id: "s1", name: "Physics (renamed here)", color: "#fff", icon: "x",
      createdAt: now, updatedAt: new Date("2025-01-01T00:00:00Z"), rev: 9, lastDeviceId: "devZ",
    } as never);

    const payload = await collectSubjectScope(main, "s1");
    const report = await applyMirror(recv, payload, { kind: "subject", subjectId: "s1" });

    expect((await recv.subjects.get("s1"))?.name).toBe("Physics (renamed here)");
    expect(report.perTable.subjects).toBe(1);
  });

  it("counts an inserted subject", async () => {
    const payload = await collectSubjectScope(main, "s1");
    const report = await applyMirror(recv, payload, { kind: "subject", subjectId: "s1" });
    expect(await recv.subjects.count()).toBe(1);
    expect(report.perTable.subjects).toBe(1);
  });
});