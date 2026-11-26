export type DeviceSyncStatus = "disconnected" | "connecting" | "connected" | "syncing";

export interface DeviceSyncState {
  status: DeviceSyncStatus;
  role: "host" | "guest";
  code: string | null;
  myPeerId: string | null;
  targetPeerId: string | null;
  connectedPeerName: string | null;
  lastSyncAt: number | null;
  error: string | null;
}

export type StateListener = (state: DeviceSyncState) => void;

export const PING_INTERVAL_MS = 15_000;
export const DEAD_TIMEOUT_MS = 45_000;
export const DIAL_TIMEOUT_MS = 6_000;
export const GUEST_DIAL_DELAY_MS = 6_000;
export const BROKER_TIMEOUT_MS = 10_000;
