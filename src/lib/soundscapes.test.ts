import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { soundscape } from "./soundscape";
import { startNoise, stopNoise, getActiveNoise } from "./soundscapes";

// The noise types are synthesized by the shared SoundscapeEngine (Web Audio,
// zero files). These tests pin the control surface: right name mapping,
// volume clamping, clean stop, and no crash in a non-browser environment.
describe("soundscapes noise controls", () => {
  beforeEach(() => {
    stopNoise();
  });

  afterEach(() => {
    stopNoise();
  });

  it("starts the requested noise type", () => {
    startNoise("white", 0.5);
    expect(soundscape.currentName).toBe("White");
    expect(getActiveNoise()).toBe("white");
    expect(soundscape.volume).toBe(0.5);
  });

  it("defaults to brown noise at 0.6 volume", () => {
    startNoise();
    expect(soundscape.currentName).toBe("Brown");
    expect(getActiveNoise()).toBe("brown");
    expect(soundscape.volume).toBeCloseTo(0.6);
  });

  it("clamps volume into 0..1 and treats a non-finite volume as the default", () => {
    startNoise("pink", 4);
    expect(soundscape.volume).toBe(1);

    startNoise("pink", -3);
    expect(soundscape.volume).toBe(0);

    startNoise("pink", NaN);
    expect(soundscape.volume).toBeCloseTo(0.6);
  });

  it("stops cleanly and reports silence", () => {
    startNoise("brown", 0.4);
    stopNoise();
    expect(soundscape.currentName).toBe("Silence");
    expect(getActiveNoise()).toBeNull();
  });

  it("reports null for non-noise soundscapes", () => {
    soundscape.currentName = "Café";
    expect(getActiveNoise()).toBeNull();
  });
});
