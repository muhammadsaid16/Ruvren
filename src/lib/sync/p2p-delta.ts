// ─── Background delta sync ───────────────────────────────────
//
// The manual transfer moves a bundle and is over. Background sync instead
// ships what CHANGED since a bookmark, which is what makes review state
// travel: reviewing 12 cards on the phone produces 12 review logs and a
// bookmark move, not a library rewrite.
//
// Two kinds of change travel, and they are treated differently on purpose:
//
//   reviews   FSRS review logs. Immutable events. A review that happened on
//             the phone is a fact, not an opinion, so it is always merged
//             and never blocked on a question. Reviewing on two devices is
//             the normal case, not a conflict.
//
//   content   Edits to cards, notes, decks, subjects and deletions. These are
//             opinions about the same row, so in "auto" mode the Main
//             Authority wins and the replica defers, and in "ask" mode the
//             user is shown what arrived before it lands.
//
// Nothing here deletes. A delta carries tombstones so deletions propagate,
// but a device never removes a row simply because the delta did not mention
// it — that is the mirror behaviour from the manual flow, and it is wrong
// for a background stream that may be an hour out of date.

import type { Dexie } from "dexie";
import {
  MEDIA_TABLES,
  SYNC_TABLES,
  applySyncPayload,
  collectSince,
  decodeBundle,
  deviceIdentity,
  encodeBundle,
  type MergeReport,
  type SyncPayload,
  type SyncRow,
  type SyncTableName,
} from "@/lib/sync";

/** Tables whose rows are review history: merged unconditionally. */
const REVIEW_TABLES: ReadonlySet<string> = new Set(["reviewLogs", "studySessions"]);

/**
 * Tables that carry library CONTENT. Their rows are what the Main/Secondary
 * hierarchy arbitrates.
 */
const CONTENT_TABLES: readonly SyncTableName[] = [
  "subjects",
  "topics",
  "resources",
  "notes",
  "tags",
  "noteTags",
  "cardTags",
  "bundles",
  "flashcards",
  "goals",
  "milestones",
  "pomoPresets",
  "exams",
  "examQuestions",
  "tasks",
];

export interface DeltaSummary {
  reviews: number;
  content: number;
  deletions: number;
  /** True when nothing but review history and deletes arrived. */
  reviewsOnly: boolean;
  /** Nothing worth telling the user about. */
  empty: boolean;
}

/** What a delta carries, split into the two kinds of change. */
export function classifyDelta(payload: SyncPayload): DeltaSummary {
  let reviews = 0;
  let content = 0;
  for (const [table, entries] of Object.entries(payload.rows ?? {}) as [SyncTableName, SyncRow[]][]) {
    const n = entries?.length ?? 0;
    if (n === 0) continue;
    if (REVIEW_TABLES.has(table)) reviews += n;
    else if ((CONTENT_TABLES as string[]).includes(table)) content += n;
  }
  const deletions = payload.tombstones?.length ?? 0;
  return {
    reviews,
    content,
    deletions,
    // A delete is a content decision, so it belongs in the content bucket
    // for the purpose of deciding whether to interrupt the user.
    reviewsOnly: content === 0 && deletions === 0,
    empty: reviews === 0 && content === 0 && deletions === 0,
  };
}

/**
 * The delta this device owes the other: everything stamped after `sinceMs`,
 * plus the tombstones raised after it.
 */
export async function collectDelta(database: Dexie, sinceMs: number): Promise<SyncPayload> {
  return collectSince(database, sinceMs);
}

/** The delta string that goes on the wire. */
export async function encodeDelta(database: Dexie, sinceMs: number): Promise<string> {
  return encodeBundle(await collectDelta(database, sinceMs));
}

export function decodeDelta(json: string): SyncPayload | null {
  const decoded = decodeBundle(json);
  return decoded.ok && decoded.payload ? decoded.payload : null;
}

export interface ApplyDeltaOptions {
  /**
   * When false, content rows and deletes are ignored and only review history
   * is merged. This is the "Keep Current Device Version" answer.
   */
  includeContent: boolean;
}

/**
 * Merge a delta.
 *
 * With `includeContent` the whole payload merges through the standard
 * last-write-wins path. Without it, a payload narrowed to review tables and
 * their tombstones-free content is merged instead, so a declined content
 * change cannot half-apply.
 */
export async function applyDelta(
  database: Dexie,
  payload: SyncPayload,
  { includeContent }: ApplyDeltaOptions
): Promise<MergeReport> {
  if (includeContent) {
    return applySyncPayload(database, payload);
  }
  // Reviews only: strip everything the user declined.
  const reviewsOnly: SyncPayload = {
    ...payload,
    rows: Object.fromEntries(
      Object.entries(payload.rows ?? {}).filter(([table]) => REVIEW_TABLES.has(table))
    ),
    // Deletes are content decisions; declining them must not delete.
    tombstones: [],
    deviceId: payload.deviceId || deviceIdentity().id,
  };
  return applySyncPayload(database, reviewsOnly);
}

/**
 * How many review rows a payload carries — the number the toast shows
 * ("Synced 12 card reviews from …").
 */
export function countReviews(payload: SyncPayload): number {
  return (payload.rows?.reviewLogs?.length ?? 0) + (payload.rows?.studySessions?.length ?? 0);
}

export function countContent(payload: SyncPayload): number {
  let n = 0;
  for (const table of CONTENT_TABLES) {
    n += payload.rows?.[table]?.length ?? 0;
  }
  return n;
}

/** Media is never carried in a delta; say so rather than implying it was. */
export function omittedMedia(payload: SyncPayload): string[] {
  return payload.mediaOmitted ?? [...MEDIA_TABLES];
}

export { SYNC_TABLES };