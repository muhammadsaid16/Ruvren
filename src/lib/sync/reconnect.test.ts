import { describe, it, expect } from "vitest";
import {
  BROKER_BACKOFF,
  LINK_BACKOFF,
  backoffDelay,
  reconnectDelay,
} from "./reconnect";

describe("P2P Reconnect Backoff Ladder", () => {
  it("comes back fast for a link that dropped while working", () => {
    expect(reconnectDelay(0, false)).toBe(LINK_BACKOFF.baseMs);
    expect(reconnectDelay(1, false)).toBe(3750);
    expect(reconnectDelay(2, false)).toBe(5625);
  });

  it("never waits longer than LINK_BACKOFF.maxMs", () => {
    expect(reconnectDelay(30, false)).toBe(LINK_BACKOFF.maxMs);
  });

  it("waits much longer when broker is blocked (HTTP 429 / refusal)", () => {
    expect(reconnectDelay(0, true)).toBe(BROKER_BACKOFF.baseMs);
    expect(reconnectDelay(1, true)).toBe(30000);
    expect(reconnectDelay(2, true)).toBe(60000);
  });

  it("never waits longer than BROKER_BACKOFF.maxMs", () => {
    expect(reconnectDelay(20, true)).toBe(BROKER_BACKOFF.maxMs);
  });

  it("handles negative attempts safely", () => {
    expect(backoffDelay(-5, LINK_BACKOFF)).toBe(LINK_BACKOFF.baseMs);
  });
});
