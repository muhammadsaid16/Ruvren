// ─── Success must not be overwritten by the close that follows ──
// Regression: after a successful merge the receiver delayed its teardown so
// the acknowledgement could flush. The sender closes as soon as it reads
// that acknowledgement, so the close landed INSIDE the grace window and was
// reported as "the other device disconnected" — on a sync that had worked.
// The outcome is now settled before the socket is released.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(resolve(process.cwd(), "src/lib/sync/p2p-peer.ts"), "utf8");
const receiver = source.slice(source.indexOf("export function startReceiver"));

describe("receiver settles its outcome before releasing the socket", () => {
  it("separates settling the outcome from tearing the socket down", () => {
    expect(receiver).toContain("const teardown = () => {");
    expect(receiver).toContain("const settle = () => {");
  });

  it("settles at the moment of success, then delays only the teardown", () => {
    const applied = receiver.indexOf("callbacks.onApplied(report)");
    const settle = receiver.indexOf("settle();", applied);
    const teardown = receiver.indexOf("setTimeout(teardown, ACK_FLUSH_MS)");
    expect(applied).toBeGreaterThan(-1);
    expect(settle).toBeGreaterThan(applied);
    expect(teardown).toBeGreaterThan(settle);
  });

  it("never calls onFailed on the success path", () => {
    const successPath = receiver.slice(receiver.indexOf("callbacks.onApplied(report)"));
    const nextFinish = successPath.indexOf("finish(");
    // Nothing between the success and the scheduled teardown may report a
    // failure — that is what produced the false disconnect.
    expect(nextFinish === -1 || nextFinish > successPath.indexOf("setTimeout(teardown")).toBe(true);
  });

  it("still treats a close before success as a genuine disconnect", () => {
    expect(receiver).toContain('conn.on("close", () => {');
    expect(receiver).toContain('if (!settled) finish("closed")');
  });
});

describe("sender confirms before it releases", () => {
  const sender = source.slice(
    source.indexOf("export function startSender"),
    source.indexOf("export interface ReceiveCallbacks")
  );

  it("settles synchronously when the acknowledgement arrives", () => {
    const ack = sender.indexOf("callbacks.onAck(report)");
    const finish = sender.indexOf("finish(null)", ack);
    expect(ack).toBeGreaterThan(-1);
    expect(finish).toBeGreaterThan(ack);
    // No grace window on the sender: it has nothing left to flush.
    expect(sender.slice(ack, finish)).not.toContain("setTimeout");
  });
});