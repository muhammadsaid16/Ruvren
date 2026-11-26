import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { soundscape } from "./soundscape";

describe("SoundscapeEngine", () => {
  beforeEach(() => {
    soundscape.stop();
  });

  afterEach(() => {
    soundscape.stop();
  });

  it("initializes with Silence and default volume", () => {
    expect(soundscape.currentName).toBe("Silence");
    expect(soundscape.volume).toBeGreaterThan(0);
    expect(soundscape.volume).toBeLessThanOrEqual(1);
  });

  it("clamps volume properly between 0 and 1", () => {
    soundscape.setVolume(1.5);
    expect(soundscape.volume).toBe(1);

    soundscape.setVolume(-0.5);
    expect(soundscape.volume).toBe(0);

    soundscape.setVolume(0.7);
    expect(soundscape.volume).toBe(0.7);
  });

  it("sets currentName to Silence when stopped", () => {
    soundscape.currentName = "Waves";
    soundscape.stop();
    expect(soundscape.currentName).toBe("Silence");
  });

  it("handles Silence cleanly without error", () => {
    soundscape.play("Silence");
    expect(soundscape.currentName).toBe("Silence");
  });

  it("can preload all sounds without throwing", () => {
    expect(() => soundscape.preloadAll()).not.toThrow();
  });

  it("notifies external-play hooks when a real sound starts, never for Silence", () => {
    const calls: string[] = [];
    const off = soundscape.onExternalPlay(() => calls.push("started"));

    soundscape.play("Silence");
    expect(calls).toHaveLength(0);

    soundscape.play("Rain");
    expect(calls).toEqual(["started"]);

    off(); // unsubscribed hooks stay quiet
    soundscape.play("Waves");
    expect(calls).toEqual(["started"]);
    soundscape.stop();
  });
});
