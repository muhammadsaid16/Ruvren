// ─── Peer sync copy ──────────────────────────────────────────────
//
// Two linked devices are equal peers, so the card speaks ONE sentence that is
// true for both. There are no `_main` / `_secondary` variants any more: a
// leftover variant, or a missing shared key, falls back to humanizeKey and
// renders a raw key like "Sync.LiveUnpair" straight into the UI — an ugly
// failure that no type checker catches, because TranslationKey allows any
// string.

import { describe, expect, it } from "vitest";
import { DICT } from "@/lib/i18n";

/** Every sync key the panel and the pairing card resolve. */
const SHARED_KEYS = [
  "liveUnpair",
  "liveUnpairConfirm",
  "liveNotPaired",
  "liveBadgeReady",
  "liveNow",
  "liveSyncing",
  "livePhase_connecting",
  "p2pCardDesc",
  "p2pCardDescUnpaired",
  "peerConnectedUnified",
  "peerConnectingUnified",
  "pairedPeerDefaultName",
  "lastSyncLabel",
  "unifiedPeer",
  "linkTitle",
  "linkActive",
  "linkInactive",
  "connectingPeerText",
  "peerOfflineHint",
  "linkedDeviceTitle",
  "linkedDeviceDesc",
  "linkedDeviceSelfHint",
  "linkedDeviceNone",
  "toastNotLinked",
  "toastUnlinked",
  "toastSyncSuccess",
  "statusTitle",
  "synced",
  "offline",
] as const;

const dict = DICT as Record<string, { en?: string; ar?: string } | undefined>;

describe("peer sync strings", () => {
  it("defines every shared key", () => {
    const missing = SHARED_KEYS.map((k) => `sync.${k}`).filter((k) => !dict[k]);
    expect(missing).toEqual([]);
  });

  it("gives every shared key Arabic as well as English", () => {
    const incomplete = SHARED_KEYS.map((k) => `sync.${k}`).filter((k) => {
      const entry = dict[k];
      return !entry?.en?.trim() || !entry?.ar?.trim();
    });
    expect(incomplete).toEqual([]);
  });

  it("keeps no role-suffixed key behind", () => {
    const stale = Object.keys(dict).filter(
      (k) => k.startsWith("sync.") && /_(main|secondary)$/.test(k)
    );
    expect(stale).toEqual([]);
  });

  it("never names a Main device or a Secondary device", () => {
    // The hierarchy is gone from the product, so it must be gone from the copy:
    // a sentence about "the Main device" teaches a model the UI no longer has.
    const forbidden = [/main device/i, /secondary/i, /authority/i, /replica/i, /الجهاز الرئيسي/, /الجهاز الثانوي/, /الجهاز الفرعي/];
    const offending = Object.entries(dict)
      .filter(([k]) => k.startsWith("sync."))
      .flatMap(([k, v]) =>
        forbidden
          .filter((re) => re.test(v?.en ?? "") || re.test(v?.ar ?? ""))
          .map((re) => `${k} (${re})`)
      );
    expect(offending).toEqual([]);
  });
});
