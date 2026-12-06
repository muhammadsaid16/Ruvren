// ─── Sync bundle building (transport-agnostic) ────────────────
// The payload half of device sync: collect rows from Dexie, encode them as a
// transport-neutral bundle string, and summarize it for the UI. This used to
// live beside the animated-QR framing code; the framing is gone (frames are
// now a WebRTC DataChannel), and these helpers are shared by both the P2P
// transport and the .ruvren.json file fallback.
//
// Everything merges through the standard last-write-wins applySyncPayload, so
// a sync exchange can never duplicate or silently destroy study data.

import LZString from "lz-string";
import type { Dexie, IndexableType } from "dexie";
import {
  MEDIA_TABLES,
  SYNC_TABLES,
  applySyncPayload,
  applySyncPayloadUnlocked,
  collectSince,
  decodeBundle,
  deviceIdentity,
  emptyReport,
  encodeBundle,
  enqueueSyncWrite,
  withStampsPaused,
  type MergeReport,
  type SyncPayload,
  type SyncRow,
  type SyncTableName,
} from "@/lib/sync";
import { db, type OpenStudyDB } from "@/lib/db";

// ─── Compression ────────────────────────────────────────────
// Still used by the file tab, which tolerates a compressed export.

export function compressBundle(bundleJson: string): string {
  return LZString.compressToEncodedURIComponent(bundleJson);
}

/** Null when the string is not a payload we produced (corrupt file). */
export function decompressBundle(compressed: string): string | null {
  if (!compressed) return null;
  try {
    return LZString.decompressFromEncodedURIComponent(compressed);
  } catch {
    return null;
  }
}

/**
 * What a transfer covers. The receiver mirrors (deletes what is absent)
 * ONLY inside the scope the sender declared — sharing one deck must never
 * touch the subject or the other decks around it.
 */
export type SyncScope =
  | { kind: "full" }
  | { kind: "subject"; subjectId: string }
  | { kind: "deck"; bundleId: string };

export interface SubjectScopeOption {
  id: string;
  name: string;
  cardCount: number;
  /** Cards + decks + topics + notes: what "has content" actually means. */
  itemCount: number;
}

export interface DeckScopeOption {
  id: string;
  name: string;
  /** The deck's subject, shown so two same-named decks are distinguishable. */
  subjectName: string;
  cardCount: number;
}

/**
 * Subjects worth offering for a scoped transfer.
 *
 * A subject with nothing in it produces a near-empty bundle: the transfer
 * "succeeds", moves zero rows, and reads to the user as a failure. Worse, a
 * scoped mirror would delete the receiver's content for that subject and
 * replace it with nothing. Empty subjects are therefore not offered at all.
 */
export async function listSyncSubjects(
  database: OpenStudyDB = db
): Promise<SubjectScopeOption[]> {
  const subjects = await database.subjects.toArray();
  const topics = await database.topics.toArray();
  const notes = await database.notes.toArray();
  const flashcards = await database.flashcards.toArray();
  const bundles = await database.bundles.toArray();

  const topicIdsBySubject = new Map<string, Set<string>>();
  for (const t of topics) {
    if (typeof t.subjectId !== "string" || typeof t.id !== "string") continue;
    const set = topicIdsBySubject.get(t.subjectId) ?? new Set<string>();
    set.add(t.id);
    topicIdsBySubject.set(t.subjectId, set);
  }

  const options: SubjectScopeOption[] = [];
  for (const s of subjects) {
    const cardCount = flashcards.filter((c) => c.subjectId === s.id).length;
    const topicCount = topicIdsBySubject.get(s.id)?.size ?? 0;
    const noteCount = notes.filter((n) => {
      const ids = topicIdsBySubject.get(s.id);
      return !!ids && typeof n.topicId === "string" && ids.has(n.topicId);
    }).length;
    const bundleCount = bundles.filter((b) => b.subjectId === s.id).length;
    options.push({
      id: s.id,
      name: s.name,
      cardCount,
      itemCount: cardCount + topicCount + noteCount + bundleCount,
    });
  }
  return options.filter((o) => o.itemCount > 0).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Decks worth offering. Only decks that actually hold cards: an empty deck
 * transfers nothing and, under a scoped mirror, would clear the receiver's
 * copy of it.
 */
export async function listSyncDecks(database: OpenStudyDB = db): Promise<DeckScopeOption[]> {
  const [bundles, flashcards, subjects, topics] = await Promise.all([
    database.bundles.toArray(),
    database.flashcards.toArray(),
    database.subjects.toArray(),
    database.topics.toArray(),
  ]);
  const topicToSubject = new Map<string, string>();
  for (const t of topics) {
    if (typeof t.id === "string" && typeof t.subjectId === "string") {
      topicToSubject.set(t.id, t.subjectId);
    }
  }
  const subjectName = new Map(subjects.map((s) => [s.id, s.name]));

  const options: DeckScopeOption[] = [];
  for (const b of bundles) {
    const cards = flashcards.filter((c) => c.bundleId === b.id);
    if (cards.length === 0) continue;
    const owner = typeof b.subjectId === "string" ? b.subjectId : topicToSubject.get(b.topicId ?? "");
    options.push({
      id: b.id,
      name: b.name,
      subjectName: (owner && subjectName.get(owner)) || "",
      cardCount: cards.length,
    });
  }
  return options.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * One deck and nothing else: the bundle, its cards, their review history,
 * and the tags those cards carry. The subject, its topics and its notes are
 * deliberately NOT included — a deck is meant to travel without dragging
 * its whole subject along.
 */
export async function collectDeckScope(database: Dexie, bundleId: string): Promise<SyncPayload> {
  const rows: Partial<Record<SyncTableName, SyncRow[]>> = {};

  await collectWhere(database, "bundles", (r) => r.id === bundleId, rows);

  const cardIds = new Set<string>();
  await database
    .table("flashcards")
    .toCollection()
    .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      if (row.bundleId === bundleId) {
        (rows.flashcards ??= []).push({ key: cursor.primaryKey, row });
        if (typeof row.id === "string") cardIds.add(row.id);
      }
    });

  await collectWhere(
    database,
    "reviewLogs",
    (r) => typeof r.flashcardId === "string" && cardIds.has(r.flashcardId),
    rows
  );

  const tagIds = new Set<string>();
  await database
    .table("cardTags")
    .toCollection()
    .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      const ref = row.cardId;
      if (typeof ref === "string" && cardIds.has(ref)) {
        (rows.cardTags ??= []).push({ key: cursor.primaryKey, row });
        if (typeof row.tagId === "string") tagIds.add(row.tagId);
      }
    });
  await collectWhere(database, "tags", (r) => typeof r.id === "string" && tagIds.has(r.id), rows);

  const scopedIds = new Set<string>([bundleId, ...cardIds, ...tagIds]);
  const tombstones = (await database.table("tombstones").toArray()).filter((t: { entityId: string }) =>
    String(t.entityId)
      .split("|")
      .some((part) => scopedIds.has(part))
  );

  return {
    deviceId: deviceIdentity().id,
    since: 0,
    builtAt: Date.now(),
    rows,
    tombstones,
    mediaOmitted: [...MEDIA_TABLES],
  };
}

type RowFilter = (row: Record<string, unknown>) => boolean;

async function collectWhere(
  database: Dexie,
  table: SyncTableName,
  keep: RowFilter,
  rows: Partial<Record<SyncTableName, SyncRow[]>>
): Promise<Set<string>> {
  const ids = new Set<string>();
  const collected: SyncRow[] = [];
  await database
    .table(table)
    .toCollection()
    .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      if (!keep(row)) return;
      collected.push({ key: cursor.primaryKey, row });
      if (typeof row.id === "string") ids.add(row.id);
    });
  if (collected.length > 0) rows[table] = collected;
  return ids;
}

/**
 * A subject subtree: the subject, its topics, its decks, their cards, the
 * cards' review logs, topic notes/resources, and the tags + junctions that
 * tie the scoped cards and notes together. Everything else (sessions,
 * goals, other subjects) stays home — a scoped sync stays small and private.
 */
export async function collectSubjectScope(
  database: Dexie,
  subjectId: string
): Promise<SyncPayload> {
  const rows: Partial<Record<SyncTableName, SyncRow[]>> = {};

  await collectWhere(database, "subjects", (r) => r.id === subjectId, rows);
  const topicIds = new Set<string>();
  await database
    .table("topics")
    .toCollection()
    .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      if (row.subjectId === subjectId) {
        (rows.topics ??= []).push({ key: cursor.primaryKey, row });
        if (typeof row.id === "string") topicIds.add(row.id);
      }
    });

  const inScope = (row: Record<string, unknown>) =>
    row.subjectId === subjectId ||
    (typeof row.topicId === "string" && topicIds.has(row.topicId));

  const bundleIds = new Set<string>();
  await database
    .table("bundles")
    .toCollection()
    .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      const byTopic = typeof row.topicId === "string" && topicIds.has(row.topicId);
      if (row.subjectId === subjectId || byTopic) {
        (rows.bundles ??= []).push({ key: cursor.primaryKey, row });
        if (typeof row.id === "string") bundleIds.add(row.id);
      }
    });

  const cardIds = new Set<string>();
  await database
    .table("flashcards")
    .toCollection()
    .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      const byBundle = typeof row.bundleId === "string" && bundleIds.has(row.bundleId);
      if (inScope(row) || byBundle) {
        (rows.flashcards ??= []).push({ key: cursor.primaryKey, row });
        if (typeof row.id === "string") cardIds.add(row.id);
      }
    });

  const noteIds = new Set<string>();
  await database
    .table("notes")
    .toCollection()
    .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      if (typeof row.topicId === "string" && topicIds.has(row.topicId)) {
        (rows.notes ??= []).push({ key: cursor.primaryKey, row });
        if (typeof row.id === "string") noteIds.add(row.id);
      }
    });

  const resourceIds = await collectWhere(
    database,
    "resources",
    (r) => typeof r.topicId === "string" && topicIds.has(r.topicId),
    rows
  );
  await collectWhere(
    database,
    "reviewLogs",
    (r) => typeof r.flashcardId === "string" && cardIds.has(r.flashcardId),
    rows
  );

  // Junctions that touch scoped cards/notes, plus the tags they reference.
  const tagIds = new Set<string>();
  const junction = async (table: SyncTableName, side: "cardId" | "noteId", ids: Set<string>) => {
    await database
      .table(table)
      .toCollection()
      .each((row: Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
        const ref = row[side];
        if (typeof ref === "string" && ids.has(ref)) {
          (rows[table] ??= []).push({ key: cursor.primaryKey, row });
          if (typeof row.tagId === "string") tagIds.add(row.tagId);
        }
      });
  };
  await junction("cardTags", "cardId", cardIds);
  await junction("noteTags", "noteId", noteIds);
  await collectWhere(database, "tags", (r) => typeof r.id === "string" && tagIds.has(r.id), rows);

  // Tombstones for scoped rows, so a delete on the sender deletes here too.
  // Junction tombstones carry "a|b" entity ids — match on either side.
  const scopedIds = new Set<string>([subjectId, ...topicIds, ...bundleIds, ...cardIds, ...noteIds, ...tagIds, ...resourceIds]);
  const tombstones = (await database.table("tombstones").toArray()).filter((t: { entityId: string }) =>
    String(t.entityId)
      .split("|")
      .some((part) => scopedIds.has(part))
  );

  return {
    deviceId: deviceIdentity().id,
    since: 0,
    builtAt: Date.now(),
    rows,
    tombstones,
    mediaOmitted: [...MEDIA_TABLES],
  };
}

/** The encoded bundle string a sender transmits or a file tab writes. */
export async function buildSyncBundle(scope: SyncScope): Promise<string> {
  const payload: SyncPayload =
    scope.kind === "full"
      ? await collectSince(db, 0)
      : scope.kind === "subject"
        ? await collectSubjectScope(db, scope.subjectId)
        : await collectDeckScope(db, scope.bundleId);
  // The scope travels with the bundle: the receiving device needs to know what
  // the sender claimed authority over before it can mirror. An older sender
  // omits it, which we read as a plain merge rather than a wipe.
  return encodeBundle({ ...payload, scope: encodeScope(scope) });
}

/** "full" | "subject:<id>" | "deck:<id>" — one field, unambiguous by prefix. */
export function encodeScope(scope: SyncScope): string {
  if (scope.kind === "full") return "full";
  return `${scope.kind}:${scope.kind === "subject" ? scope.subjectId : scope.bundleId}`;
}

/**
 * What the sender claimed authority over.
 *
 * `null` means UNKNOWN, and unknown must never authorise a deletion: the
 * caller falls back to a plain merge. Reading an absent scope as "full" is
 * what made a one-subject transfer wipe the receiving device — the mirror
 * deleted every row the single subject did not contain.
 */
export function scopeOfPayload(payload: SyncPayload): SyncScope | null {
  const raw = (payload as SyncPayload & { scope?: unknown }).scope;
  if (raw === "full") return { kind: "full" };
  if (typeof raw !== "string" || !raw) return null;
  const sep = raw.indexOf(":");
  if (sep < 0) return null;
  const kind = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  if (!id) return null;
  if (kind === "subject") return { kind: "subject", subjectId: id };
  if (kind === "deck") return { kind: "deck", bundleId: id };
  return null;
}

export interface BundleSummary {
  subjects: number;
  flashcards: number;
  notes: number;
  topics: number;
  bundles: number;
  tables: number;
}

/** What a bundle holds — shown before sending. */
export function summarizeBundle(bundleJson: string): BundleSummary | null {
  const decoded = decodeBundle(bundleJson);
  if (!decoded.ok || !decoded.payload) return null;
  const count = (table: SyncTableName) => decoded.payload!.rows[table]?.length ?? 0;
  return {
    subjects: count("subjects"),
    flashcards: count("flashcards"),
    notes: count("notes"),
    topics: count("topics"),
    bundles: count("bundles"),
    tables: Object.keys(decoded.payload.rows).length,
  };
}

export interface ApplyResult {
  ok: boolean;
  report?: MergeReport;
  error?: string;
}

/**
 * Decompress + validate + merge one received bundle string. Refuses our own
 * bundles (pairing a device with itself would loop data back).
 */
export async function applyIncomingBundle(bundleJson: string): Promise<ApplyResult> {
  const decoded = decodeBundle(bundleJson);
  if (!decoded.ok || !decoded.payload) return { ok: false, error: "bundle.invalid" };
  if (decoded.payload.deviceId === deviceIdentity().id) {
    return { ok: false, error: "bundle.sameDevice" };
  }
  try {
    const report = await applySyncPayload(db, decoded.payload);
    return { ok: true, report };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "bundle.applyFailed" };
  }
}

// ─── Mirror: the receiving device becomes a copy of the sender ──
//
// The plain merge only ADDS what is missing, so a row that exists on the
// receiving device but not on the sender survives forever — the two libraries
// quietly drift apart and never converge. A mirror closes that gap: anything
// the sender does NOT have, inside the scope it sent, is deleted here.
//
// Scope is the whole safety story:
//   full     — every synced table is authoritative; the receiver ends up an
//              exact copy of the sender.
//   subject  — ONLY that subject's subtree is authoritative. The receiver's
//              other subjects, its sessions, goals and settings are untouched.
//              Deleting those would destroy a whole library because one
//              subject was shared.
//
// Binary tables are never mirrored: a JSON transfer deliberately omits them
// (see MEDIA_TABLES), so they would look "absent" and get wiped.

/** Tables a JSON bundle never carries, so they must never be mirrored away. */
const NEVER_MIRRORED: ReadonlySet<string> = new Set(MEDIA_TABLES);

function primaryKeyOf(key: unknown): string {
  if (typeof key === "string") return key;
  if (typeof key === "number" || typeof key === "bigint") return String(key);
  if (Array.isArray(key)) return key.join("|");
  return JSON.stringify(key) ?? String(key);
}

async function deleteAndTombstone(
  database: Dexie,
  table: SyncTableName,
  key: unknown,
  report: MergeReport,
  deletedAt: number,
  deviceId: string
): Promise<void> {
  const entityId = primaryKeyOf(key);
  const tombstone = {
    id: `${table}:${entityId}`,
    table,
    entityId,
    key: key as IndexableType,
    deletedAt,
    rev: 0,
    deviceId,
  };
  await database.table("tombstones").put(tombstone);
  await database.table(table).delete(key as IndexableType);
  report.deleted++;
  const perTable = report.perTable as Record<string, number>;
  perTable[table] = (perTable[table] ?? 0) + 1;
}

/**
 * Delete local rows the payload does not carry, then apply it. Everything
 * ordinary (tombstones + last-write-wins rows) is left to applySyncPayload.
 */
export async function applyMirror(
  database: Dexie,
  payload: SyncPayload,
  scope: SyncScope
): Promise<MergeReport> {
  return enqueueSyncWrite(database, async () => {
    const report = emptyReport();
    const deviceId = deviceIdentity().id;
    const deletedAt = Date.now();

    // Which local rows the sender is authoritative about.
    let candidates: Partial<Record<SyncTableName, { key: IndexableType }[]>> = {};

    if (scope.kind === "full") {
      for (const table of SYNC_TABLES) {
        if (NEVER_MIRRORED.has(table)) continue;
        const keys: IndexableType[] = [];
        await database
          .table(table)
          .toCollection()
          .each((_row: unknown, cursor: { primaryKey: IndexableType }) => {
            keys.push(cursor.primaryKey);
          });
        if (keys.length > 0) candidates[table] = keys.map((key) => ({ key }));
      }
    } else if (scope.kind === "subject") {
      // Reuse the same traversal the sender uses, so "in scope" means the same
      // thing on both devices.
      const localScope = await collectSubjectScope(database, scope.subjectId);
      candidates = localScope.rows as Partial<Record<SyncTableName, { key: IndexableType }[]>>;
    } else {
      // Same rule for one deck: only that deck's cards are authoritative.
      const localScope = await collectDeckScope(database, scope.bundleId);
      candidates = localScope.rows as Partial<Record<SyncTableName, { key: IndexableType }[]>>;
    }

    const doomed: [SyncTableName, IndexableType][] = [];
    for (const [table, entries] of Object.entries(candidates) as [
      SyncTableName,
      { key: IndexableType }[],
    ][]) {
      if (NEVER_MIRRORED.has(table)) continue;
      const incoming = new Set((payload.rows[table] ?? []).map((e) => primaryKeyOf(e.key)));
      for (const entry of entries) {
        if (!incoming.has(primaryKeyOf(entry.key))) doomed.push([table, entry.key]);
      }
    }

    await withStampsPaused(async () => {
      for (const [table, key] of doomed) {
        try {
          await deleteAndTombstone(database, table, key, report, deletedAt, deviceId);
        } catch (err) {
          report.errors.push(`mirror delete ${table} — ${String(err)}`);
        }
      }
    });

    // Then take the sender's rows as-is.
    const merged = await applySyncPayloadUnlocked(database, payload);
    report.inserted += merged.inserted;
    report.replaced += merged.replaced;
    report.skipped += merged.skipped;
    report.keptOverTombstone += merged.keptOverTombstone;
    const perTable = report.perTable as Record<string, number>;
    for (const [table, n] of Object.entries(merged.perTable)) {
      perTable[table] = (perTable[table] ?? 0) + n;
    }
    report.errors.push(...merged.errors);
    return report;
  });
}