// ─── P2P Device Sync Manager ──────────────────────────────────────
//
// Manages real-time WebRTC device synchronization between two devices (e.g. laptop & phone).
// Implements:
//   1. Dual dialing: Both host and guest dial each other to recover from frozen tabs/sleep.
//   2. Single active channel: Closes any parallel channels upon authentication.
//   3. Token trick: Per-peer-id stable token to reclaim peer IDs after reload without "ID is taken".
//   4. Pure JS SHA-256 + HMAC-SHA256 cipher (works everywhere, including non-HTTPS LAN).
//   5. Reconnect storm prevention: inFlight guard for focus, pageshow, visibilitychange, online.
//   6. Dual backoff ladder: LINK_BACKOFF (2.5s-25s) & BROKER_BACKOFF (15s-600s) to avoid HTTP 429 bans.
//   7. Dead link detection: 15s keepalive ping, 45s dead timeout.
//   8. LWW sync with tombstones.
//   9. Teardown hygiene: Detaches peer before destroy to prevent self-churn loops.
//  10. Host broker persistence: Host stays registered on broker and periodically checks for guest.
import Peer, { type DataConnection } from "peerjs";
import { db, type TombstoneRec } from "@/lib/db";
import {
  applySyncPayload,
  collectSince,
  deviceIdentity,
  isSyncTable,
  onLocalChange,
  type SyncPayload,
} from "@/lib/sync";
import {
  deriveHostPeerId,
  deriveGuestPeerId,
  deriveRandomGuestPeerId,
  getPeerToken,
  normalizePairingCode,
  isValidPairingCode,
} from "./crockford";
import { deriveSyncKey } from "./device-sync-cipher";
import {
  createChallenge,
  createAuthProof,
  verifyAuthProof,
  sealMessage,
  unsealMessage,
  type HandshakeChallenge,
  type SyncInnerMessage,
  type SealedEnvelope,
} from "./device-sync-protocol";
import { reconnectDelay } from "./reconnect";
import { defaultBroker, loadBroker } from "./broker-config";
import {
  BROKER_TIMEOUT_MS,
  DEAD_TIMEOUT_MS,
  DIAL_TIMEOUT_MS,
  GUEST_DIAL_DELAY_MS,
  PING_INTERVAL_MS,
  type DeviceSyncState,
  type DeviceSyncStatus,
  type StateListener,
} from "./device-sync-types";
const LAST_SYNC_STORAGE_KEY = "ruvren:sync:last-successful-transfer";
export {
  defaultBroker,
  describeBroker,
  getBrokerConfig,
  loadBroker,
  parseBrokerAddress,
  resetBroker,
  saveBroker,
  type BrokerConfig,
} from "./broker-config";
export type { DeviceSyncState, DeviceSyncStatus, StateListener } from "./device-sync-types";
export class DeviceSyncManager {
  private static instance: DeviceSyncManager | null = null;
  public static getInstance(): DeviceSyncManager {
    if (!DeviceSyncManager.instance) {
      DeviceSyncManager.instance = new DeviceSyncManager();
    }
    return DeviceSyncManager.instance;
  }
  private peer: Peer | null = null;
  private activeConnection: DataConnection | null = null;
  private pendingConnections = new Set<DataConnection>();
  private pendingGuestConn: DataConnection | null = null;
  private role: "host" | "guest" = "host";
  private rawCode: string = "";
  private normalizedCode: string = "";
  private myPeerId: string = "";
  private targetPeerId: string = "";
  private syncKey: Uint8Array = new Uint8Array(32);
  private status: DeviceSyncStatus = "disconnected";
  private connectedPeerName: string | null = null;
  private lastSyncAt: number | null = null;
  private lastReceivedAt: number = 0;
  private lastError: string | null = null;
  private inFlight = false;
  private brokerBlocked = false;
  private peerHadOpened = false;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private dialTimer: ReturnType<typeof setTimeout> | null = null;
  private guestDialTimer: ReturnType<typeof setTimeout> | null = null;
  private brokerTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private deadCheckTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<StateListener>();
  private isDestroyed = false;
  private unsubscribeLocalChanges: (() => void) | null = null;
  private detachWakeListeners: (() => void) | null = null;
  private constructor() {
    if (typeof window !== "undefined") {
      this.attachWakeListeners();
      this.initFromStorage();
    }
    // A local write goes straight to the linked peer.
    this.unsubscribeLocalChanges = onLocalChange((change) => {
      if (change.kind === "upsert") {
        if (change.record) this.broadcastUpsert(change.table, change.record, change.key);
      } else {
        this.broadcastRemove(change.table, change.key);
      }
    });
  }
  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }
  public getState(): DeviceSyncState {
    return {
      status: this.status,
      role: this.role,
      code: this.rawCode || null,
      myPeerId: this.myPeerId || null,
      targetPeerId: this.targetPeerId || null,
      connectedPeerName: this.connectedPeerName,
      lastSyncAt: this.lastSyncAt,
      error: this.lastError,
    };
  }
  private notify() {
    const s = this.getState();
    for (const l of this.listeners) {
      try {
        l(s);
      } catch (err) {
        console.error("DeviceSyncManager listener error:", err);
      }
    }
  }
  private setStatus(status: DeviceSyncStatus, error?: string | null) {
    this.status = status;
    if (error !== undefined) this.lastError = error;
    this.notify();
  }
  private markSyncSuccessful(timestamp = Date.now()) {
    this.lastSyncAt = timestamp;
    try {
      window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, String(timestamp));
    } catch {
      // The in-memory state remains useful when browser storage is unavailable.
    }
    this.notify();
  }
  private initFromStorage() {
    try {
      const savedLastSync = Number(window.localStorage.getItem(LAST_SYNC_STORAGE_KEY));
      if (Number.isFinite(savedLastSync) && savedLastSync > 0) {
        this.lastSyncAt = savedLastSync;
      }
      const savedCode = window.localStorage.getItem("sync:active_code");
      const savedRole = window.localStorage.getItem("sync:active_role") as "host" | "guest" | null;
      if (savedCode && isValidPairingCode(normalizePairingCode(savedCode))) {
        this.startSync(savedCode, savedRole || "host");
      }
    } catch {
      // Storage unavailable
    }
  }
  public startSync(code: string, role: "host" | "guest" = "host") {
    const norm = normalizePairingCode(code);
    if (!isValidPairingCode(norm)) {
      this.setStatus("disconnected", "Invalid pairing code");
      return;
    }
    this.rawCode = code;
    this.normalizedCode = norm;
    this.role = role;
    this.syncKey = deriveSyncKey(norm);
    if (role === "host") {
      this.myPeerId = deriveHostPeerId(norm);
      this.targetPeerId = deriveGuestPeerId(norm);
    } else {
      this.myPeerId = deriveGuestPeerId(norm);
      this.targetPeerId = deriveHostPeerId(norm);
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem("sync:active_code", code);
      window.localStorage.setItem("sync:active_role", role);
    }
    this.reconnectAttempt = 0;
    this.brokerBlocked = false;
    this.cleanupPeer();
    this.rebuildConnection();
  }
  public restartSession() {
    if (!this.normalizedCode) return;
    this.reconnectAttempt = 0;
    this.brokerBlocked = false;
    this.cleanupPeer();
    this.rebuildConnection();
  }
  public stopSync() {
    this.cleanupPeer();
    this.rawCode = "";
    this.normalizedCode = "";
    this.myPeerId = "";
    this.targetPeerId = "";
    this.connectedPeerName = null;
    this.lastError = null;
    this.reconnectAttempt = 0;
    this.brokerBlocked = false;
    this.peerHadOpened = false;
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("sync:active_code");
      window.localStorage.removeItem("sync:active_role");
    }
    this.setStatus("disconnected", null);
  }
  /**
   * The Token Trick + Dual Dialing connection setup:
   * 1. Check inFlight flag to prevent reconnect storms.
   * 2. Registers Peer with the stable per-peer-id token.
   * 3. Once open, starts listening AND dials/monitors target peer.
   * 4. Detaches peer before destroy so internal teardown events don't churn.
   */
  private rebuildConnection() {
    if (this.isDestroyed || !this.normalizedCode) return;
    if (this.inFlight) return; // Guard against reconnect storm
    // If already connected and peer is open, nothing to do
    if (this.activeConnection?.open && this.peer?.open) {
      this.reconnectAttempt = 0;
      return;
    }
    // If peer is already open on the signalling server (e.g. host waiting for guest,
    // or guest retrying peer-unavailable), dial target without destroying the peer.
    if (this.peer && this.peer.open && !this.peer.destroyed && !this.peer.disconnected) {
      this.reconnectAttempt = 0;
      if (!this.activeConnection && this.pendingConnections.size === 0) {
        if (this.role === "host") {
          this.scheduleGuestDial(0);
        } else {
          this.dialTarget();
        }
      }
      return;
    }
    // Try peer.reconnect() first if the peer had opened and is only disconnected
    const existingPeer = this.peer;
    if (existingPeer && this.peerHadOpened && existingPeer.disconnected && !existingPeer.destroyed) {
      try {
        this.inFlight = true;
        if (!this.activeConnection?.open) {
          this.setStatus("connecting");
        }
        this.armBrokerTimeout(existingPeer);
        existingPeer.reconnect();
        return;
      } catch {
        this.clearBrokerTimeout();
        this.inFlight = false;
        // Fall through to rebuild
      }
    }
    this.inFlight = true;
    this.cleanupPeer();
    this.peerHadOpened = false;
    this.setStatus("connecting");
    const token = getPeerToken(this.myPeerId);
    const broker = loadBroker();
    try {
      const peer = new Peer(this.myPeerId, {
        debug: 0,
        token,
        host: broker.host,
        port: broker.port,
        path: broker.path,
        secure: broker.secure,
      });
      this.peer = peer;
      this.armBrokerTimeout(peer);
      peer.on("open", (id) => {
        if (this.peer !== peer) return;
        this.clearBrokerTimeout();
        this.inFlight = false;
        this.reconnectAttempt = 0;
        this.brokerBlocked = false;
        this.peerHadOpened = true;
        this.myPeerId = id;
        const linkUp = Boolean(this.activeConnection?.open);
        this.setStatus(linkUp ? "connected" : "connecting", null);
        // Host stays registered and periodically checks if guest is awake;
        // Guest dials host immediately.
        if (!linkUp) {
          if (this.role === "host") {
            this.scheduleGuestDial(GUEST_DIAL_DELAY_MS);
          } else {
            this.dialTarget();
          }
        }
      });
      peer.on("connection", (conn) => {
        if (this.peer !== peer) return;
        this.handleIncomingConnection(conn);
      });
      peer.on("error", (err: { type?: string; message?: string }) => {
        if (this.peer !== peer) return;
        this.inFlight = false;
        this.clearBrokerTimeout();
        const type = err?.type || err?.message || "unknown";
        const brokerWasReady = peer.open === true;
        // If guest ID is taken by another device, fall back to random guest ID
        if (
          this.role === "guest" &&
          (type === "unavailable-id" || type.includes("taken") || err.message?.includes("taken"))
        ) {
          this.myPeerId = deriveRandomGuestPeerId();
          this.scheduleReconnect(100);
          return;
        }
        if (
          this.role === "host" &&
          (type === "unavailable-id" || type.includes("taken") || err.message?.includes("taken"))
        ) {
          this.setStatus("connecting", "Host ID is temporarily busy on the signalling server. Retrying...");
          this.scheduleReconnect();
          return;
        }
        if (type === "peer-unavailable") {
          if (this.role === "host") {
            // A host only dials to wake a sleeping guest. "peer-unavailable" only means
            // that the other device has not called back yet. The host itself is registered
            // and healthy on the broker, so it keeps waiting and calls again. Rebuilding the
            // host peer here would drop this id from the broker, causing EXPIRE on guest!
            this.dropPendingGuestConn();
            this.scheduleGuestDial(GUEST_DIAL_DELAY_MS);
            return;
          }
          // Guest dialled, host is not ready yet
          this.setStatus("connecting", "No device is answering with that pairing code.");
          this.scheduleReconnect();
          return;
        }
        if (type === "network" || type === "socket-error" || type === "server-error") {
          if (brokerWasReady) {
            this.brokerBlocked = false;
            if (!this.activeConnection?.open) {
              this.setStatus("connecting", "The signalling server dropped the link. Reconnecting...");
            }
          } else {
            // The broker did not take the connection. The public broker answers
            // with HTTP 429 when a network asks too often, so the app waits
            // longer and informs the user.
            this.brokerBlocked = true;
            if (!this.activeConnection?.open) {
              this.setStatus(
                "disconnected",
                "The signalling server did not answer. It may be rate limiting this network (HTTP 429). Wait a few minutes, or point the app at a private broker."
              );
            }
          }
          this.scheduleReconnect();
          return;
        }
        this.scheduleReconnect();
      });
      peer.on("disconnected", () => {
        if (this.peer !== peer) return;
        this.inFlight = false;
        this.clearBrokerTimeout();
        // Keep an active WebRTC DataChannel alive even if signalling temporarily drops.
        if (!this.activeConnection?.open && !this.lastError) {
          this.setStatus("connecting", "The signalling server dropped the link. Reconnecting...");
        }
        this.scheduleReconnect();
      });
    } catch {
      this.inFlight = false;
      this.clearBrokerTimeout();
      this.scheduleReconnect();
    }
  }
  /**
   * Dials the target peer. Both Host and Guest dial.
   */
  private dialTarget() {
    if (!this.peer || this.peer.destroyed || !this.targetPeerId || this.activeConnection) {
      return;
    }
    try {
      const conn = this.peer.connect(this.targetPeerId, { reliable: true });
      this.pendingConnections.add(conn);
      if (this.role === "host") {
        this.pendingGuestConn = conn;
      }
      this.setupConnectionEvents(conn, "dialer");
      if (this.dialTimer) {
        clearTimeout(this.dialTimer);
        this.dialTimer = null;
      }
      // If call does not come through within DIAL_TIMEOUT_MS, abort this pending conn
      this.dialTimer = setTimeout(() => {
        this.dialTimer = null;
        if (!this.activeConnection && this.pendingConnections.has(conn)) {
          this.closeConnection(conn);
          this.pendingConnections.delete(conn);
          if (this.pendingGuestConn === conn) {
            this.pendingGuestConn = null;
          }
          if (this.role === "host") {
            // The host is healthy on the broker, wait and try dialing again
            if (this.peer && this.peer.open) {
              this.scheduleGuestDial(GUEST_DIAL_DELAY_MS);
            } else {
              this.scheduleReconnect();
            }
          } else {
            // Guest retry
            this.scheduleReconnect();
          }
        }
      }, DIAL_TIMEOUT_MS);
    } catch {
      if (this.role === "host" && this.peer && this.peer.open) {
        this.scheduleGuestDial(GUEST_DIAL_DELAY_MS);
      } else {
        this.scheduleReconnect();
      }
    }
  }
  private dropPendingGuestConn() {
    if (this.pendingGuestConn) {
      this.closeConnection(this.pendingGuestConn);
      this.pendingConnections.delete(this.pendingGuestConn);
      this.pendingGuestConn = null;
    }
  }
  private scheduleGuestDial(delayMs: number = GUEST_DIAL_DELAY_MS) {
    const peer = this.peer;
    if (!peer || peer.destroyed || !this.targetPeerId) return;
    if (this.guestDialTimer) {
      clearTimeout(this.guestDialTimer);
      this.guestDialTimer = null;
    }
    this.guestDialTimer = setTimeout(() => {
      this.guestDialTimer = null;
      if (this.peer !== peer || this.activeConnection || !peer.open) return;
      this.dropPendingGuestConn();
      this.dialTarget();
    }, delayMs);
  }
  /**
   * Handles incoming connection (as receiver).
   */
  private handleIncomingConnection(conn: DataConnection) {
    if (this.activeConnection) {
      // If we already have a healthy authenticated channel, reject duplicate
      conn.close();
      return;
    }
    this.pendingConnections.add(conn);
    this.setupConnectionEvents(conn, "receiver");
  }
  /**
   * Symmetric Handshake & single active channel enforcement.
   */
  private setupConnectionEvents(conn: DataConnection, roleInConn: "dialer" | "receiver") {
    let pendingChallengeNonce: string | null = null;
    let dialerChallengeNonce: string | null = null;
    const attachIceMonitor = () => {
      const pc = conn.peerConnection;
      if (!pc) return;
      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === "failed") {
          this.pendingConnections.delete(conn);
          if (this.pendingGuestConn === conn) {
            this.pendingGuestConn = null;
          }
          if (conn === this.activeConnection) {
            this.activeConnection = null;
            this.closeConnection(conn);
            this.setStatus("disconnected", "Connection lost");
            this.scheduleReconnect();
          } else {
            this.closeConnection(conn);
          }
        }
      };
    };
    conn.on("open", () => {
      this.lastReceivedAt = Date.now();
      attachIceMonitor();
      // The receiver sends challenge immediately upon open
      if (roleInConn === "receiver") {
        const challenge = createChallenge();
        pendingChallengeNonce = challenge.nonce;
        try {
          conn.send(challenge);
        } catch {
          this.closeConnection(conn);
        }
      }
    });
    conn.on("data", async (raw: unknown) => {
      this.lastReceivedAt = Date.now();
      // 1. Dialer receives unencrypted challenge from receiver
      if (roleInConn === "dialer" && this.isChallenge(raw)) {
        dialerChallengeNonce = raw.nonce;
        const proof = createAuthProof(this.syncKey, raw.nonce);
        const authMsg = sealMessage(this.syncKey, {
          type: "auth",
          proof,
          deviceId: deviceIdentity().id,
          name: deviceIdentity().name,
        });
        try {
          conn.send(authMsg);
        } catch {
          this.closeConnection(conn);
        }
        return;
      }
      // Sealed messages
      if (this.isSealedEnvelope(raw)) {
        const msg = unsealMessage(this.syncKey, raw);
        if (!msg) {
          // Cipher tag mismatch or wrong pairing code!
          this.closeConnection(conn);
          return;
        }
        // 2. Receiver verifies auth proof from dialer
        if (msg.type === "auth") {
          if (
            roleInConn !== "receiver" ||
            !pendingChallengeNonce ||
            !verifyAuthProof(this.syncKey, pendingChallengeNonce, msg.proof)
          ) {
            this.closeConnection(conn);
            return;
          }
          if (msg.deviceId && msg.deviceId === deviceIdentity().id) {
            this.pendingConnections.delete(conn);
            if (this.pendingGuestConn === conn) this.pendingGuestConn = null;
            this.closeConnection(conn);
            this.setStatus("disconnected", "Cannot sync a device with itself.");
            return;
          }
          // Reply with welcome
          const welcomeProof = createAuthProof(this.syncKey, pendingChallengeNonce);
          const welcomeMsg = sealMessage(this.syncKey, {
            type: "welcome",
            proof: welcomeProof,
            deviceId: deviceIdentity().id,
            name: deviceIdentity().name,
          });
          try {
            conn.send(welcomeMsg);
          } catch {
            this.closeConnection(conn);
            return;
          }
          this.onHandshakeAuthenticated(conn, msg.name || "Remote Device");
          return;
        }
        // 3. Dialer verifies welcome proof from receiver
        if (msg.type === "welcome") {
          if (
            roleInConn !== "dialer" ||
            !dialerChallengeNonce ||
            !verifyAuthProof(this.syncKey, dialerChallengeNonce, msg.proof)
          ) {
            this.closeConnection(conn);
            return;
          }
          if (msg.deviceId && msg.deviceId === deviceIdentity().id) {
            this.pendingConnections.delete(conn);
            if (this.pendingGuestConn === conn) this.pendingGuestConn = null;
            this.closeConnection(conn);
            this.setStatus("disconnected", "Cannot sync a device with itself.");
            return;
          }
          this.onHandshakeAuthenticated(conn, msg.name || "Remote Device");
          return;
        }
        // Active channel application data
        if (conn === this.activeConnection) {
          await this.handleActiveChannelMessage(msg);
        }
      }
    });
    conn.on("close", () => {
      this.pendingConnections.delete(conn);
      if (this.pendingGuestConn === conn) {
        this.pendingGuestConn = null;
      }
      if (this.pendingConnections.size === 0 && this.dialTimer) {
        clearTimeout(this.dialTimer);
        this.dialTimer = null;
      }
      if (conn === this.activeConnection) {
        this.activeConnection = null;
        this.setStatus("disconnected", "Connection closed");
        this.scheduleReconnect();
      }
    });
    conn.on("error", (err) => {
      console.warn("DataConnection error:", err);
      this.pendingConnections.delete(conn);
      if (this.pendingGuestConn === conn) {
        this.pendingGuestConn = null;
      }
      if (this.pendingConnections.size === 0 && this.dialTimer) {
        clearTimeout(this.dialTimer);
        this.dialTimer = null;
      }
      if (conn === this.activeConnection) {
        this.activeConnection = null;
        this.closeConnection(conn);
        this.setStatus("disconnected", "Connection closed");
        this.scheduleReconnect();
      } else {
        this.closeConnection(conn);
      }
    });
    // Watch WebRTC ICE state immediately if already created
    attachIceMonitor();
  }
  /**
   * Connection authenticated! Enforces Single Active Channel rule:
   * Close all other connections and designate this one.
   */
  private onHandshakeAuthenticated(conn: DataConnection, peerName: string) {
    if (this.dialTimer) {
      clearTimeout(this.dialTimer);
      this.dialTimer = null;
    }
    if (this.guestDialTimer) {
      clearTimeout(this.guestDialTimer);
      this.guestDialTimer = null;
    }
    this.reconnectAttempt = 0; // Reset backoff counter on success
    this.brokerBlocked = false;
    this.connectedPeerName = peerName;
    this.activeConnection = conn;
    this.pendingConnections.delete(conn);
    if (this.pendingGuestConn === conn) {
      this.pendingGuestConn = null;
    }
    // Close all other secondary channels
    for (const other of this.pendingConnections) {
      this.closeConnection(other);
    }
    this.pendingConnections.clear();
    this.setStatus("connected", null);
    this.startHeartbeat();
    // Send full snapshot on link up
    void this.sendInitialSnapshot();
  }
  /**
   * Send the whole library over the open channel, without tearing the link down.
   */
  public async requestFullSync(): Promise<void> {
    if (!this.activeConnection) {
      throw new Error("Not connected");
    }
    await this.sendInitialSnapshot();
  }
  /**
   * Full snapshot carrying rows and tombstones sent once the link is up.
   */
  private async sendInitialSnapshot() {
    const conn = this.activeConnection;
    if (!conn || this.isDestroyed) return;
    this.setStatus("syncing");
    try {
      const payload: SyncPayload = await collectSince(db, 0);
      if (this.isDestroyed || this.activeConnection !== conn) return;
      const msg: SyncInnerMessage = {
        type: "snapshot",
        payload,
        timestamp: Date.now(),
      };
      this.sendOverActive(msg);
      this.markSyncSuccessful();
    } catch (e) {
      console.error("Failed to send sync snapshot:", e);
    } finally {
      if (!this.isDestroyed && this.activeConnection === conn) {
        this.setStatus("connected");
      }
    }
  }
  /**
   * Process incoming messages over the active channel.
   */
  private async handleActiveChannelMessage(msg: SyncInnerMessage) {
    if (msg.type === "ping") {
      this.sendOverActive({ type: "pong", t: msg.t });
      return;
    }
    if (msg.type === "pong") {
      // Keepalive ack received
      return;
    }
    if (msg.type === "snapshot") {
      this.setStatus("syncing");
      try {
        await applySyncPayload(db, msg.payload);
        this.markSyncSuccessful();
      } catch (e) {
        console.error("Failed to apply snapshot:", e);
      } finally {
        if (!this.isDestroyed && this.activeConnection) {
          this.setStatus("connected");
        }
      }
      return;
    }
    if (msg.type === "upsert") {
      if (!isSyncTable(msg.table) || !msg.record) return;
      const key = (msg.record.id || msg.record.key) as string | undefined;
      if (!key) return;
      try {
        const syntheticPayload: SyncPayload = {
          deviceId: msg.deviceId,
          since: 0,
          builtAt: msg.timestamp,
          rows: {
            [msg.table]: [
              {
                key,
                row: msg.record,
              },
            ],
          },
          tombstones: [],
          mediaOmitted: [],
        };
        await applySyncPayload(db, syntheticPayload);
        this.markSyncSuccessful();
      } catch (e) {
        console.error("Failed to apply upsert delta:", e);
      }
      return;
    }
    if (msg.type === "remove") {
      if (!isSyncTable(msg.table) || !msg.key) return;
      try {
        const tombstone: TombstoneRec = {
          id: `${msg.table}:${msg.key}`,
          table: msg.table,
          entityId: msg.key,
          key: msg.key,
          deletedAt: msg.timestamp,
          rev: 1,
          deviceId: msg.deviceId,
        };
        const syntheticPayload: SyncPayload = {
          deviceId: msg.deviceId,
          since: 0,
          builtAt: msg.timestamp,
          rows: {},
          tombstones: [tombstone],
          mediaOmitted: [],
        };
        await applySyncPayload(db, syntheticPayload);
        this.markSyncSuccessful();
      } catch (e) {
        console.error("Failed to apply remove delta:", e);
      }
      return;
    }
  }
  /**
   * Broadcast an upsert delta for a local record.
   */
  public broadcastUpsert(table: string, record: Record<string, unknown>, explicitKey?: string) {
    if (!isSyncTable(table) || !this.activeConnection) return;
    const key = explicitKey || ((record.id || record.key) as string | undefined);
    if (!key) return;
    const msg: SyncInnerMessage = {
      type: "upsert",
      table,
      record,
      timestamp: Date.now(),
      deviceId: deviceIdentity().id,
    };
    this.sendOverActive(msg);
  }
  /**
   * Broadcast a removal delta for a deleted local record.
   */
  public broadcastRemove(table: string, key: string) {
    if (!isSyncTable(table) || !key || !this.activeConnection) return;
    const msg: SyncInnerMessage = {
      type: "remove",
      table,
      key,
      timestamp: Date.now(),
      deviceId: deviceIdentity().id,
    };
    this.sendOverActive(msg);
  }
  private sendOverActive(msg: SyncInnerMessage) {
    if (!this.activeConnection) return;
    try {
      const envelope = sealMessage(this.syncKey, msg);
      this.activeConnection.send(envelope);
    } catch (e) {
      console.warn("Failed to send over active connection:", e);
    }
  }
  /**
   * Dead link detection & keepalive pings.
   */
  private startHeartbeat() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.deadCheckTimer) clearInterval(this.deadCheckTimer);
    this.lastReceivedAt = Date.now();
    this.pingTimer = setInterval(() => {
      if (this.activeConnection) {
        this.sendOverActive({ type: "ping", t: Date.now() });
      }
    }, PING_INTERVAL_MS);
    this.deadCheckTimer = setInterval(() => {
      const dead = this.activeConnection;
      if (dead && Date.now() - this.lastReceivedAt > DEAD_TIMEOUT_MS) {
        console.warn("Dead link timeout (45s without activity). Rebuilding...");
        this.activeConnection = null;
        this.closeConnection(dead);
        this.setStatus("disconnected", "Connection timed out");
        this.scheduleReconnect();
      }
    }, 5000);
  }
  /**
   * Reconnect ladder with backoff:
   * Uses LINK_BACKOFF (2.5s-25s) when a link dropped while working,
   * or BROKER_BACKOFF (15s-600s) when broker is rate limiting (HTTP 429).
   */
  private scheduleReconnect(explicitDelayMs?: number) {
    if (this.reconnectTimer || this.isDestroyed || !this.normalizedCode) return;
    const delay =
      explicitDelayMs ?? reconnectDelay(this.reconnectAttempt, this.brokerBlocked);
    this.reconnectAttempt++;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.rebuildConnection();
    }, delay);
  }
  private armBrokerTimeout(peer: Peer) {
    this.clearBrokerTimeout();
    this.brokerTimer = setTimeout(() => {
      this.brokerTimer = null;
      if (this.peer !== peer || peer.open) return;
      this.brokerBlocked = true;
      this.setStatus(
        "disconnected",
        "The signalling server did not make the device ready. It may be rate limiting this network (HTTP 429). Wait a few minutes, or point the app at a private broker."
      );
      this.scheduleReconnect();
    }, BROKER_TIMEOUT_MS);
  }
  private clearBrokerTimeout() {
    if (this.brokerTimer) {
      clearTimeout(this.brokerTimer);
      this.brokerTimer = null;
    }
  }
  /**
   * Prevents reconnect storms from focus/pageshow/visibilitychange.
   */
  private attachWakeListeners() {
    const handleWake = () => {
      if (this.isDestroyed || this.inFlight || !this.normalizedCode) return;
      // If a retry is already planned, do not reset the timer on focus/wake
      if (this.reconnectTimer) return;
      if (this.activeConnection && !this.activeConnection.open) {
        const dead = this.activeConnection;
        this.activeConnection = null;
        this.closeConnection(dead);
        if (!this.brokerBlocked) this.reconnectAttempt = 0;
        this.rebuildConnection();
      } else if (!this.activeConnection) {
        if (!this.brokerBlocked) this.reconnectAttempt = 0;
        this.rebuildConnection();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") handleWake();
    };
    window.addEventListener("pageshow", handleWake);
    window.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleWake);
    window.addEventListener("online", handleWake);
    this.detachWakeListeners = () => {
      window.removeEventListener("pageshow", handleWake);
      window.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleWake);
      window.removeEventListener("online", handleWake);
    };
  }
  private isChallenge(raw: unknown): raw is HandshakeChallenge {
    return (
      typeof raw === "object" &&
      raw !== null &&
      (raw as HandshakeChallenge).type === "challenge" &&
      typeof (raw as HandshakeChallenge).nonce === "string"
    );
  }
  private isSealedEnvelope(raw: unknown): raw is SealedEnvelope {
    return (
      typeof raw === "object" &&
      raw !== null &&
      typeof (raw as SealedEnvelope).encrypted === "string"
    );
  }
  private closeConnection(conn: DataConnection | null) {
    if (!conn) return;
    try {
      conn.close();
    } catch {
      // Ignore
    }
  }
  private closeAllConnections() {
    const active = this.activeConnection;
    this.activeConnection = null;
    if (active) {
      this.closeConnection(active);
    }
    const pending = Array.from(this.pendingConnections);
    this.pendingConnections.clear();
    this.pendingGuestConn = null;
    for (const conn of pending) {
      this.closeConnection(conn);
    }
  }
  private clearTimers() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.dialTimer) {
      clearTimeout(this.dialTimer);
      this.dialTimer = null;
    }
    if (this.guestDialTimer) {
      clearTimeout(this.guestDialTimer);
      this.guestDialTimer = null;
    }
    this.clearBrokerTimeout();
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.deadCheckTimer) {
      clearInterval(this.deadCheckTimer);
      this.deadCheckTimer = null;
    }
  }
  private cleanupPeer() {
    this.clearTimers();
    this.closeAllConnections();
    // Detach first. destroy() emits "disconnected" while the peer is still
    // alive, and the handlers would take that as a lost link and arm a retry
    // which then tears down the peer this call is about to create.
    const peer = this.peer;
    this.peer = null;
    if (peer && !peer.destroyed) {
      try {
        peer.destroy();
      } catch {
        // Ignore
      }
    }
  }
  public destroy() {
    this.isDestroyed = true;
    this.cleanupPeer();
    this.listeners.clear();
    this.unsubscribeLocalChanges?.();
    this.unsubscribeLocalChanges = null;
    this.detachWakeListeners?.();
    this.detachWakeListeners = null;
  }
}
