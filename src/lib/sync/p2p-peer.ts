// ─── PeerJS transport (WebRTC DataChannel) ────────────────────
// Thin wrapper around PeerJS that owns exactly one Peer at a time and
// guarantees teardown. The wire contract lives in p2p-protocol.ts; this
// file is only the plumbing: register/dial, relay messages, and map the
// several failure shapes PeerJS emits onto one P2PFailure union.
//
// Why the secret gate: registering a peer id is unauthenticated. Without a
// check in `onSenderConnection`, anyone who guesses the id — or squats it
// before the real sender — receives the whole library.

"use client";

import Peer, { type DataConnection } from "peerjs";
import { db } from "@/lib/db";
import { deviceIdentity, applySyncPayload, decodeBundle } from "@/lib/sync";
import { getBrokerConfig } from "@/lib/sync/device-sync-manager";
import { sealBundle, unsealBundle } from "@/lib/sync/p2p-crypto";
import { applyMirror, scopeOfPayload } from "@/lib/sync/bundle";
import {
  buildPeerId,
  deriveSecret,
  isHello,
  isPayload,
  isSyncFailed,
  isSyncSuccess,
  secretsMatch,
  type P2PFailure,
} from "@/lib/sync/p2p-protocol";

/** Both devices derive this from the six digits alone. */
export function secretForCode(code: string): string {
  return deriveSecret(code);
}

/** Grace period for the final acknowledgement to leave before we close. */
const ACK_FLUSH_MS = 400;

/** Gap between re-dials while the sender's peer id is not registered yet. */
const PEER_RETRY_MS = 1_500;

/** PeerJS emits free-text errors; collapse them into our failure union. */
function classifyError(err: unknown): P2PFailure {
  const type = (err as { type?: string } | null)?.type ?? "";
  const message = String((err as { message?: unknown } | null)?.message ?? err ?? "").toLowerCase();
  if (type === "peer-unavailable" || message.includes("peer-unavailable")) return "peer-unavailable";
  if (type === "network" || type === "socket-error" || message.includes("network")) return "network";
  if (type === "server-error" || message.includes("server")) return "network";
  if (type === "browser-incompatible") return "peer-unavailable";
  return "network";
}

/** Map a receiver's SYNC_FAILED reason onto our failure union. */
function mapSyncFailure(reason: string | undefined): P2PFailure {
  switch (reason) {
    case "same-device":
      return "same-device";
    case "unauthorized":
      return "unauthorized";
    case "invalid-payload":
    case "apply-failed":
      return "invalid-payload";
    default:
      return "invalid-payload";
  }
}

export interface SenderHandle {
  /** Ends the session: destroys the peer and closes any open connection. */
  dispose(): void;
}

export interface SendCallbacks {
  onWaiting(): void;
  onConnected(): void;
  onSent(): void;
  onAck(report: unknown): void;
  onPeerFailed(reason: P2PFailure): void;
  onFailed(reason: P2PFailure): void;
}

export interface SendOptions {
  code: string;
  secret: string;
  bundle: string;
  callbacks: SendCallbacks;
  /** Handshake window: the receiver must send HELLO in time. */
  authTimeoutMs?: number;
  /** How long to wait for the receiver's acknowledgement. */
  ackTimeoutMs?: number;
}

/**
 * Host side: register `ruvren-<code>`, wait for a HELLO carrying a matching
 * secret, then push the ENCRYPTED bundle exactly once.
 *
 * The library is sealed before the peer is even registered, so the plaintext
 * never sits in a queued message and a squatted connection only ever sees
 * ciphertext it cannot read.
 */
export function startSender({
  code,
  secret,
  bundle,
  callbacks,
  authTimeoutMs = 45_000,
  ackTimeoutMs = 60_000,
}: SendOptions): SenderHandle {
  let peer: Peer | null = null;
  let conn: DataConnection | null = null;
  let settled = false;
  let authTimer: ReturnType<typeof setTimeout> | null = null;
  let ackTimer: ReturnType<typeof setTimeout> | null = null;

  const finish = (reason: P2PFailure | null) => {
    if (settled) return;
    settled = true;
    if (authTimer) clearTimeout(authTimer);
    if (ackTimer) clearTimeout(ackTimer);
    try {
      conn?.close();
    } catch {
      /* already gone */
    }
    try {
      peer?.destroy();
    } catch {
      /* already gone */
    }
    conn = null;
    peer = null;
    if (reason) callbacks.onFailed(reason);
  };

  // Seal first: PBKDF2 is deliberately slow, so encrypting up-front means the
  // plaintext is never held in a message the wire could see, and the handshake
  // does not have to wait for it.
  const sealedPromise = sealBundle(code, bundle);

  try {
    // Register the code-derived id — the same one the receiver dials from the
    // digits alone. A random cloud id would be unreachable by both sides.
    peer = new Peer(buildPeerId(code), { debug: 0, ...getBrokerConfig() });
  } catch (err) {
    callbacks.onPeerFailed(classifyError(err));
    return { dispose: () => finish(null) };
  }

  peer.on("open", () => {
    // Only NOW is `ruvren-<code>` actually registered on the signaling
    // server. Revealing the code before this is what made the first dial
    // always fail with peer-unavailable: the user read a code that no peer
    // was listening on yet, and only the second attempt, seconds later,
    // found it.
    callbacks.onWaiting();
  });

  peer.on("connection", (incoming) => {
    // The library goes to exactly ONE connection. A second dialer — including
    // one that merely guessed the code — is closed without a payload.
    if (settled || conn) {
      try {
        incoming.close();
      } catch {
        /* ignore */
      }
      return;
    }
    conn = incoming;

    // If nobody proves they hold the secret in time, drop the session.
    authTimer = setTimeout(() => finish("closed"), authTimeoutMs);

    conn.on("data", (raw: unknown) => {
      if (settled) return;

      // The receiver merged the library and told us so. Without this the
      // sender sat unsettled until the receiver tore the channel down, saw
      // the socket drop, and reported a failure for a sync that had worked.
      if (isSyncSuccess(raw)) {
        if (ackTimer) {
          clearTimeout(ackTimer);
          ackTimer = null;
        }
        const report = (raw as { report?: unknown }).report;
        callbacks.onAck(report);
        finish(null);
        return;
      }
      if (isSyncFailed(raw)) {
        finish(mapSyncFailure((raw as { reason?: string }).reason));
        return;
      }

      if (!isHello(raw)) return; // anything but HELLO before auth is ignored

      if (!secretsMatch(raw.secret, secret)) {
        // Wrong code: acknowledge nothing and hang up. Even if this were a
        // squatter, the payload they would receive is ciphertext.
        finish("unauthorized");
        return;
      }

      if (authTimer) {
        clearTimeout(authTimer);
        authTimer = null;
      }
      callbacks.onConnected();

      // Only ciphertext crosses the wire, and only after the receiver proved
      // it holds the same code.
      void sealedPromise
        .then((sealed) => {
          if (settled) return;
          conn?.send({ t: "PAYLOAD", iv: sealed.iv, ct: sealed.ct });
          callbacks.onSent();
        })
        .catch((err: unknown) => {
          finish(classifyError(err));
        });

      ackTimer = setTimeout(() => finish("data-timeout"), ackTimeoutMs);
    });

    conn.on("error", (err) => {
      if (settled) return;
      finish(classifyError(err));
    });
    conn.on("close", () => {
      if (!settled) finish("closed");
    });
  });

  peer.on("error", (err) => {
    if (settled) return;
    const reason = classifyError(err);
    callbacks.onPeerFailed(reason);
    finish(null);
  });

  return { dispose: () => finish(null) };
}

export interface ReceiveCallbacks {
  onConnecting(): void;
  onConnected(): void;
  onReceiving(): void;
  onApplied(report: unknown): void;
  onFailed(reason: P2PFailure): void;
}

export interface ReceiveOptions {
  /** Full peer id from the sender. */
  peerId: string;
  /** The pairing code — also the payload encryption key. */
  code: string;
  secret: string;
  callbacks: ReceiveCallbacks;
  connectTimeoutMs?: number;
  dataTimeoutMs?: number;
}

export interface ReceiveHandle {
  dispose(): void;
}

/** Receiver side: dial, authenticate, decrypt, apply, acknowledge. */
export function startReceiver({
  peerId,
  code,
  secret,
  callbacks,
  connectTimeoutMs = 25_000,
  dataTimeoutMs = 120_000,
}: ReceiveOptions): ReceiveHandle {
  let peer: Peer | null = null;
  let conn: DataConnection | null = null;
  let settled = false;
  let receiving = false;
  let connectTimer: ReturnType<typeof setTimeout> | null = null;
  let dataTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const teardown = () => {
    try {
      conn?.close();
    } catch {
      /* gone */
    }
    try {
      peer?.destroy();
    } catch {
      /* gone */
    }
    conn = null;
    peer = null;
  };
  /** Settles the OUTCOME and cannot be undone; safe to call before teardown. */
  const settle = () => {
    if (settled) return false;
    settled = true;
    if (connectTimer) clearTimeout(connectTimer);
    if (dataTimer) clearTimeout(dataTimer);
    if (retryTimer) clearTimeout(retryTimer);
    return true;
  };
  const finish = (reason: P2PFailure | null) => {
    if (!settle()) return;
    teardown();
    if (reason) callbacks.onFailed(reason);
  };

  try {
    peer = new Peer({ debug: 0, ...getBrokerConfig() });
  } catch (err) {
    callbacks.onFailed(classifyError(err));
    return { dispose: () => finish(null) };
  }

  callbacks.onConnecting();

  connectTimer = setTimeout(() => finish("connect-timeout"), connectTimeoutMs);

  // Receiving the payload: decrypt, mirror-or-merge, acknowledge. Bound once
  // and attached per dial so a retried connection uses the same handler.
  const onData = (raw: unknown) => {
    if (settled || receiving) return;
    if (isSyncSuccess(raw) || isSyncFailed(raw)) return; // late ack
    if (!isPayload(raw)) return;

    receiving = true;
    callbacks.onReceiving();
    if (dataTimer) clearTimeout(dataTimer);
    dataTimer = setTimeout(() => finish("data-timeout"), dataTimeoutMs);

    void (async () => {
      try {
        // The library arrives encrypted. A wrong code fails AES-GCM
        // authentication here and yields null — indistinguishable from
        // tampering, which is exactly what we want.
        const bundleJson = await unsealBundle(code, { iv: raw.iv, ct: raw.ct });
        if (!bundleJson) {
          try {
            conn?.send({ t: "SYNC_FAILED", reason: "unauthorized" });
          } catch {
            /* ignore */
          }
          finish("unauthorized");
          return;
        }
        const decoded = decodeBundle(bundleJson);
        if (!decoded.ok || !decoded.payload) {
          try {
            conn?.send({ t: "SYNC_FAILED", reason: "invalid-payload" });
          } catch {
            /* ignore */
          }
          finish("invalid-payload");
          return;
        }
        if (decoded.payload.deviceId === deviceIdentity().id) {
          try {
            conn?.send({ t: "SYNC_FAILED", reason: "same-device" });
          } catch {
            /* ignore */
          }
          finish("same-device");
          return;
        }
        // Mirror, not merge: rows the sender does not have are removed here,
        // inside the scope the sender claimed.
        //
        // An UNKNOWN scope is never treated as "full": mirroring a full scope
        // against a narrower payload would delete everything it lacks, so an
        // unlabelled bundle gets a plain merge and deletes nothing.
        const declaredScope = scopeOfPayload(decoded.payload);
        const report = declaredScope
          ? await applyMirror(db, decoded.payload, declaredScope)
          : await applySyncPayload(db, decoded.payload);
        try {
          conn?.send({ t: "SYNC_SUCCESS", report });
        } catch {
          /* the merge already landed; the sender just won't get an ack */
        }
        if (dataTimer) {
          clearTimeout(dataTimer);
          dataTimer = null;
        }
        callbacks.onApplied(report);
        // Settle the outcome NOW and delay only the socket release. The
        // sender closes as soon as it reads our acknowledgement, which lands
        // inside this grace window — settling late meant that close was
        // reported as "the other device disconnected" on a sync that had
        // already succeeded.
        settle();
        setTimeout(teardown, ACK_FLUSH_MS);
      } catch {
        try {
          conn?.send({ t: "SYNC_FAILED", reason: "apply-failed" });
        } catch {
          /* ignore */
        }
        finish("invalid-payload");
      }
    })();
  };

  // Dial, and keep re-dialling while the id is not yet registered. A sender
  // that has only just shown its code may still be mid-handshake, and one
  // failed dial used to end the whole attempt.
  const dial = () => {
    if (settled || !peer || peer.destroyed) return;
    let current: DataConnection | null = null;
    try {
      current = peer.connect(peerId, { reliable: true }) ?? null;
      conn = current;
    } catch (err) {
      finish(classifyError(err));
      return;
    }
    if (!conn || !current) return;

    conn.on("open", () => {
      if (settled || conn !== current) return;
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      callbacks.onConnected();
      try {
        current.send({ t: "HELLO", secret, deviceId: deviceIdentity().id });
        if (dataTimer) clearTimeout(dataTimer);
        dataTimer = setTimeout(() => finish("data-timeout"), dataTimeoutMs);
      } catch (err) {
        finish(classifyError(err));
      }
    });

    conn.on("data", onData);

    conn.on("error", (err) => {
      if (settled || conn !== current) return;
      if ((err as { type?: string } | null)?.type === "peer-unavailable") {
        conn = null;
        try {
          current.close();
        } catch {
          /* ignore */
        }
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(dial, PEER_RETRY_MS);
        return;
      }
      finish(classifyError(err));
    });

    conn.on("close", () => {
      if (conn !== current) return;
      if (!settled) finish("closed");
    });
  };

  peer.on("open", () => {
    dial();
  });

  peer.on("error", (err) => {
    if (settled) return;
    if ((err as { type?: string } | null)?.type === "peer-unavailable") {
      const stale = conn;
      conn = null;
      try {
        stale?.close();
      } catch {
        /* ignore */
      }
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(dial, PEER_RETRY_MS);
      return;
    }
    finish(classifyError(err));
  });

  return { dispose: () => finish(null) };
}