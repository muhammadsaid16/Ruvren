// ─── Device Sync P2P Protocol ─────────────────────────────────
//
// Protocol messages for direct WebRTC data channel synchronization.
// Handshake is symmetric:
//   1. Connection accepted -> Receiver sends { type: "challenge", nonce }
//   2. Dialer responds with sealed { type: "auth", proof, deviceId, name }
//   3. Receiver verifies auth proof -> responds with sealed { type: "welcome", proof, deviceId, name }
//   4. Both mark connection as authenticated!
//   5. Snapshot and deltas (upsert / remove) are exchanged over the active channel.

import type { SyncPayload } from "@/lib/sync";
import {
  encryptPayload,
  decryptPayload,
  createAuthProof,
  verifyAuthProof,
} from "./device-sync-cipher";

export type HandshakeChallenge = {
  type: "challenge";
  nonce: string;
};

export type HandshakeAuth = {
  type: "auth";
  proof: string;
  deviceId: string;
  name?: string;
};

export type HandshakeWelcome = {
  type: "welcome";
  proof: string;
  deviceId: string;
  name?: string;
};

export type SyncSnapshotMessage = {
  type: "snapshot";
  payload: SyncPayload;
  timestamp: number;
};

export type SyncUpsertMessage = {
  type: "upsert";
  table: string;
  record: Record<string, unknown>;
  timestamp: number;
  deviceId: string;
};

export type SyncRemoveMessage = {
  type: "remove";
  table: string;
  key: string;
  timestamp: number;
  deviceId: string;
};

export type SyncPingMessage = {
  type: "ping";
  t: number;
};

export type SyncPongMessage = {
  type: "pong";
  t: number;
};

export type SyncInnerMessage =
  | HandshakeAuth
  | HandshakeWelcome
  | SyncSnapshotMessage
  | SyncUpsertMessage
  | SyncRemoveMessage
  | SyncPingMessage
  | SyncPongMessage;

export type SealedEnvelope = {
  encrypted: string;
};

export type WireMessage = HandshakeChallenge | SealedEnvelope;

/**
 * Creates an unencrypted challenge message with a random nonce.
 */
export function createChallenge(): HandshakeChallenge {
  const nonce =
    typeof crypto !== "undefined" && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(16)))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("")
      : `nonce_${Math.random().toString(36).slice(2)}_${Date.now()}`;
  return { type: "challenge", nonce };
}

/**
 * Encrypt and wrap an inner message into a sealed envelope.
 */
export function sealMessage(key: Uint8Array, message: SyncInnerMessage): SealedEnvelope {
  const json = JSON.stringify(message);
  const encrypted = encryptPayload(key, json);
  return { encrypted };
}

/**
 * Decrypt and parse an inner message from a sealed envelope.
 * Returns null if authentication or JSON parsing fails.
 */
export function unsealMessage(key: Uint8Array, envelope: SealedEnvelope): SyncInnerMessage | null {
  try {
    const plainBytes = decryptPayload(key, envelope.encrypted);
    if (!plainBytes) return null;
    const json = new TextDecoder().decode(plainBytes);
    return JSON.parse(json) as SyncInnerMessage;
  } catch {
    return null;
  }
}

export { createAuthProof, verifyAuthProof };
