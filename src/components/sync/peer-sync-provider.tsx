"use client";

// ─── Real-Time Device Sync Provider ─────────────────────────────
//
// Mounts at the root of the app, connects to DeviceSyncManager,
// handles auto-pairing via ?pair=CODE links from phone camera QR scans,
// and publishes live sync state to all components.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { showToast } from "@/components/toast";
import { useT } from "@/lib/i18n";
import {
  DeviceSyncManager,
  type DeviceSyncState,
} from "@/lib/sync/device-sync-manager";
import { normalizePairingCode, isValidPairingCode } from "@/lib/sync/crockford";

export interface PeerSyncContextValue extends DeviceSyncState {
  isPaired: boolean;
  startSync(code: string, role?: "host" | "guest"): void;
  stopSync(): void;
  syncNow(): Promise<void>;
  broadcastUpsert(table: string, record: Record<string, unknown>): void;
  broadcastRemove(table: string, key: string): void;

  // Compatibility fields
  phase: "idle" | "connecting" | "sending" | "receiving" | "failed";
  ready: boolean;
  restart(): void;
}

const PeerSyncContext = createContext<PeerSyncContextValue | null>(null);

export function usePeerSync(): PeerSyncContextValue | null {
  return useContext(PeerSyncContext);
}

const SSR_INITIAL_STATE: DeviceSyncState = {
  status: "disconnected",
  role: "host",
  code: null,
  myPeerId: null,
  targetPeerId: null,
  connectedPeerName: null,
  lastSyncAt: null,
  error: null,
};

export function PeerSyncProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const manager = useMemo(() => DeviceSyncManager.getInstance(), []);
  const [syncState, setSyncState] = useState<DeviceSyncState>(SSR_INITIAL_STATE);

  useEffect(() => {
    const unsub = manager.subscribe((state) => {
      setSyncState(state);
    });
    return unsub;
  }, [manager]);

  // Handle ?pair=CODE URL parameter when scanned via mobile phone camera
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const pairCode = url.searchParams.get("pair");
      if (pairCode) {
        const norm = normalizePairingCode(pairCode);
        if (isValidPairingCode(norm)) {
          manager.startSync(norm, "guest");
          showToast(t("sync.liveVaultPaired"), "success");
          // Remove pair param from URL without reloading
          url.searchParams.delete("pair");
          window.history.replaceState({}, "", url.pathname + url.search);
        }
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [manager, t]);

  const startSync = useCallback(
    (code: string, role: "host" | "guest" = "host") => {
      manager.startSync(code, role);
    },
    [manager]
  );

  const stopSync = useCallback(() => {
    manager.stopSync();
  }, [manager]);

  const syncNow = useCallback(async () => {
    if (!syncState.code) return;
    // While the link is up, push a snapshot over it: re-dialling would drop a
    // working connection only to rebuild the same one.
    if (syncState.status === "connected") {
      try {
        await manager.requestFullSync();
      } catch {
        manager.startSync(syncState.code, syncState.role);
      }
      return;
    }
    manager.startSync(syncState.code, syncState.role);
  }, [manager, syncState.code, syncState.role, syncState.status]);

  const broadcastUpsert = useCallback(
    (table: string, record: Record<string, unknown>) => {
      manager.broadcastUpsert(table, record);
    },
    [manager]
  );

  const broadcastRemove = useCallback(
    (table: string, key: string) => {
      manager.broadcastRemove(table, key);
    },
    [manager]
  );

  const restart = useCallback(() => {
    if (syncState.code) {
      manager.restartSession();
    }
  }, [manager, syncState.code]);

  // Map status to compatibility phase
  const phase = useMemo(() => {
    switch (syncState.status) {
      case "connecting":
        return "connecting";
      case "syncing":
        return "receiving";
      case "connected":
        return "idle";
      case "disconnected":
      default:
        return syncState.error ? "failed" : "idle";
    }
  }, [syncState.status, syncState.error]);

  const value: PeerSyncContextValue = useMemo(
    () => ({
      ...syncState,
      isPaired: Boolean(syncState.code),
      ready: syncState.status === "connected",
      phase,
      startSync,
      stopSync,
      syncNow,
      broadcastUpsert,
      broadcastRemove,
      restart,
    }),
    [syncState, phase, startSync, stopSync, syncNow, broadcastUpsert, broadcastRemove, restart]
  );

  return <PeerSyncContext.Provider value={value}>{children}</PeerSyncContext.Provider>;
}
