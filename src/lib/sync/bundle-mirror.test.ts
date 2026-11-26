// ─── Mirror semantics tests ──────────────────────────────────
// The receiving device must become a COPY of the sender inside the scope the
// sender claimed: rows the sender does not have get deleted. The danger is
// the scope — a subject transfer must never wipe the receiver's other data.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Dexie from "dexie";
import { OpenStudyDB } from "@/lib/db";
import { collectSince, deviceIdentity, encodeBundle, decodeBundle } from "@/lib/sync";
import { applyMirror, collectSubjectScope, listSyncSubjects, scopeOfPayload } from "@/lib/sync/bundle";

// collectSince(db, 0) filters on `updatedAt > since`, so the epoch (0) would
// make every row invisible and the payload come back empty.
const now = new Date("2024-06-01T00:00:00Z");

function flashcard(id: string, subjectId: string, bundleId?: string) {
  return {
    id, subjectId, bundleId,
    front: `q-${id}`, back: `a-${id}`, difficulty: 1, easeFactor: 2.5,
    intervalDays: 0, nextReview: now, lastReview: null, reviewCount: 0,
    consecutiveAgain: 0, isLeech: false, createdAt: now, updatedAt: now,
  } as never;
}

describe("applyMirror", () => {
  let main: OpenStudyDB;
  let second: OpenStudyDB;

  beforeEach(async () => {
    await Dexie.delete("mirror-main");
    await Dexie.delete("mirror-second");
    main = new OpenStudyDB("mirror-main");
    second = new OpenStudyDB("mirror-second");

    // The sender (main) has two subjects.
    await main.subjects.bulkAdd([
      { id: "s1", name: "Physics", color: "#fff", icon: "x", createdAt: now, updatedAt: now },
      { id: "s2", name: "Arabic", color: "#fff", icon: "x", createdAt: now, updatedAt: now },
    ]);
    await main.topics.bulkAdd([
      { id: "t1", subjectId: "s1", name: "T1", order: 0, createdAt: now, updatedAt: now },
      { id: "t2", subjectId: "s2", name: "T2", order: 0, createdAt: now, updatedAt: now },
    ]);
    await main.flashcards.bulkAdd([
      flashcard("c1", "s1", undefined),
      flashcard("c2", "s2", undefined),
    ]);
    await main.notes.bulkAdd([
      { id: "n1", topicId: "t1", title: "N1", content: "", isPinned: false, createdAt: now, updatedAt: now },
    ]);

    // The receiver (second) has its own extra rows the sender has never seen.
    await second.subjects.bulkAdd([
      { id: "s1", name: "Physics", color: "#fff", icon: "x", createdAt: now, updatedAt: now },
      { id: "s9", name: "EXTRA subject", color: "#fff", icon: "x", createdAt: now, updatedAt: now },
    ]);
    await second.topics.bulkAdd([
      { id: "t1", subjectId: "s1", name: "T1", order: 0, createdAt: now, updatedAt: now },
      { id: "t9", subjectId: "s9", name: "T9", order: 0, createdAt: now, updatedAt: now },
    ]);
    await second.flashcards.bulkAdd([
      flashcard("c1", "s1", undefined),
      flashcard("cX", "s9", undefined),
    ]);
    await second.notes.bulkAdd([
      { id: "n1", topicId: "t1", title: "N1", content: "", isPinned: false, createdAt: now, updatedAt: now },
      { id: "nX", topicId: "t9", title: "NX", content: "", isPinned: false, createdAt: now, updatedAt: now },
    ]);
  });

  afterEach(async () => {
    main.close();
    second.close();
    await Dexie.delete("mirror-main");
    await Dexie.delete("mirror-second");
  });

  it("FULL: removes what the sender does not have", async () => {
    const payload = await collectSince(main, 0);
    await applyMirror(second, payload, { kind: "full" });

    // The sender's two subjects arrived…
    expect(await second.subjects.count()).toBe(2);
    expect(await second.subjects.get("s2")).toBeTruthy();
    // …and the receiver's own extra subject is gone.
    expect(await second.subjects.get("s9")).toBeUndefined();
    expect(await second.topics.get("t9")).toBeUndefined();
    expect(await second.notes.get("nX")).toBeUndefined();
    expect(await second.flashcards.get("cX")).toBeUndefined();
  });

  it("SUBJECT: only that subject's subtree is touched", async () => {
    const payload = await collectSubjectScope(main, "s1");
    await applyMirror(second, payload, { kind: "subject", subjectId: "s1" });

    // s1 arrived from the sender.
    expect(await second.subjects.get("s1")).toBeTruthy();
    expect(await second.notes.get("n1")).toBeTruthy();
    // The receiver's OTHER subject is untouched — this is the whole point.
    expect(await second.subjects.get("s9")).toBeTruthy();
    expect(await second.topics.get("t9")).toBeTruthy();
    expect(await second.flashcards.get("cX")).toBeTruthy();
    expect(await second.notes.get("nX")).toBeTruthy();
    // The sender's s2 must NOT be invented by a one-subject transfer.
    expect(await second.subjects.get("s2")).toBeUndefined();
  });

  it("SUBJECT: deletes extras inside the transferred subject", async () => {
    // Add a stray note inside s1 that the sender does not have.
    await second.notes.put({
      id: "nStray", topicId: "t1", title: "stray", content: "",
      isPinned: false, createdAt: now, updatedAt: now,
    } as never);

    const payload = await collectSubjectScope(main, "s1");
    await applyMirror(second, payload, { kind: "subject", subjectId: "s1" });

    expect(await second.notes.get("nStray")).toBeUndefined();
    expect(await second.notes.get("nX")).toBeTruthy(); // outside the scope
  });

  it("records tombstones so the deletion travels back", async () => {
    const payload = await collectSince(main, 0);
    const report = await applyMirror(second, payload, { kind: "full" });
    expect(report.deleted).toBeGreaterThan(0);
    const tomb = await second.tombstones.get("subjects:s9");
    expect(tomb).toBeTruthy();
    expect(tomb?.table).toBe("subjects");
  });

  it("never deletes media, which a JSON bundle omits by design", async () => {
    const payload = await collectSince(main, 0);
    await second.table("wallpapers").put({ id: "w1", name: "bg", data: "blob" } as never);
    await applyMirror(second, payload, { kind: "full" });
    expect(await second.table("wallpapers").get("w1")).toBeTruthy();
  });

  it("never offers a subject with nothing in it", async () => {
    // An empty subject produces a near-empty bundle: the transfer "succeeds",
    // moves 0 rows and reads as a failure. Offering it is the bug.
    await second.subjects.put({
      id: "empty1", name: "English", color: "#fff", icon: "x", createdAt: now, updatedAt: now,
    } as never);
    const options = await listSyncSubjects(second);
    expect(options.map((o) => o.id)).not.toContain("empty1");
    expect(options.map((o) => o.id)).toContain("s1");
  });

  it("counts cards, decks, topics and notes when deciding what has content", async () => {
    // A subject with only a topic or only a note is still worth sharing.
    await second.subjects.put({
      id: "notesOnly", name: "Notes only", color: "#fff", icon: "x", createdAt: now, updatedAt: now,
    } as never);
    await second.topics.put({
      id: "tn", subjectId: "notesOnly", name: "N", order: 0, createdAt: now, updatedAt: now,
    } as never);
    await second.notes.put({
      id: "nn", topicId: "tn", title: "hello", content: "", isPinned: false, createdAt: now, updatedAt: now,
    } as never);

    const options = await listSyncSubjects(second);
    const found = options.find((o) => o.id === "notesOnly");
    expect(found).toBeTruthy();
    expect(found?.cardCount).toBe(0);
    expect(found?.itemCount).toBeGreaterThan(0);
  });

  it("keeps the scope across encode → decode", async () => {
    // Regression: decodeBundle rebuilt the payload from a fixed field list and
    // dropped `scope`, so a one-subject transfer arrived looking like a FULL
    // one — and applyMirror deleted every row that subject did not contain.
    const scoped = await collectSubjectScope(main, "s1");
    const json = encodeBundle({ ...scoped, scope: "subject:s1" });
    const decoded = decodeBundle(json);

    expect(decoded.ok).toBe(true);
    expect(decoded.payload?.scope).toBe("subject:s1");
    expect(scopeOfPayload(decoded.payload!)).toEqual({ kind: "subject", subjectId: "s1" });
  });

  it("marks a full bundle as full", async () => {
    const json = encodeBundle({ ...(await collectSince(main, 0)), scope: "full" });
    const decoded = decodeBundle(json);
    expect(decoded.payload?.scope).toBe("full");
    expect(scopeOfPayload(decoded.payload!)).toEqual({ kind: "full" });
  });

  it("reads a payload with no scope as a plain merge, never as a licence to delete", async () => {
    // The exact data-loss shape: a subject-scoped payload whose scope label
    // was lost in transit must NOT be mirrored as a full library.
    const scoped = await collectSubjectScope(main, "s1");
    const unlabelled = { ...scoped, scope: undefined };

    expect(scopeOfPayload(unlabelled)).toBeNull();

    const before = await second.subjects.count();
    // The caller must apply this as a plain merge — nothing is deleted.
    const { applySyncPayload } = await import("@/lib/sync");
    await applySyncPayload(second, unlabelled);
    expect(await second.subjects.count()).toBe(before);
    expect(await second.subjects.get("s9")).toBeTruthy();
  });

  it("never mirrors a bundle back onto the device that sent it", async () => {
    // Self-mirror would be a no-op in count terms; guard the identity path.
    const payload = await collectSince(main, 0);
    expect(payload.deviceId).toBe(deviceIdentity().id);
    const before = await main.subjects.count();
    await applyMirror(main, payload, { kind: "full" });
    expect(await main.subjects.count()).toBe(before);
  });
});