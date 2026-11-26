"use client";

// ─── Same-browser tab synchronization (Study OS §19) ─────────────
//
// One user, one library, many screens. Every device is an EQUAL PEER: there is
// no main device, no sync authority and no replica. A paired device holds the
// same library and the same merge rules, so either side may create, edit or
// delete and the change lands on the other.
//
// Cross-device transport lives in lib/sync/device-sync-manager.ts (WebRTC over
// a pairing code). This module covers what is left at this layer:
//   • windows and tabs of the SAME browser, kept in step over BroadcastChannel;
//   • the local device registry and the sync bookmark;
//   • the honest status rule (see resolveSyncState).

import { applySyncChanges, collectSyncChanges } from "@/lib/db";
import { hasLocalStorage } from "@/lib/storage-keys";
import { deviceIdentity } from "@/lib/sync";

/**
 * "idle" is not a failure. It is the honest answer when no other device is
 * linked: a single device has nothing to exchange, and reporting that as
 * "Synced / all data up to date" was a lie the UI told on every page load.
 */
export type DeviceSyncState = "synced" | "syncing" | "offline" | "error" | "idle";

export interface PairedDevice {
  id: string;
  name: string;
  pairedAt: number;
  lastSyncAt: number;
  status: "synced" | "syncing" | "offline";
  ipAddress?: string | null;
}

const PAIRED_DEVICES_KEY = "openstudy_paired_devices";
const LAST_SYNC_KEY = "openstudy_last_lan_sync";
const CHANNEL_NAME = "openstudy_lan_sync_channel";

// ─── Sync bookmark ───────────────────────────────────────────────

export function getLastSyncTimestamp(): number {
  if (!hasLocalStorage()) return 0;
  const val = localStorage.getItem(LAST_SYNC_KEY);
  if (!val) return 0;
  const ts = parseInt(val, 10);
  return Number.isFinite(ts) ? ts : 0;
}

export function setLastSyncTimestamp(ts: number): void {
  if (!hasLocalStorage()) return;
  localStorage.setItem(LAST_SYNC_KEY, String(ts));
}

// ─── Local device registry ───────────────────────────────────────

export function getPairedDevices(): PairedDevice[] {
  if (!hasLocalStorage()) return [];
  try {
    const raw = localStorage.getItem(PAIRED_DEVICES_KEY);
    if (!raw) {
      // Seed the list with this device so the UI always has one row.
      const self = deviceIdentity();
      return [
        {
          id: self.id,
          name: self.name,
          pairedAt: self.createdAt,
          lastSyncAt: Date.now(),
          status: "synced",
        },
      ];
    }
    // Entries written by older builds may still carry a `role` field. It is
    // ignored: roles no longer exist.
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function savePairedDevices(devices: PairedDevice[]): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(PAIRED_DEVICES_KEY, JSON.stringify(devices));
  } catch {
    /* ignore */
  }
}

export function addPairedDevice(device: PairedDevice): void {
  const current = getPairedDevices().filter((d) => d.id !== device.id);
  current.push(device);
  savePairedDevices(current);
}

export function removePairedDevice(id: string): void {
  const current = getPairedDevices().filter((d) => d.id !== id);
  savePairedDevices(current);
}

export function updatePairedDevice(id: string, patch: Partial<PairedDevice>): void {
  const current = getPairedDevices().map((d) => (d.id === id ? { ...d, ...patch } : d));
  savePairedDevices(current);
}

// ─── Realtime BroadcastChannel (sub-100ms tab/window sync) ───────

let broadcastChannel: BroadcastChannel | null = null;

// Per-context (per tab/window) sender id. deviceIdentity() is persisted in
// localStorage, so EVERY tab of the same browser profile shares it — filtering
// messages by it silently drops the same-profile tab<->tab sync this channel
// exists for. BroadcastChannel already never delivers a message to its own
// context, so we filter only our own echoes via this per-load id.
const channelSenderId =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) return null;
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    broadcastChannel.onmessage = (event) => {
      const data = event.data;
      if (!data || data.senderId === channelSenderId) return;

      if (data.type === "PAYLOAD_BROADCAST" && data.payload) {
        // Incorporate remote changes immediately. Only sign off the bookmark
        // when the merge was clean — failed rows must stay eligible for retry.
        void applySyncChanges(data.payload).then((r) => {
          if (!r.errors || r.errors.length === 0) setLastSyncTimestamp(Date.now());
        });
      } else if (data.type === "REQUEST_FULL_SYNC") {
        // Any tab answers with what it holds: no tab outranks another, so
        // every one of them is a valid source of the full library.
        void collectSyncChanges(0).then((payload) => {
          notifyChannel({
            type: "PAYLOAD_BROADCAST",
            deviceId: deviceIdentity().id,
            payload,
          });
        });
      }
    };
  }
  return broadcastChannel;
}

function notifyChannel(msg: Record<string, unknown>): void {
  try {
    const ch = getBroadcastChannel();
    ch?.postMessage({ ...msg, senderId: channelSenderId });
  } catch {
    /* ignore */
  }
}

// ─── Tab synchronization ─────────────────────────────────────────

let isSyncing = false;

export interface TabSyncReport {
  success: boolean;
  inserted: number;
  replaced: number;
  deleted: number;
  error?: string;
}

/**
 * Push this tab's changes to every other tab/window of the same browser.
 *
 * Only local delivery is possible here, and BroadcastChannel has no
 * acknowledgement, so `success` means "the broadcast was published without
 * error" — never "another device answered". Cross-device reach is the P2P
 * manager's job and its state is what the UI reports.
 */
export async function syncOpenTabs(forceSince?: number): Promise<TabSyncReport> {
  if (isSyncing) {
    return { success: false, inserted: 0, replaced: 0, deleted: 0, error: "Sync already in progress" };
  }

  isSyncing = true;
  const self = deviceIdentity();
  const since = typeof forceSince === "number" ? forceSince : getLastSyncTimestamp();

  try {
    const syncStartedAt = Date.now();
    const payload = await collectSyncChanges(since);
    notifyChannel({ type: "PAYLOAD_BROADCAST", deviceId: self.id, payload });
    setLastSyncTimestamp(syncStartedAt);
    return { success: true, inserted: 0, replaced: 0, deleted: 0 };
  } catch (err) {
    return { success: false, inserted: 0, replaced: 0, deleted: 0, error: String(err) };
  } finally {
    isSyncing = false;
  }
}

// ─── Status rule ─────────────────────────────────────────────────

/**
 * Decide what the settings card shows.
 *
 * Kept pure and exported so the rule is testable on its own: collapsing
 * "nothing failed" and "someone answered" into one flag is how a lone device
 * ended up claiming "Synced / all data up to date".
 */
export function resolveSyncState(res: { success: boolean; reached: boolean }): DeviceSyncState {
  if (!res.success) return "error";
  // A clean run that reached nobody is "idle", not "synced".
  return res.reached ? "synced" : "idle";
}

// ─── Automatic tab sync loop ─────────────────────────────────────

/** Keep every open tab/window of this browser in step. */
export function startTabSync(): () => void {
  if (typeof window === "undefined") return () => {};

  getBroadcastChannel();

  const sync = () => {
    void syncOpenTabs();
  };

  // 1. Periodic background interval (every 20 seconds)
  const interval = setInterval(sync, 20000);

  // 2. Immediate sync on window focus & online event
  window.addEventListener("focus", sync);
  window.addEventListener("online", sync);

  // Initial sync
  void sync();

  return () => {
    clearInterval(interval);
    window.removeEventListener("focus", sync);
    window.removeEventListener("online", sync);
  };
}
