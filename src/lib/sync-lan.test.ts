import { describe, it, expect, beforeEach } from "vitest";
import {
  getPairedDevices,
  addPairedDevice,
  updatePairedDevice,
  removePairedDevice,
  getLastSyncTimestamp,
  setLastSyncTimestamp,
  resolveSyncState,
} from "./sync-lan";

describe("sync-lan engine", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("seeds the registry with this device and nothing that outranks it", () => {
    const initial = getPairedDevices();
    expect(initial.length).toBe(1);
    // No role field any more: devices are equal peers.
    expect("role" in initial[0]).toBe(false);
  });

  it("manages the paired device registry correctly", () => {
    const newDevice = {
      id: "tablet-test-id",
      name: "iPad Air",
      pairedAt: Date.now(),
      lastSyncAt: Date.now(),
      status: "synced" as const,
    };

    addPairedDevice(newDevice);
    expect(getPairedDevices().some((d) => d.id === "tablet-test-id")).toBe(true);

    updatePairedDevice("tablet-test-id", { status: "offline" });
    expect(getPairedDevices().find((d) => d.id === "tablet-test-id")?.status).toBe("offline");

    removePairedDevice("tablet-test-id");
    expect(getPairedDevices().some((d) => d.id === "tablet-test-id")).toBe(false);
  });

  it("tracks the last sync timestamp", () => {
    expect(getLastSyncTimestamp()).toBe(0);
    const now = Date.now();
    setLastSyncTimestamp(now);
    expect(getLastSyncTimestamp()).toBe(now);
  });
});

describe("resolveSyncState", () => {
  it("says synced only when another device actually answered", () => {
    expect(resolveSyncState({ success: true, reached: true })).toBe("synced");
  });

  it("says idle — not synced — when a clean run reached nobody", () => {
    // This is the regression. It used to report "synced" here, which is what
    // painted a green dot on a device that had never spoken to another one.
    expect(resolveSyncState({ success: true, reached: false })).toBe("idle");
  });

  it("reports an error when the attempt failed, whatever was reached", () => {
    expect(resolveSyncState({ success: false, reached: false })).toBe("error");
    expect(resolveSyncState({ success: false, reached: true })).toBe("error");
  });

  it("never reports synced for any other combination", () => {
    for (const success of [true, false]) {
      for (const reached of [true, false]) {
        const state = resolveSyncState({ success, reached });
        if (state === "synced") {
          expect({ success, reached }).toEqual({ success: true, reached: true });
        }
      }
    }
  });
});
