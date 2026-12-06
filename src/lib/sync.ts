// ─── Device sync foundation (Study OS §19) ───────────────────────
// Local-first and transport-free: this is everything a transport needs to
// exchange state WITHOUT losing data, proven locally before any network code
// exists.
//
//   row metadata   updatedAt (stamped on every write), rev, lastDeviceId
//   tombstones     deletions survive a merge instead of resurrecting
//   resolveRow()   the conflict rule, in one place, identical on both devices
//   collect/apply  the two halves of an exchange, over any Dexie instance
//
// Why there is no operation/change log yet: it would have to be appended from
// Dexie's write hooks, and a hook CANNOT write to another table — the
// surrounding transaction's scope does not include it and the write is
// silently dropped (verified against dexie 4.4.6). A log that loses entries
// while looking authoritative is worse than no log, so a row's own
// `updatedAt` is the change marker until a transport lands and can afford a
// real, transactional log. Incremental sync then reads "rows newer than my
// bookmark" (see collectSince) instead of replaying operations.
//
// Nothing here decides *policy*: when to sync, how peers pair. Those arrive
// with the transport. This module is the part that must be right first — the
// part that, if wrong, corrupts study data.

import type { Dexie, IndexableType, Table, Transaction } from "dexie";
import type { TombstoneRec } from "@/lib/db";

/** Every table whose rows participate in sync. */
export const SYNC_TABLES = [
  "subjects",
  "topics",
  "resources",
  "notes",
  "tags",
  "noteTags",
  "cardTags",
  "bundles",
  "flashcards",
  "reviewLogs",
  "studySessions",
  "pomoPresets",
  "goals",
  "milestones",
  "exams",
  "examQuestions",
  "tasks",
  "cardImages",
  "wallpapers",
] as const;

export type SyncTableName = (typeof SYNC_TABLES)[number];

/**
 * Tables whose rows carry binary payloads. Their metadata syncs; the bytes are
 * omitted from a JSON exchange (a Blob cannot ride in JSON, and base64 in a
 * backup file is its own decision). Media needs a binary channel — deliberately
 * not invented here, and never silently replaced by a broken pointer.
 */
export const MEDIA_TABLES: readonly SyncTableName[] = ["cardImages", "wallpapers"];

export const isSyncTable = (name: string): name is SyncTableName =>
  (SYNC_TABLES as readonly string[]).includes(name);

// ─── The metadata every synced row carries ───────────────────────

export interface SyncMeta {
  /** Last write time. The merge's primary ordering key. */
  updatedAt?: Date | string | number | null;
  /** Monotonic per-row version, bumped on every write (1 on create). */
  rev?: number | null;
  /** Device that performed the last write — the deterministic tiebreaker. */
  lastDeviceId?: string | null;
}

type SyncMetaLike = SyncMeta | null | undefined;

/** Milliseconds for an unknown timestamp: unknown reads as oldest. */
export function tsOf(value: Date | string | number | null | undefined): number {
  if (value == null) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** A row's creation time, when it has one. Null for pre-sync rows. */
function createdAtOf(row: SyncMeta | undefined | null): number | null {
  const raw = (row as { createdAt?: unknown } | undefined)?.createdAt;
  if (raw == null) return null;
  const ms =
    raw instanceof Date
      ? raw.getTime()
      : typeof raw === "number"
      ? raw
      : typeof raw === "string"
      ? Date.parse(raw)
      : NaN;
  return Number.isFinite(ms) ? ms : null;
}

const DATE_FIELDS = new Set([
  "updatedAt",
  "createdAt",
  "nextReview",
  "lastReview",
  "reviewedAt",
  "startedAt",
  "endedAt",
  "completedAt",
  "dueDate",
  "answeredAt",
  "explanationUpdatedAt",
]);

const DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}(?:$|[T\s])/;

function reviveDateValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!DATE_PREFIX_RE.test(trimmed)) return value;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? new Date(ms) : value;
}

/**
 * Mutate date fields on a row in place from string back to Date. Returns true
 * if any field changed. Used by the schema v18 repair migration so untouched
 * rows are not rewritten unnecessarily.
 */
export function reviveDatesInPlace(row: Record<string, unknown>): boolean {
  let changed = false;
  for (const [key, val] of Object.entries(row)) {
    if (DATE_FIELDS.has(key) && typeof val === "string") {
      const revived = reviveDateValue(val);
      if (revived !== val) {
        row[key] = revived;
        changed = true;
      }
    } else if (
      (key === "frontImage" || key === "backImage") &&
      val &&
      typeof val === "object" &&
      !(val instanceof Date)
    ) {
      if (reviveDatesInPlace(val as Record<string, unknown>)) {
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * JSON transport turns Date values into ISO strings. IndexedDB sorts Date < string
 * across distinct key types, so storing ISO strings breaks queries such as
 * `nextReview.belowOrEqual(new Date())` and `orderBy("startedAt")`. Reviving
 * date fields back to Date instances before writing keeps synced rows identical
 * to locally created ones.
 */
export function reviveRowDates<T extends Record<string, unknown>>(row: T): T {
  let clone: Record<string, unknown> | null = null;
  for (const [key, val] of Object.entries(row)) {
    if (DATE_FIELDS.has(key) && typeof val === "string") {
      const revived = reviveDateValue(val);
      if (revived !== val) {
        clone ??= { ...row };
        clone[key] = revived;
      }
    } else if (
      (key === "frontImage" || key === "backImage") &&
      val &&
      typeof val === "object" &&
      !(val instanceof Date)
    ) {
      const nested = val as Record<string, unknown>;
      const revivedNested = reviveRowDates(nested);
      if (revivedNested !== nested) {
        clone ??= { ...row };
        clone[key] = revivedNested;
      }
    }
  }
  return (clone as T | null) ?? row;
}

/** The metadata fields a write stamps. Pure so it can be tested in isolation. */
export interface SyncStamps {
  updatedAt: Date;
  rev: number;
  lastDeviceId: string;
}

export function nextStamps(previous: SyncMetaLike, deviceId: string, at: Date): SyncStamps {
  return {
    updatedAt: at,
    rev: (previous?.rev ?? 0) + 1,
    lastDeviceId: deviceId,
  };
}

// ─── Device identity (per install, never exported) ───────────────
// Stored in localStorage rather than Dexie: it identifies THIS browser
// install, so restoring a backup must not clone the identity, and importing
// someone else's study data must not adopt their device id.

export interface DeviceIdentity {
  id: string;
  name: string;
  createdAt: number;
}

const DEVICE_KEY = "openstudy-device";

/** Node/tests have no localStorage — identity then lives for the process. */
let memoryDevice: DeviceIdentity | null = null;

function newDeviceId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function deviceIdentity(): DeviceIdentity {
  if (typeof localStorage === "undefined") {
    memoryDevice ??= { id: newDeviceId(), name: "This device", createdAt: Date.now() };
    return memoryDevice;
  }
  try {
    const raw = localStorage.getItem(DEVICE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeviceIdentity>;
      if (parsed && typeof parsed.id === "string" && parsed.id.length >= 8) {
        return {
          id: parsed.id,
          name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name : "This device",
          createdAt: typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now(),
        };
      }
    }
  } catch {
    /* corrupt value → mint a fresh identity below */
  }
  const fresh: DeviceIdentity = { id: newDeviceId(), name: "This device", createdAt: Date.now() };
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(fresh));
    if (typeof window !== "undefined") {
      import("@/lib/dexie-storage").then(({ setDexieSetting }) => {
        setDexieSetting(DEVICE_KEY, fresh);
      }).catch(() => {});
    }
  } catch {
    /* private mode: identity stays in memory for this session */
  }
  return fresh;
}

export function setDeviceName(name: string): DeviceIdentity {
  const current = deviceIdentity();
  const next: DeviceIdentity = { ...current, name: name.trim().slice(0, 40) || "This device" };
  if (typeof localStorage === "undefined") {
    memoryDevice = next;
    return next;
  }
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(next));
    if (typeof window !== "undefined") {
      import("@/lib/dexie-storage").then(({ setDexieSetting }) => {
        setDexieSetting(DEVICE_KEY, next);
      }).catch(() => {});
    }
  } catch {
    /* ignore */
  }
  return next;
}

// ─── Stamping hooks ──────────────────────────────────────────────
// Installed once per database instance. Two Dexie subtleties, both load-bearing:
//   • a `creating` hook receives the row being written and may mutate it;
//   • an `updating` hook must RETURN the additional changes — mutating the
//     modifications object in place is ignored (dexie 4.4.6).
// Because these hooks cannot append to another table, the stamps they write
// ARE the change record; see the module note above.

let stampsPaused = 0;

/** Run writes without stamping (used when applying a remote payload, whose
 *  rows must keep the metadata they arrived with). */
export async function withStampsPaused<T>(fn: () => Promise<T>): Promise<T> {
  stampsPaused++;
  try {
    return await fn();
  } finally {
    stampsPaused--;
  }
}

export interface InstallOptions {
  /** Which install this database speaks for. Defaults to deviceIdentity(). */
  deviceId?: () => string;
  tables?: readonly SyncTableName[];
}

/**
 * Tables whose primary key is a compound of two columns. A row in one of them
 * has no single id to address, so it cannot ride the live channel; its
 * changes travel with the next full snapshot instead.
 */
const JUNCTION_TABLES = new Set<string>(["noteTags", "cardTags"]);

// ─── Local change notifications (the live path) ──────────────────
//
// A write on this device must reach the linked peer NOW, not at the next full
// snapshot. installSyncHooks() reports every local write here and the
// transport (device-sync-manager) subscribes and pushes the row over the open
// channel.
//
// Echo protection: withStampsPaused() is held for the whole time an incoming
// payload is applied, so a row that ARRIVED from the peer is never sent back
// to it. Without that guard the two devices would trade the same row forever.

export interface LocalChange {
  kind: "upsert" | "remove";
  table: SyncTableName;
  /** The row's primary key, as a string. */
  key: string;
  /** The written row, for an upsert. */
  record?: Record<string, unknown>;
}

type LocalChangeListener = (change: LocalChange) => void;

const localChangeListeners = new Set<LocalChangeListener>();

/** Subscribe to local writes. Returns an unsubscribe function. */
export function onLocalChange(listener: LocalChangeListener): () => void {
  localChangeListeners.add(listener);
  return () => {
    localChangeListeners.delete(listener);
  };
}

function notifyLocalChange(change: LocalChange): void {
  for (const listener of localChangeListeners) {
    try {
      listener(change);
    } catch (err) {
      console.error("sync: local change listener failed:", err);
    }
  }
}

export function installSyncHooks(database: Dexie, options: InstallOptions = {}): void {
  const id = options.deviceId ?? (() => deviceIdentity().id);
  for (const name of options.tables ?? SYNC_TABLES) {
    const table = database.table(name);
    const addressable = !JUNCTION_TABLES.has(name);
    table.hook("creating", (primKey: IndexableType, obj: SyncMeta) => {
      if (stampsPaused > 0) return;
      const stamps = nextStamps(obj, id(), new Date());
      Object.assign(obj as object, stamps);
      if (!addressable) return;
      notifyLocalChange({
        kind: "upsert",
        table: name,
        key: String(primKey),
        record: { ...(obj as object), ...stamps } as Record<string, unknown>,
      });
    });
    table.hook("updating", (mods: object, primKey: IndexableType, obj: SyncMeta) => {
      if (stampsPaused > 0) return undefined;
      const stamps = nextStamps(obj, id(), new Date());
      if (addressable) {
        // The record after the write: the row as it was, plus the change, plus
        // the fresh stamps. The peer needs the whole row, not the diff.
        const next = { ...(obj as object), ...mods, ...stamps };
        notifyLocalChange({
          kind: "upsert",
          table: name,
          key: String(primKey),
          record: next as Record<string, unknown>,
        });
      }
      return stamps;
    });
    table.hook("deleting", (primKey: IndexableType) => {
      if (stampsPaused > 0) return;
      if (!addressable) return;
      notifyLocalChange({ kind: "remove", table: name, key: String(primKey) });
    });
  }
}

// ─── The conflict rule (pure) ────────────────────────────────────
export type MergeAction = "insert" | "replace" | "delete" | "keep" | "skip" | "none";
export type MergeReason =
  | "new-row"
  | "remote-newer"
  | "local-newer"
  | "identical"
  | "tombstone"
  | "edited-since-delete"
  | "created-after-delete"
  | "no-remote-row"
  | "already-deleted";

export interface MergeDecision {
  action: MergeAction;
  reason: MergeReason;
}

export interface ResolveInput {
  local?: SyncMetaLike;
  remote?: SyncMetaLike;
  /** A tombstone for this row, if the other device reports one. */
  tombstone?: Pick<TombstoneRec, "deletedAt" | "deviceId"> | null;
  /**
   * The local row's `createdAt`. Supplied only by callers that can read it
   * cheaply; the rule above is skipped when it is absent.
   */
  localCreatedAt?: number | null;
}

/**
 * Last-write-wins per row, with three rules that matter:
 *
 *  1. A tombstone deletes — unless the local row was MODIFIED after the
 *     delete. Then the local edit wins ("edited-since-delete"): deleting work
 *     someone did on another device is the one outcome a study app must never
 *     produce silently, so an edit resurrects the row and the caller reports
 *     it rather than hiding it.
 *  2. Equal timestamps fall back to the higher `rev`, then to the device id —
 *     both devices compute the same winner, so a merge never ping-pongs.
 *  3. A missing `updatedAt` reads as oldest, which is how pre-sync rows behave.
 */
export function resolveRow({ local, remote, tombstone, localCreatedAt }: ResolveInput): MergeDecision {
  const localExists = local != null;
  if (!localExists && !remote) {
    return { action: "none", reason: tombstone ? "already-deleted" : "no-remote-row" };
  }

  if (tombstone) {
    if (!localExists) {
      // This device deleted the row. The only question is whether the incoming
      // row is newer than that delete, i.e. the other device edited it after
      // we deleted it. If so the edit resurrects it; otherwise the delete
      // wins. Answering "none" unconditionally is what resurrected a deck its
      // owner had already deleted.
      if (!remote) return { action: "none", reason: "already-deleted" };
      return tsOf(remote.updatedAt) > tombstone.deletedAt
        ? { action: "insert", reason: "remote-newer" }
        : { action: "none", reason: "already-deleted" };
    }
    if (tsOf(local!.updatedAt) > tombstone.deletedAt) {
      return { action: "keep", reason: "edited-since-delete" };
    }
    // A row CREATED after the delete is not the row that was deleted. Decks
    // deleted on one device and re-created — or restored from a file — on the
    // other share the old id, and the stale tombstone was reaching across and
    // deleting the new one on sync.
    if (localCreatedAt != null && (localCreatedAt as number) > tombstone.deletedAt) {
      return { action: "keep", reason: "created-after-delete" };
    }
    return { action: "delete", reason: "tombstone" };
  }

  if (!localExists) return { action: "insert", reason: "new-row" };
  if (!remote) return { action: "none", reason: "no-remote-row" };

  const localTs = tsOf(local!.updatedAt);
  const remoteTs = tsOf(remote.updatedAt);
  if (remoteTs > localTs) return { action: "replace", reason: "remote-newer" };
  if (localTs > remoteTs) return { action: "skip", reason: "local-newer" };

  const localRev = local!.rev ?? 0;
  const remoteRev = remote.rev ?? 0;
  if (remoteRev > localRev) return { action: "replace", reason: "remote-newer" };
  if (localRev > remoteRev) return { action: "skip", reason: "local-newer" };

  // Same timestamp and same revision: break the tie on device id so both
  // sides pick the same copy.
  const localBy = local!.lastDeviceId ?? "";
  const remoteBy = remote.lastDeviceId ?? "";
  if (remoteBy > localBy) return { action: "replace", reason: "remote-newer" };
  if (localBy > remoteBy) return { action: "skip", reason: "local-newer" };
  return { action: "skip", reason: "identical" };
}

// ─── Exchange payload ────────────────────────────────────────────

export interface SyncRow<T = Record<string, unknown>> {
  key: IndexableType;
  row: T & SyncMeta;
}

export interface SyncPayload {
  deviceId: string;
  /** Bookmark this payload was built from (ms epoch, 0 = full state). */
  since: number;
  builtAt: number;
  rows: Partial<Record<SyncTableName, SyncRow[]>>;
  tombstones: TombstoneRec[];
  /** Tables whose binary payload was deliberately left out. */
  mediaOmitted: SyncTableName[];
  /**
   * The scope the sender covers: "full", or the subject id for a scoped
   * bundle. The receiver mirrors (deletes what is absent) only inside this
   * scope. Absent on older payloads, which are read as a plain merge —
   * a missing scope must never be read as licence to delete.
   */
  scope?: "full" | string;
}

/** Rows and tombstones changed after `sinceMs` — the export half of a sync. */
export async function collectSince(
  database: Dexie,
  sinceMs: number,
  opts: { includeMedia?: boolean } = {}
): Promise<SyncPayload> {
  const rows: Partial<Record<SyncTableName, SyncRow[]>> = {};
  const mediaOmitted: SyncTableName[] = [];

  for (const name of SYNC_TABLES) {
    if (!opts.includeMedia && MEDIA_TABLES.includes(name)) {
      mediaOmitted.push(name);
      continue;
    }
    const table = database.table(name);
    const collected: SyncRow[] = [];
    // One pass that yields the row AND its primary key — including compound
    // keys on the tag-junction tables, which are not `row.id`.
    await table.toCollection().each((row: SyncMeta & Record<string, unknown>, cursor: { primaryKey: IndexableType }) => {
      if (tsOf(row.updatedAt) > sinceMs) collected.push({ key: cursor.primaryKey, row });
    });
    if (collected.length > 0) rows[name] = collected;
  }

  const tombstones = (await database
    .table("tombstones")
    .where("deletedAt")
    .above(sinceMs)
    .toArray()) as TombstoneRec[];

  const identity = deviceIdentity();
  return { deviceId: identity.id, since: sinceMs, builtAt: Date.now(), rows, tombstones, mediaOmitted };
}

// ─── Deletions ──────────────────────────────────────────────────

/** Printable form of a row key — arrays for the tag-junction tables. */
export function entityIdOf(key: IndexableType): string {
  return Array.isArray(key) ? key.map((k) => String(k)).join("|") : String(key);
}

/**
 * Delete rows and record their tombstones in ONE transaction.
 *
 * Every delete goes through here, because a deletion is the only operation that
 * destroys the information a peer needs to agree with us. The tombstone is
 * written before the rows go: a crash between the two then leaves a tombstone
 * for a row that still exists (a peer just deletes it) rather than a vanished
 * row with no trace (a peer resurrects it forever).
 */
export async function deleteRowsWithTombstones(
  database: Dexie,
  table: SyncTableName,
  keys: readonly IndexableType[],
  deviceId: string = deviceIdentity().id
): Promise<number> {
  if (keys.length === 0) return 0;
  const target = database.table(table);
  const record = database.table("tombstones");
  const deletedAt = Date.now();
  const list = [...keys];
  return database.transaction("rw", [target, record], async (): Promise<number> => {
    const rows = (await target.bulkGet(list)) as (SyncMeta | undefined)[];
    const tombstones: TombstoneRec[] = list.map((key, i) => {
      const entityId = entityIdOf(key);
      return {
        id: `${table}:${entityId}`,
        table,
        entityId,
        key,
        deletedAt,
        rev: rows[i]?.rev ?? 0,
        deviceId,
      };
    });
    await record.bulkPut(tombstones);
    await target.bulkDelete(list); // returns void by Dexie's typings
    return list.length;
  });
}

export interface MergeReport {
  inserted: number;
  replaced: number;
  deleted: number;
  /** Rows an edit rescued from a stale delete — worth surfacing, not hiding. */
  keptOverTombstone: number;
  skipped: number;
  perTable: Partial<Record<SyncTableName, number>>;
  /**
   * Rows owned by the remote device that this device has no table for, or
   * records that failed to apply. Never silent.
   */
  errors: string[];
}

/** A zeroed merge report. Exported so transports can compose their own. */
export const emptyReport = (): MergeReport => ({
  inserted: 0,
  replaced: 0,
  deleted: 0,
  keptOverTombstone: 0,
  skipped: 0,
  perTable: {},
  errors: [],
});

const syncWriteQueues = new WeakMap<Dexie, Promise<void>>();

/**
 * Serialize sync mutations per database instance so overlapping WebRTC
 * snapshots/deltas and BroadcastChannel updates cannot interleave reads and
 * clobber newer writes.
 */
export async function enqueueSyncWrite<T>(database: Dexie, fn: () => Promise<T>): Promise<T> {
  const prev = syncWriteQueues.get(database) ?? Promise.resolve();
  let result!: T;
  const next = prev
    .catch(() => {})
    .then(async () => {
      result = await fn();
    });
  syncWriteQueues.set(database, next);
  try {
    await next;
    return result;
  } finally {
    if (syncWriteQueues.get(database) === next) {
      syncWriteQueues.delete(database);
    }
  }
}

/**
 * Delete flashcards and their dependent rows (cardTags, reviewLogs, cardImages)
 * while writing tombstones for each, assuming the caller already holds stampsPaused.
 */
async function removeCardsWithTombstonesUnlocked(
  txOrDb: { table(tableName: string): Table },
  cardRows: readonly { id: string; rev?: number | null }[],
  deviceId: string
): Promise<number> {
  if (cardRows.length === 0) return 0;
  const cardIds = cardRows.map((c) => c.id);
  const deletedAt = Date.now();

  const [tagLinks, logRows, imgRows] = await Promise.all([
    txOrDb.table("cardTags").where("cardId").anyOf(cardIds).toArray() as Promise<{
      cardId: string;
      tagId: string;
      rev?: number | null;
    }[]>,
    txOrDb.table("reviewLogs").where("flashcardId").anyOf(cardIds).toArray() as Promise<{
      id: string;
      rev?: number | null;
    }[]>,
    txOrDb.table("cardImages").where("cardId").anyOf(cardIds).toArray() as Promise<{
      id: string;
      rev?: number | null;
    }[]>,
  ]);

  const tombstones: TombstoneRec[] = [];
  for (const c of cardRows) {
    tombstones.push({
      id: `flashcards:${c.id}`,
      table: "flashcards",
      entityId: c.id,
      key: c.id,
      deletedAt,
      rev: c.rev ?? 0,
      deviceId,
    });
  }
  for (const link of tagLinks) {
    const key: [string, string] = [link.cardId, link.tagId];
    const entityId = entityIdOf(key);
    tombstones.push({
      id: `cardTags:${entityId}`,
      table: "cardTags",
      entityId,
      key,
      deletedAt,
      rev: link.rev ?? 0,
      deviceId,
    });
  }
  for (const log of logRows) {
    tombstones.push({
      id: `reviewLogs:${log.id}`,
      table: "reviewLogs",
      entityId: log.id,
      key: log.id,
      deletedAt,
      rev: log.rev ?? 0,
      deviceId,
    });
  }
  for (const img of imgRows) {
    tombstones.push({
      id: `cardImages:${img.id}`,
      table: "cardImages",
      entityId: img.id,
      key: img.id,
      deletedAt,
      rev: img.rev ?? 0,
      deviceId,
    });
  }

  await txOrDb.table("tombstones").bulkPut(tombstones);
  if (tagLinks.length > 0) {
    await txOrDb.table("cardTags").bulkDelete(tagLinks.map((l) => [l.cardId, l.tagId]));
  }
  if (logRows.length > 0) {
    await txOrDb.table("reviewLogs").bulkDelete(logRows.map((l) => l.id));
  }
  if (imgRows.length > 0) {
    await txOrDb.table("cardImages").bulkDelete(imgRows.map((i) => i.id));
  }
  await txOrDb.table("flashcards").bulkDelete(cardIds);
  return cardIds.length;
}

/**
 * Schema v18 data repair:
 * 1. Revive any date fields persisted as ISO strings by pre-fix sync/imports
 *    back into Date objects so IndexedDB index queries match JS scans.
 * 2. Remove orphaned flashcards whose owning deck/topic/subject was deleted
 *    elsewhere (recording tombstones so peers converge), while keeping cards
 *    whose foreign keys are null or still present.
 */
export async function upgradeV18DataRepair(
  tx: Transaction,
  deviceId: string = deviceIdentity().id
): Promise<{ revivedRows: number; removedOrphans: number }> {
  return withStampsPaused(async () => {
    let revivedRows = 0;

    for (const tableName of SYNC_TABLES) {
      const table = tx.table(tableName);
      const changedRows: Record<string, unknown>[] = [];
      await table.toCollection().each((row: Record<string, unknown>) => {
        if (reviveDatesInPlace(row)) {
          changedRows.push(row);
        }
      });
      if (changedRows.length > 0) {
        await table.bulkPut(changedRows);
        revivedRows += changedRows.length;
      }
    }

    const [bundles, topics, subjects, flashcards] = await Promise.all([
      tx.table("bundles").toArray() as Promise<{ id: string }[]>,
      tx.table("topics").toArray() as Promise<{ id: string }[]>,
      tx.table("subjects").toArray() as Promise<{ id: string }[]>,
      tx.table("flashcards").toArray() as Promise<{
        id: string;
        bundleId?: string | null;
        topicId?: string | null;
        subjectId?: string | null;
        rev?: number | null;
      }[]>,
    ]);

    const validBundleIds = new Set(bundles.map((b) => b.id));
    const validTopicIds = new Set(topics.map((t) => t.id));
    const validSubjectIds = new Set(subjects.map((s) => s.id));

    const orphans = flashcards.filter((c) => {
      if (typeof c.bundleId === "string" && c.bundleId.length > 0) {
        return !validBundleIds.has(c.bundleId);
      }
      if (typeof c.topicId === "string" && c.topicId.length > 0) {
        return !validTopicIds.has(c.topicId);
      }
      if (typeof c.subjectId === "string" && c.subjectId.length > 0) {
        return !validSubjectIds.has(c.subjectId);
      }
      return false;
    });

    const removedOrphans = await removeCardsWithTombstonesUnlocked(tx, orphans, deviceId);
    return { revivedRows, removedOrphans };
  });
}

/**
 * Internal merge step without acquiring the per-DB queue lock (used by
 * callers such as applyMirror that already hold enqueueSyncWrite).
 */
export async function applySyncPayloadUnlocked(
  database: Dexie,
  payload: SyncPayload
): Promise<MergeReport> {
  const report = emptyReport();
  const bump = (name: SyncTableName) => {
    report.perTable[name] = (report.perTable[name] ?? 0) + 1;
  };
  const tombKey = (tableName: string, key: IndexableType) => `${tableName}:${entityIdOf(key)}`;

  await withStampsPaused(async () => {
    // This device's own tombstones, so an incoming row for something we deleted
    // is checked against that delete. Without this lookup the row arrived, found
    // no local copy, and was inserted — undoing the deletion on the device that
    // made it, while the tombstone itself still propagated the other way.
    const localTombstones = new Map<string, Pick<TombstoneRec, "deletedAt" | "deviceId">>();
    for (const stone of (await database.table("tombstones").toArray()) as TombstoneRec[]) {
      localTombstones.set(tombKey(stone.table, stone.key), {
        deletedAt: stone.deletedAt,
        deviceId: stone.deviceId,
      });
    }

    const deletedBundleIds = new Set<string>();
    const deletedTopicIds = new Set<string>();

    // 1. Deletions.
    for (const tombstone of payload.tombstones) {
      if (!isSyncTable(tombstone.table)) {
        report.errors.push(`tombstone for unknown table ${tombstone.table}`);
        continue;
      }
      const table = database.table(tombstone.table);
      const keyId = tombKey(tombstone.table, tombstone.key);
      try {
        const local = (await table.get(tombstone.key)) as SyncMeta | undefined;
        const decision = resolveRow({
          local,
          tombstone,
          localCreatedAt: createdAtOf(local),
        });
        if (decision.action === "delete") {
          await database.table("tombstones").put(tombstone);
          await table.delete(tombstone.key);
          localTombstones.set(keyId, {
            deletedAt: tombstone.deletedAt,
            deviceId: tombstone.deviceId,
          });
          if (tombstone.table === "bundles") deletedBundleIds.add(String(tombstone.key));
          else if (tombstone.table === "topics") deletedTopicIds.add(String(tombstone.key));
          report.deleted++;
          bump(tombstone.table);
        } else if (decision.action === "keep") {
          report.keptOverTombstone++;
        } else if (decision.action === "none" && decision.reason === "already-deleted") {
          const existing = localTombstones.get(keyId);
          if (!existing || tombstone.deletedAt > existing.deletedAt) {
            await database.table("tombstones").put(tombstone);
            localTombstones.set(keyId, {
              deletedAt: tombstone.deletedAt,
              deviceId: tombstone.deviceId,
            });
          }
          if (tombstone.table === "bundles") deletedBundleIds.add(String(tombstone.key));
          else if (tombstone.table === "topics") deletedTopicIds.add(String(tombstone.key));
        }
      } catch (err) {
        report.errors.push(`delete ${tombstone.table}:${tombstone.entityId} — ${String(err)}`);
      }
    }

    // 2. Rows (applied in dependency order: subjects -> topics -> ... -> bundles -> flashcards).
    const orderedTables: string[] = [
      ...SYNC_TABLES.filter((t) => payload.rows[t] !== undefined),
      ...Object.keys(payload.rows).filter((t) => !isSyncTable(t)),
    ];
    for (const rawName of orderedTables) {
      if (!isSyncTable(rawName)) {
        report.errors.push(`rows for unknown table ${rawName}`);
        continue;
      }
      const name = rawName;
      const entries = payload.rows[name] ?? [];
      const table = database.table(name);
      for (const entry of entries) {
        try {
          const local = (await table.get(entry.key)) as SyncMeta | undefined;
          // Reject incoming orphan flashcards whose parent bundle/topic was
          // tombstoned after/at the card's last edit and is absent locally.
          if (name === "flashcards" && !local) {
            const rowObj = entry.row as { bundleId?: unknown; topicId?: unknown };
            const rowTs = tsOf(entry.row.updatedAt);
            if (typeof rowObj.bundleId === "string" && rowObj.bundleId) {
              const parentStone = localTombstones.get(`bundles:${rowObj.bundleId}`);
              if (
                parentStone &&
                rowTs <= parentStone.deletedAt &&
                !(await database.table("bundles").get(rowObj.bundleId))
              ) {
                report.skipped++;
                bump(name);
                continue;
              }
            } else if (typeof rowObj.topicId === "string" && rowObj.topicId) {
              const parentStone = localTombstones.get(`topics:${rowObj.topicId}`);
              if (
                parentStone &&
                rowTs <= parentStone.deletedAt &&
                !(await database.table("topics").get(rowObj.topicId))
              ) {
                report.skipped++;
                bump(name);
                continue;
              }
            }
          }
          // Pass the local tombstone: a row we deleted must not come back just
          // because the other device still has it.
          const decision = resolveRow({
            local,
            remote: entry.row,
            tombstone: local ? undefined : localTombstones.get(tombKey(name, entry.key)),
            localCreatedAt: createdAtOf(local),
          });
          if (decision.action === "insert" || decision.action === "replace") {
            await table.put(reviveRowDates(entry.row));
            if (decision.action === "insert") report.inserted++;
            else report.replaced++;
            bump(name);
          } else {
            // A skip is still an outcome for this table: the row is present and
            // the local copy won. Not counting it made a transfer that had
            // correctly delivered a subject report zero subjects for it.
            report.skipped++;
            bump(name);
          }
        } catch (err) {
          report.errors.push(`put ${name} — ${String(err)}`);
        }
      }
    }

    // 3. Cascade cleanup: if a bundle or topic tombstone deleted a parent, ensure
    //    no child flashcards are stranded locally (e.g. missing per-card tombstones).
    if (deletedBundleIds.size > 0 || deletedTopicIds.size > 0) {
      const orphanMap = new Map<string, { id: string; rev?: number | null }>();
      for (const bundleId of deletedBundleIds) {
        if (await database.table("bundles").get(bundleId)) continue;
        const cards = (await database
          .table("flashcards")
          .where("bundleId")
          .equals(bundleId)
          .toArray()) as { id: string; rev?: number | null }[];
        for (const c of cards) orphanMap.set(c.id, c);
      }
      for (const topicId of deletedTopicIds) {
        if (await database.table("topics").get(topicId)) continue;
        const cards = (await database
          .table("flashcards")
          .where("topicId")
          .equals(topicId)
          .toArray()) as { id: string; bundleId?: string | null; rev?: number | null }[];
        for (const c of cards) {
          if (!c.bundleId) orphanMap.set(c.id, c);
        }
      }
      if (orphanMap.size > 0) {
        const orphanDeleted = await removeCardsWithTombstonesUnlocked(
          database,
          Array.from(orphanMap.values()),
          deviceIdentity().id
        );
        report.deleted += orphanDeleted;
        if (orphanDeleted > 0) {
          report.perTable.flashcards = (report.perTable.flashcards ?? 0) + orphanDeleted;
        }
      }
    }
  });

  return report;
}

/** Apply a payload to this database. Tombstones first, so a delete that lost
 *  a race to a local edit still gets the chance to be rejected by resolveRow.
 *
 *  There is no authority flag any more: two paired devices are equal peers, so
 *  a delete travels in both directions and resolveRow alone decides whether it
 *  sticks (a local edit newer than the delete wins, which is the protection
 *  that matters). */
export async function applySyncPayload(
  database: Dexie,
  payload: SyncPayload
): Promise<MergeReport> {
  return enqueueSyncWrite(database, () => applySyncPayloadUnlocked(database, payload));
}

// ─── Bundle codec (the file transport we already have) ───────────
// A transport-agnostic payload as JSON. Dates serialize to ISO strings, which
// tsOf() reads back; keys are JSON-safe for single-column tables, and junction
// tables are exported only when they carry a compound key of primitives.

export function encodeBundle(payload: SyncPayload): string {
  return JSON.stringify({ ...payload, format: "openstudy-sync", version: 1 }, null, 0);
}

export interface DecodeResult {
  ok: boolean;
  payload?: SyncPayload;
  error?: string;
}

export function decodeBundle(json: string): DecodeResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: "Not valid JSON" };
  }
  const p = parsed as Partial<SyncPayload> & { format?: string };
  if (!p || p.format !== "openstudy-sync") {
    return { ok: false, error: "Not a Ruvren sync bundle" };
  }
  if (typeof p.deviceId !== "string" || typeof p.rows !== "object" || p.rows === null) {
    return { ok: false, error: "Bundle is missing its device or payload" };
  }
  return {
    ok: true,
    payload: {
      deviceId: p.deviceId,
      since: typeof p.since === "number" ? p.since : 0,
      builtAt: typeof p.builtAt === "number" ? p.builtAt : Date.now(),
      rows: p.rows,
      tombstones: Array.isArray(p.tombstones) ? p.tombstones : [],
      mediaOmitted: Array.isArray(p.mediaOmitted) ? p.mediaOmitted : [],
      // Scope MUST survive the round trip. Dropping it made a one-subject
      // transfer look like a full one, and mirroring a full scope against a
      // subject payload deletes everything that subject did not contain.
      ...(typeof p.scope === "string" && p.scope ? { scope: p.scope } : {}),
    },
  };
}

/** Tables helper used by callers that need typed access. */
export type SyncTable = Table<Record<string, unknown>, IndexableType>;
