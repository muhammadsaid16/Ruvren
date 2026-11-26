// ─── First-attempt reliability ───────────────────────────────
// Regression: the sender revealed its code BEFORE its peer id was
// registered on the signaling server, so the first dial always came back
// peer-unavailable and only the second attempt, seconds later, worked.
// Nothing here talks to a server — the sequence is asserted structurally.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(
  resolve(process.cwd(), "src/lib/sync/p2p-peer.ts"),
  "utf8"
);

describe("sender reveals the code only once its peer is registered", () => {
  it("calls onWaiting inside peer.on('open'), not before it", () => {
    const sender = source.slice(
      source.indexOf("export function startSender"),
      source.indexOf("export interface ReceiveCallbacks")
    );
    const openAt = sender.indexOf('peer.on("open"');
    const waitingAt = sender.indexOf("callbacks.onWaiting()");
    expect(openAt).toBeGreaterThan(-1);
    expect(waitingAt).toBeGreaterThan(-1);
    expect(waitingAt).toBeGreaterThan(openAt);
  });

  it("registers the id derived from the code before announcing it", () => {
    const sender = source.slice(
      source.indexOf("export function startSender"),
      source.indexOf("export interface ReceiveCallbacks")
    );
    expect(sender).toContain("new Peer(buildPeerId(code)");
  });
});

describe("receiver keeps trying while the sender is not up yet", () => {
  it("re-dials on peer-unavailable instead of ending the attempt", () => {
    const receiver = source.slice(source.indexOf("export function startReceiver"));
    expect(receiver).toContain('type === "peer-unavailable"');
    expect(receiver).toContain("retryTimer = setTimeout(dial, PEER_RETRY_MS)");
    // The retry must stay inside the connect window.
    expect(receiver).toContain("connectTimeoutMs");
  });

  it("clears the retry timer when the session settles", () => {
    const receiver = source.slice(source.indexOf("export function startReceiver"));
    expect(receiver).toContain("if (retryTimer) clearTimeout(retryTimer)");
  });

  it("still fails fast on a genuine error", () => {
    const receiver = source.slice(source.indexOf("export function startReceiver"));
    // A non-availability error must not be swallowed by the retry loop.
    expect(receiver).toContain("finish(classifyError(err))");
  });
});