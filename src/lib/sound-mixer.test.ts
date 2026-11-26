import { describe, it, expect, beforeEach } from "vitest";
import { SoundMixerEngine, soundMixer, MIXER_TRACKS, MIXER_PRESETS } from "./sound-mixer";
import { soundscape } from "./soundscape";

// Node has no AudioContext, which is exactly the environment these tests
// need: every state/mix/persistence path must work headless (the engine
// guards all graph creation) while audioState honestly reports "none".

const KEY = "test:sound-mixer";

function freshEngine(): SoundMixerEngine {
  localStorage.removeItem(KEY);
  return new SoundMixerEngine(KEY);
}

function persisted(): {
  masterVolume?: number;
  isPlaying?: boolean;
  tracks?: Record<string, { volume?: number; isPlaying?: boolean; isMuted?: boolean }>;
} | null {
  const raw = localStorage.getItem(KEY);
  return raw ? JSON.parse(raw) : null;
}

function track(engine: SoundMixerEngine, id: string) {
  const found = engine.getSnapshot().tracks.find((t) => t.id === id);
  if (!found) throw new Error(`no track ${id}`);
  return found;
}

beforeEach(() => {
  localStorage.removeItem(KEY);
});

describe("defaults & snapshots", () => {
  it("starts with all tracks silent at 0.6 and no active preset", () => {
    const engine = freshEngine();
    const snap = engine.getSnapshot();
    expect(snap.tracks).toHaveLength(MIXER_TRACKS.length);
    expect(snap.tracks.every((t) => t.volume === 0.6)).toBe(true);
    expect(snap.tracks.every((t) => !t.isPlaying && !t.isMuted)).toBe(true);
    expect(snap.masterVolume).toBe(0.6);
    expect(snap.isPlaying).toBe(false);
    expect(snap.activePreset).toBeNull();
    expect(snap.audioState).toBe("none"); // no AudioContext outside a browser
  });

  it("caches the snapshot: same reference until a commit moves it", () => {
    const engine = freshEngine();
    const first = engine.getSnapshot();
    expect(engine.getSnapshot()).toBe(first);

    engine.setTrackVolume("rain", 0.9);
    const second = engine.getSnapshot();
    expect(second).not.toBe(first);
    expect(engine.getSnapshot()).toBe(second);
  });

  it("notifies subscribers once per commit and stops after unsubscribe", () => {
    const engine = freshEngine();
    let calls = 0;
    const unsub = engine.subscribe(() => calls++);
    engine.setTrackVolume("rain", 0.5);
    expect(calls).toBe(1);
    unsub();
    engine.setTrackVolume("rain", 0.4);
    expect(calls).toBe(1);
  });
});

describe("setTrackVolume / master volume", () => {
  it("clamps track volume into 0..1 and persists it", () => {
    const engine = freshEngine();
    engine.setTrackVolume("rain", 1.5);
    expect(track(engine, "rain").volume).toBe(1);

    engine.setTrackVolume("rain", -3);
    expect(track(engine, "rain").volume).toBe(0);

    engine.setTrackVolume("rain", NaN);
    expect(track(engine, "rain").volume).toBe(0);

    engine.setTrackVolume("cafe", 0.42);
    expect(persisted()?.tracks?.cafe?.volume).toBeCloseTo(0.42);
  });

  it("ignores unknown track ids without committing", () => {
    const engine = freshEngine();
    let calls = 0;
    engine.subscribe(() => calls++);
    engine.setTrackVolume("thunder", 0.5);
    expect(calls).toBe(0);
  });

  it("clamps master volume and persists it", () => {
    const engine = freshEngine();
    engine.setMasterVolume(7);
    expect(engine.getSnapshot().masterVolume).toBe(1);
    engine.setMasterVolume(0.35);
    expect(engine.getSnapshot().masterVolume).toBeCloseTo(0.35);
    expect(persisted()?.masterVolume).toBeCloseTo(0.35);
  });
});

describe("per-track toggle & mute", () => {
  it("toggleTrack flips intent and starts playback (master on)", () => {
    const engine = freshEngine();
    engine.toggleTrack("brown");
    expect(track(engine, "brown").isPlaying).toBe(true);
    expect(engine.getSnapshot().isPlaying).toBe(true);

    engine.toggleTrack("brown");
    expect(track(engine, "brown").isPlaying).toBe(false);
  });

  it("toggleMute flips the mute flag without touching play intent", () => {
    const engine = freshEngine();
    engine.toggleTrack("fire");
    engine.toggleMute("fire");
    expect(track(engine, "fire").isMuted).toBe(true);
    expect(track(engine, "fire").isPlaying).toBe(true);
    engine.toggleMute("fire");
    expect(track(engine, "fire").isMuted).toBe(false);
  });

  it("togglePlay pauses and resumes the master without losing the mix", () => {
    const engine = freshEngine();
    engine.toggleTrack("rain");
    engine.togglePlay(); // pause
    expect(engine.getSnapshot().isPlaying).toBe(false);
    expect(track(engine, "rain").isPlaying).toBe(true); // intent survives
    engine.togglePlay(); // resume
    expect(engine.getSnapshot().isPlaying).toBe(true);
  });
});

describe("presets", () => {
  it("applies Rainy Cafe exactly (rain 70%, cafe 40%, rest stopped)", () => {
    const engine = freshEngine();
    engine.toggleTrack("waves"); // something playing beforehand
    engine.applyPreset("rainyCafe");

    expect(track(engine, "rain")).toMatchObject({ volume: 0.7, isPlaying: true, isMuted: false });
    expect(track(engine, "cafe")).toMatchObject({ volume: 0.4, isPlaying: true });
    expect(track(engine, "waves").isPlaying).toBe(false);
    expect(track(engine, "brown").isPlaying).toBe(false);
    expect(engine.getSnapshot().activePreset).toBe("rainyCafe");
    expect(engine.getSnapshot().isPlaying).toBe(true);
  });

  it("applies Deep Focus and Midnight Study with their exact mixes", () => {
    const engine = freshEngine();
    engine.applyPreset("deepFocus");
    expect(track(engine, "brown").volume).toBe(0.8);
    expect(track(engine, "rain").volume).toBe(0.3);
    expect(engine.getSnapshot().activePreset).toBe("deepFocus");

    engine.applyPreset("midnightStudy");
    expect(track(engine, "fire").volume).toBe(0.6);
    expect(track(engine, "waves").volume).toBe(0.3);
    expect(track(engine, "rain").isPlaying).toBe(false);
    expect(engine.getSnapshot().activePreset).toBe("midnightStudy");
  });

  it("clears activePreset the moment the mix stops matching, restores on re-apply", () => {
    const engine = freshEngine();
    engine.applyPreset("rainyCafe");
    engine.setTrackVolume("rain", 0.5);
    expect(engine.getSnapshot().activePreset).toBeNull();

    engine.applyPreset("rainyCafe");
    expect(engine.getSnapshot().activePreset).toBe("rainyCafe");
  });

  it("a muted preset track no longer counts as the preset", () => {
    const engine = freshEngine();
    engine.applyPreset("rainyCafe");
    engine.toggleMute("rain");
    expect(engine.getSnapshot().activePreset).toBeNull();
  });

  it("ignores unknown preset ids", () => {
    const engine = freshEngine();
    engine.applyPreset("rainyCafe");
    engine.applyPreset("does-not-exist");
    expect(engine.getSnapshot().activePreset).toBe("rainyCafe");
    expect(MIXER_PRESETS).toHaveLength(3);
  });
});

describe("stopAll", () => {
  it("stops every track, pauses the master and keeps volumes", () => {
    const engine = freshEngine();
    engine.applyPreset("deepFocus");
    engine.stopAll();

    const snap = engine.getSnapshot();
    expect(snap.tracks.every((t) => !t.isPlaying)).toBe(true);
    expect(snap.isPlaying).toBe(false);
    expect(snap.activePreset).toBeNull();
    expect(track(engine, "brown").volume).toBe(0.8); // volume is a preference
  });
});

describe("persistence", () => {
  it("restores the full mix in a new engine (next-session resume)", () => {
    const engineA = freshEngine();
    engineA.applyPreset("midnightStudy");
    engineA.setMasterVolume(0.35);

    const engineB = new SoundMixerEngine(KEY);
    const snap = engineB.getSnapshot();
    expect(track(engineB, "fire")).toMatchObject({ volume: 0.6, isPlaying: true });
    expect(track(engineB, "waves")).toMatchObject({ volume: 0.3, isPlaying: true });
    expect(snap.masterVolume).toBeCloseTo(0.35);
    expect(snap.isPlaying).toBe(true); // a paused mix would restore false
    expect(snap.activePreset).toBe("midnightStudy"); // derived, not trusted
  });

  it("restores a paused mix as paused", () => {
    const engineA = freshEngine();
    engineA.toggleTrack("rain");
    engineA.togglePlay(); // master paused
    expect(persisted()?.isPlaying).toBe(false);

    const engineB = new SoundMixerEngine(KEY);
    expect(engineB.getSnapshot().isPlaying).toBe(false);
    expect(track(engineB, "rain").isPlaying).toBe(true);
  });

  it("survives a corrupt or wrong-version payload", () => {
    localStorage.setItem(KEY, "{not json");
    expect(() => new SoundMixerEngine(KEY).getSnapshot()).not.toThrow();
    expect(new SoundMixerEngine(KEY).getSnapshot().tracks).toHaveLength(MIXER_TRACKS.length);

    localStorage.setItem(KEY, JSON.stringify({ v: 99, masterVolume: 0.1 }));
    expect(new SoundMixerEngine(KEY).getSnapshot().masterVolume).toBe(0.6);
  });

  it("armAutoResume is a no-op outside the browser", () => {
    const engine = freshEngine();
    expect(() => engine.armAutoResume()).not.toThrow();
  });
});

describe("cross-engine coordination", () => {
  it("ducks the mixer out when the solo soundscape starts, keeping mix intent", () => {
    // sound-mixer registers itself into soundscape's external-play hook at
    // module load, so a solo sound taking the output pauses the mixer
    // instead of the two stacking.
    soundMixer.toggleTrack("brown");
    expect(soundMixer.getSnapshot().isPlaying).toBe(true);

    soundscape.play("Rain");

    const snap = soundMixer.getSnapshot();
    expect(snap.isPlaying).toBe(false); // master paused
    expect(snap.tracks.find((t) => t.id === "brown")?.isPlaying).toBe(true); // intent kept

    soundMixer.stopAll();
    localStorage.removeItem("ruvren:sound_mixer"); // leave the default key clean
    soundscape.stop();
  });
});
