"use client";

import {
  createAudioContext,
  unlockAudioContext,
  createNoiseBuffer,
  createLoopingSource,
  type NoiseKind,
} from "./audio-utils";

// ─── Offline Multi-Track Sound Mixer ─────────────────────────────────────
// Six ambient tracks, each synthesized live by the Web Audio API: zero npm
// packages, zero network, fully offline. A track = one channel: source(s) ->
// channel GainNode (user volume x mute) -> master Gain -> soft limiter ->
// destination, so several tracks mix simultaneously at independent levels.
//
// Why a second engine? lib/soundscape.ts plays ONE soundscape at a time
// (play() stops the previous one), which is right for the focus page's solo
// ambience but cannot mix. This one is a proper mixer. To keep the two from
// ever sounding together, starting this mixer silences the solo engine; the
// solo engine's own play() is unchanged (see note near beginPlayback).
//
// State model:
//   • track.isPlaying is INTENT ("this track belongs to my mix") and
//     persists across the master pause; audio on/off is master isPlaying.
//   • activePreset is DERIVED from the current mix on every commit, so any
//     manual tweak honestly clears it and re-applying a preset restores it.
//   • The mix (tracks, volumes, mutes, master volume, master play state)
//     is saved to localStorage and auto-resumes on the next session: state
//     is restored immediately, audio starts on the first user gesture
//     (browser autoplay policy), with an immediate attempt in case the
//     browser already allows it.
//
// Node/SSR safety: AudioContext is never created outside a browser; every
// state operation still works (tests drive the full mix logic headless) and
// snapshot audioState reports "none" until a context exists.

import { soundscape } from "@/lib/soundscape";
import type { TranslationKey } from "@/lib/i18n";

// ─── Public shapes ──────────────────────────────────────────────────────

export type TrackId = "rain" | "cafe" | "waves" | "fire" | "brown";

export interface TrackDef {
  id: TrackId;
  /** English display name; localize via nameKey. */
  name: string;
  nameKey: TranslationKey;
  /** Emoji icon, per the product spec (no component import in lib code). */
  icon: string;
}

export const MIXER_TRACKS: readonly TrackDef[] = [
  { id: "rain", name: "Rain & Storm", nameKey: "mixer.track.rain", icon: "🌧️" },
  { id: "cafe", name: "Cozy Cafe", nameKey: "mixer.track.cafe", icon: "☕" },
  { id: "waves", name: "Ocean Waves", nameKey: "mixer.track.waves", icon: "🌊" },
  { id: "fire", name: "Fireplace", nameKey: "mixer.track.fire", icon: "🪵" },
  { id: "brown", name: "Brown Noise", nameKey: "mixer.track.brown", icon: "🧠" },
];

const TRACK_IDS = MIXER_TRACKS.map((t) => t.id);
type TrackMap<T> = Record<TrackId, T>;

function isTrackId(v: string): v is TrackId {
  return (TRACK_IDS as string[]).includes(v);
}

export interface MixerPreset {
  id: string;
  name: string;
  nameKey: TranslationKey;
  /** Exact volumes for the tracks in the mix; every other track stops. */
  mix: Partial<TrackMap<number>>;
}

export const MIXER_PRESETS: readonly MixerPreset[] = [
  {
    id: "rainyCafe",
    name: "Rainy Cafe",
    nameKey: "mixer.preset.rainyCafe",
    mix: { rain: 0.7, cafe: 0.4 },
  },
  {
    id: "deepFocus",
    name: "Deep Focus",
    nameKey: "mixer.preset.deepFocus",
    mix: { brown: 0.8, rain: 0.3 },
  },
  {
    id: "midnightStudy",
    name: "Midnight Study",
    nameKey: "mixer.preset.midnightStudy",
    mix: { fire: 0.6, waves: 0.3 },
  },
];

export interface MixerTrack extends TrackDef {
  volume: number;
  /** Intent: the track is part of the mix (see header). */
  isPlaying: boolean;
  isMuted: boolean;
}

/** "none" = no AudioContext yet (SSR, server tests, or pre-gesture). */
export type MixerAudioState = "none" | "suspended" | "running" | "closed";

export interface MixerSnapshot {
  tracks: MixerTrack[];
  masterVolume: number;
  /** Master play/pause. */
  isPlaying: boolean;
  activePreset: string | null;
  audioState: MixerAudioState;
}

// ─── Persistence (module-owned key, per storage-keys.ts convention) ─────

const STORAGE_KEY = "ruvren:sound_mixer";
const PERSIST_VERSION = 1;
const DEFAULT_VOLUME = 0.6;

interface PersistedTrack {
  volume?: number;
  isPlaying?: boolean;
  isMuted?: boolean;
}
interface PersistedShape {
  v?: number;
  masterVolume?: number;
  isPlaying?: boolean;
  tracks?: Record<string, PersistedTrack>;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function defaultTrackState(): TrackMap<TrackState> {
  const state = {} as TrackMap<TrackState>;
  for (const id of TRACK_IDS) state[id] = { volume: DEFAULT_VOLUME, isPlaying: false, isMuted: false };
  return state;
}

interface TrackState {
  volume: number;
  isPlaying: boolean;
  isMuted: boolean;
}

// ─── Pure snapshot helpers ──────────────────────────────────────────────

function approx(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.001;
}

/** The preset whose mix exactly matches the current one, else null. */
function derivePreset(states: TrackMap<TrackState>): string | null {
  for (const preset of MIXER_PRESETS) {
    const ids = Object.keys(preset.mix) as TrackId[];
    const playing = TRACK_IDS.filter((id) => states[id].isPlaying);
    if (playing.length !== ids.length) continue;
    const matches = ids.every((id) => {
      const s = states[id];
      return s.isPlaying && !s.isMuted && approx(s.volume, preset.mix[id] ?? -1);
    });
    if (matches) return preset.id;
  }
  return null;
}

function makeSnapshot(
  states: TrackMap<TrackState>,
  masterVolume: number,
  isPlaying: boolean,
  audioState: MixerAudioState
): MixerSnapshot {
  return {
    tracks: MIXER_TRACKS.map((def) => ({ ...def, ...states[def.id] })),
    masterVolume,
    isPlaying,
    activePreset: derivePreset(states),
    audioState,
  };
}

function defaultTrackStateMap(): TrackMap<TrackState> {
  return defaultTrackState();
}

/** SSR snapshot: defaults, never reads storage (storage is a browser API). */
const SERVER_SNAPSHOT: MixerSnapshot = makeSnapshot(
  defaultTrackStateMap(),
  DEFAULT_VOLUME,
  false,
  "none"
);

// ─── Audio helpers (all require a live AudioContext) ────────────────────

function makeNoiseBuffer(ctx: AudioContext, kind: NoiseKind): AudioBuffer {
  return createNoiseBuffer(ctx, kind, 4);
}

function loopSource(ctx: AudioContext, buf: AudioBuffer): AudioBufferSourceNode {
  return createLoopingSource(ctx, buf);
}

function biquad(
  ctx: AudioContext,
  type: BiquadFilterType,
  frequency: number,
  Q = 0.7
): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = Q;
  return f;
}

function gain(ctx: AudioContext, value: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  return g;
}

/** One-shot noise burst (rain droplets, fire crackle, drum hits). */
function noiseBurst(
  ctx: AudioContext,
  noise: AudioBuffer,
  out: AudioNode,
  opts: {
    at: number;
    duration: number;
    peak: number;
    filter: BiquadFilterType;
    freq: number;
    Q: number;
    rate?: number;
  }
): void {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  if (opts.rate) src.playbackRate.value = opts.rate;
  const f = biquad(ctx, opts.filter, opts.freq, opts.Q);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, opts.at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, opts.peak), opts.at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, opts.at + opts.duration);
  src.connect(f).connect(g).connect(out);
  src.start(opts.at);
  src.stop(opts.at + opts.duration + 0.02);
}

interface ChannelResources {
  white: () => AudioBuffer;
  brown: () => AudioBuffer;
  pink: () => AudioBuffer;
}

interface ChannelHandle {
  gainNode: GainNode;
  dispose: () => void;
}

// ─── Per-track channel builders ─────────────────────────────────────────
// Each builder connects its sources into `out` and returns a disposer that
// stops everything it owns. Wall-clock timers (droplets, crackle, clinks)
// all guard on ctx.state === "running": while the master is
// paused the context is suspended, and scheduling into a frozen timeline
// would pile every event onto the same instant for a burst on resume.

function buildBrownChannel(ctx: AudioContext, out: AudioNode, res: ChannelResources): () => void {
  const src = loopSource(ctx, res.brown());
  const lp = biquad(ctx, "lowpass", 750, 0.5);
  const hp = biquad(ctx, "highpass", 28, 0.5);
  const g = gain(ctx, 0.55);
  src.connect(lp).connect(hp).connect(g).connect(out);
  return () => {
    try { src.stop(); } catch { /* already stopped */ }
    src.disconnect(); lp.disconnect(); hp.disconnect(); g.disconnect();
  };
}

function buildRainChannel(ctx: AudioContext, out: AudioNode, res: ChannelResources): () => void {
  const white = res.white();
  const src = loopSource(ctx, white);
  const lp = biquad(ctx, "lowpass", 1500, 0.6);
  const g = gain(ctx, 0.26);
  src.connect(lp).connect(g).connect(out);

  const timer = setInterval(() => {
    if (ctx.state !== "running") return;
    const drops = Math.random() < 0.6 ? 1 : 2;
    for (let i = 0; i < drops; i++) {
      noiseBurst(ctx, white, out, {
        at: ctx.currentTime + Math.random() * 0.1,
        duration: 0.03 + Math.random() * 0.035,
        peak: 0.02 + Math.random() * 0.025,
        filter: "bandpass",
        freq: 2200 + Math.random() * 3200,
        Q: 8,
        rate: 0.8 + Math.random() * 0.6,
      });
    }
  }, 140);

  return () => {
    clearInterval(timer);
    try { src.stop(); } catch { /* already stopped */ }
    src.disconnect(); lp.disconnect(); g.disconnect();
  };
}

function buildCafeChannel(ctx: AudioContext, out: AudioNode, res: ChannelResources): () => void {
  const rumble = loopSource(ctx, res.brown());
  const rlp = biquad(ctx, "lowpass", 420, 0.5);
  const rg = gain(ctx, 0.3);
  rumble.connect(rlp).connect(rg).connect(out);

  const murmur = loopSource(ctx, res.pink());
  const mbp = biquad(ctx, "bandpass", 820, 1.4);
  const mg = gain(ctx, 0.12);
  murmur.connect(mbp).connect(mg).connect(out);

  // Slow amplitude sway so the murmur breathes instead of sitting flat.
  const lfo = ctx.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 0.18;
  const lfoDepth = gain(ctx, 0.04);
  lfo.connect(lfoDepth).connect(mg.gain);
  lfo.start();

  const timer = setInterval(() => {
    if (ctx.state !== "running" || Math.random() > 0.35) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 2100 + Math.random() * 1200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.03, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.12);
  }, 2200);

  return () => {
    clearInterval(timer);
    try { lfo.stop(); } catch { /* already stopped */ }
    for (const n of [rumble, murmur]) {
      try { n.stop(); } catch { /* already stopped */ }
      n.disconnect();
    }
    lfo.disconnect(); lfoDepth.disconnect();
    rlp.disconnect(); rg.disconnect(); mbp.disconnect(); mg.disconnect();
  };
}

function buildWavesChannel(ctx: AudioContext, out: AudioNode, res: ChannelResources): () => void {
  // Rolling swell: brown noise with the lowpass cutoff breathing in time.
  const swell = loopSource(ctx, res.brown());
  const lp = biquad(ctx, "lowpass", 280, 0.6);
  const swellGain = gain(ctx, 0.4);
  swell.connect(lp).connect(swellGain).connect(out);

  const swellLfo = ctx.createOscillator();
  swellLfo.type = "sine";
  swellLfo.frequency.value = 0.11;
  const swellDepth = gain(ctx, 150);
  swellLfo.connect(swellDepth).connect(lp.frequency);
  swellLfo.start();

  // Surf shimmer over the crest of each wave.
  const surf = loopSource(ctx, res.pink());
  const bp = biquad(ctx, "bandpass", 1100, 1.0);
  const surfGain = gain(ctx, 0.2);
  surf.connect(bp).connect(surfGain).connect(out);

  const surfLfo = ctx.createOscillator();
  surfLfo.type = "sine";
  surfLfo.frequency.value = 0.13;
  const surfDepth = gain(ctx, 250);
  surfLfo.connect(surfDepth).connect(bp.frequency);
  surfLfo.start();

  return () => {
    for (const n of [swell, surf]) {
      try { n.stop(); } catch { /* already stopped */ }
      n.disconnect();
    }
    for (const o of [swellLfo, surfLfo]) {
      try { o.stop(); } catch { /* already stopped */ }
      o.disconnect();
    }
    lp.disconnect(); swellGain.disconnect(); swellDepth.disconnect();
    bp.disconnect(); surfGain.disconnect(); surfDepth.disconnect();
  };
}

function buildFireChannel(ctx: AudioContext, out: AudioNode, res: ChannelResources): () => void {
  const brown = res.brown();
  const white = res.white();

  const rumble = loopSource(ctx, brown);
  const rlp = biquad(ctx, "lowpass", 200, 0.5);
  const rhp = biquad(ctx, "highpass", 28, 0.5);
  const rg = gain(ctx, 0.28);
  rumble.connect(rlp).connect(rhp).connect(rg).connect(out);

  const hiss = loopSource(ctx, res.pink());
  const hbp = biquad(ctx, "bandpass", 1600, 1.2);
  const hg = gain(ctx, 0.16);
  hiss.connect(hbp).connect(hg).connect(out);

  const crackle = () => {
    const count = Math.random() < 0.65 ? 1 : 2;
    for (let i = 0; i < count; i++) {
      noiseBurst(ctx, white, out, {
        at: ctx.currentTime + Math.random() * 0.05,
        duration: 0.015 + Math.random() * 0.04,
        peak: 0.03 + Math.random() * 0.07,
        filter: "bandpass",
        freq: 1800 + Math.random() * 3200,
        Q: 3 + Math.random() * 8,
      });
    }
  };

  const timer = setInterval(() => {
    if (ctx.state !== "running") return;
    crackle();
    if (Math.random() < 0.35) crackle();
  }, 160);

  return () => {
    clearInterval(timer);
    for (const n of [rumble, hiss]) {
      try { n.stop(); } catch { /* already stopped */ }
      n.disconnect();
    }
    rlp.disconnect(); rhp.disconnect(); rg.disconnect();
    hbp.disconnect(); hg.disconnect();
  };
}

const CHANNEL_BUILDERS: Record<
  TrackId,
  (ctx: AudioContext, out: AudioNode, res: ChannelResources) => () => void
> = {
  rain: buildRainChannel,
  cafe: buildCafeChannel,
  waves: buildWavesChannel,
  fire: buildFireChannel,
  brown: buildBrownChannel,
};

// ─── The engine ─────────────────────────────────────────────────────────

export class SoundMixerEngine {
  private readonly storageKey: string;
  private trackState: TrackMap<TrackState> = defaultTrackState();
  private masterVolumeState = DEFAULT_VOLUME;
  private masterPlaying = false;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channels = new Map<TrackId, ChannelHandle>();
  private noise: Partial<Record<NoiseKind, AudioBuffer>> = {};

  private listeners = new Set<() => void>();
  private snapshot: MixerSnapshot = SERVER_SNAPSHOT;
  private restored = false;
  private resumeArmed = false;

  constructor(storageKey: string = STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  /** Cached snapshot: same reference until the next commit (clock.ts rule). */
  getSnapshot = (): MixerSnapshot => {
    this.ensureRestored();
    return this.snapshot;
  };

  getServerSnapshot = (): MixerSnapshot => SERVER_SNAPSHOT;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  // ── Public state API (spec shape) ─────────────────────────────────────

  setTrackVolume(trackId: string, volume: number): void {
    this.ensureRestored();
    if (!isTrackId(trackId)) return;
    this.trackState[trackId].volume = clamp01(volume);
    this.applyChannelGain(trackId);
    this.commit();
  }

  toggleTrack(trackId: string): void {
    this.ensureRestored();
    if (!isTrackId(trackId)) return;
    const st = this.trackState[trackId];
    st.isPlaying = !st.isPlaying;
    if (st.isPlaying) {
      // Turning a track on always makes sound: this is a user gesture, so
      // it is also the moment to unlock a persisted mix.
      this.beginPlayback();
    } else {
      this.stopChannel(trackId);
    }
    this.commit();
  }

  toggleMute(trackId: string): void {
    this.ensureRestored();
    if (!isTrackId(trackId)) return;
    this.trackState[trackId].isMuted = !this.trackState[trackId].isMuted;
    this.applyChannelGain(trackId);
    this.commit();
  }

  setMasterVolume(volume: number): void {
    this.ensureRestored();
    this.masterVolumeState = clamp01(volume);
    this.applyMasterGain();
    this.commit();
  }

  togglePlay(): void {
    this.ensureRestored();
    if (this.masterPlaying) this.pausePlayback();
    else this.beginPlayback();
    this.commit();
  }

  applyPreset(presetId: string): void {
    this.ensureRestored();
    const preset = MIXER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    for (const id of TRACK_IDS) {
      const target = preset.mix[id];
      if (target !== undefined) {
        this.trackState[id] = { volume: clamp01(target), isPlaying: true, isMuted: false };
      } else {
        this.trackState[id].isPlaying = false;
      }
    }
    this.beginPlayback();
    this.commit();
  }

  stopAll(): void {
    this.ensureRestored();
    for (const id of TRACK_IDS) {
      this.trackState[id].isPlaying = false;
      this.stopChannel(id);
    }
    this.pausePlayback();
    this.commit();
  }

  // ── Session resume ────────────────────────────────────────────────────

  /**
   * Called once from the hook's effect. Restored mixes start their audio on
   * the first user gesture (autoplay policy) after an immediate attempt, so
   * a returning student hears their mix without hunting for a play button.
   * A mix the student paused stays paused across sessions.
   */
  armAutoResume(): void {
    if (this.resumeArmed || typeof document === "undefined") return;
    this.resumeArmed = true;
    this.ensureRestored();

    const onGesture = () => {
      document.removeEventListener("pointerdown", onGesture);
      document.removeEventListener("keydown", onGesture);
      this.tryResumeIntended();
    };

    const wantsAudio =
      this.masterPlaying && TRACK_IDS.some((id) => this.trackState[id].isPlaying);
    if (wantsAudio) {
      // Often already allowed (previous interaction with this origin).
      this.tryResumeIntended();
      document.addEventListener("pointerdown", onGesture, { once: false });
      document.addEventListener("keydown", onGesture, { once: false });
    }
  }

  private tryResumeIntended(): void {
    const wantsAudio =
      this.masterPlaying && TRACK_IDS.some((id) => this.trackState[id].isPlaying);
    if (!wantsAudio) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (ctx.state !== "running") {
      void ctx.resume().then(
        () => this.commit(),
        () => { /* still blocked; the next gesture tries again */ }
      );
    }
    for (const id of TRACK_IDS) {
      if (this.trackState[id].isPlaying) this.startChannel(id);
    }
    this.commit();
  }

  // ── Playback plumbing ─────────────────────────────────────────────────

  private beginPlayback(): void {
    this.masterPlaying = true;
    const ctx = this.ensureCtx();
    if (!ctx) return; // non-browser: intent state still updates
    if (ctx.state !== "running") {
      void ctx.resume().then(
        () => this.commit(),
        () => { /* gesture will unlock it */ }
      );
    }
    // Never two ambiences at once: silence the solo SoundscapeEngine.
    // (Its own play() is not edited to stop US in return: that would put a
    // circular import between the two engines, and the focus page, the one
    // surface that drives it, is not where this mixer is mounted.)
    try { soundscape.stop(); } catch { /* engine not ready */ }
    for (const id of TRACK_IDS) {
      if (this.trackState[id].isPlaying) this.startChannel(id);
      else this.stopChannel(id);
    }
  }

  /**
   * Another audio surface just started (the focus page's solo soundscape).
   * Duck out so two ambiences never stack. Track intent survives, so one
   * tap on the mixer's play/pause brings the exact same mix back.
   */
  handleExternalPlay(): void {
    if (!this.masterPlaying) return;
    this.pausePlayback();
    this.commit();
  }

  private pausePlayback(): void {
    this.masterPlaying = false;
    if (this.ctx && this.ctx.state === "running") {
      void this.ctx.suspend().then(
        () => this.commit(),
        () => { /* nothing to do */ }
      );
    }
  }

  private ensureCtx(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === "undefined") return null;
    const ctx = createAudioContext();
    if (!ctx) return null;

    void unlockAudioContext(ctx);

    const master = ctx.createGain();
    master.gain.value = this.masterVolumeState;
    // Soft limiter: six tracks at full tilt should gel, not clip.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 30;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.01;
    limiter.release.value = 0.15;
    master.connect(limiter).connect(ctx.destination);

    this.ctx = ctx;
    this.masterGain = master;
    return ctx;
  }

  private noiseBuffer(kind: NoiseKind): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    if (!this.noise[kind]) this.noise[kind] = makeNoiseBuffer(ctx, kind);
    return this.noise[kind] ?? null;
  }

  private startChannel(id: TrackId): void {
    if (this.channels.has(id)) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.masterGain) return;

    const channelGain = gain(ctx, this.effectiveGain(id));
    channelGain.connect(this.masterGain);

    const res: ChannelResources = {
      white: () => this.noiseBuffer("white")!,
      brown: () => this.noiseBuffer("brown")!,
      pink: () => this.noiseBuffer("pink")!,
    };
    // A missing buffer (context died mid-flight) must not kill the mixer.
    if (!res.white() || !res.brown() || !res.pink()) {
      channelGain.disconnect();
      return;
    }

    let dispose: () => void;
    try {
      dispose = CHANNEL_BUILDERS[id](ctx, channelGain, res);
    } catch {
      channelGain.disconnect();
      return;
    }
    this.channels.set(id, { gainNode: channelGain, dispose });
  }

  private stopChannel(id: TrackId): void {
    const handle = this.channels.get(id);
    if (!handle) return;
    this.channels.delete(id);
    try { handle.dispose(); } catch { /* best effort teardown */ }
    try { handle.gainNode.disconnect(); } catch { /* already gone */ }
  }

  private effectiveGain(id: TrackId): number {
    const st = this.trackState[id];
    return st.isMuted ? 0 : st.volume;
  }

  private applyChannelGain(id: TrackId): void {
    const handle = this.channels.get(id);
    if (!handle || !this.ctx) return;
    const target = Math.max(0.0001, this.effectiveGain(id));
    if (this.ctx.state === "running") {
      handle.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    } else {
      handle.gainNode.gain.value = target;
    }
  }

  private applyMasterGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const target = Math.max(0.0001, this.masterVolumeState);
    if (this.ctx.state === "running") {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    } else {
      this.masterGain.gain.value = target;
    }
  }

  // ── Snapshot / persistence ────────────────────────────────────────────

  private commit(): void {
    this.snapshot = this.buildSnapshot();
    this.persist();
    for (const listener of this.listeners) listener();
  }

  private buildSnapshot(): MixerSnapshot {
    // AudioContextState also has "interrupted" (Safari, e.g. a phone call
    // taking over audio) which behaves like "suspended" for the UI.
    const state = this.ctx?.state;
    const audioState: MixerAudioState = !this.ctx
      ? "none"
      : state === "running"
        ? "running"
        : state === "closed"
          ? "closed"
          : "suspended";
    return makeSnapshot(
      this.trackState,
      this.masterVolumeState,
      this.masterPlaying,
      audioState
    );
  }

  private ensureRestored(): void {
    if (this.restored) return;
    this.restored = true;
    this.readPersisted();
    this.snapshot = this.buildSnapshot();
  }

  private readPersisted(): void {
    if (typeof localStorage === "undefined") return;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(this.storageKey);
    } catch {
      return; // storage disabled (private mode): defaults are fine
    }
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as PersistedShape;
      if (!parsed || parsed.v !== PERSIST_VERSION) return;
      if (typeof parsed.masterVolume === "number") {
        this.masterVolumeState = clamp01(parsed.masterVolume);
      }
      if (typeof parsed.isPlaying === "boolean") this.masterPlaying = parsed.isPlaying;
      const tracks = parsed.tracks ?? {};
      for (const id of TRACK_IDS) {
        const t = tracks[id];
        if (!t) continue;
        if (typeof t.volume === "number") this.trackState[id].volume = clamp01(t.volume);
        if (typeof t.isPlaying === "boolean") this.trackState[id].isPlaying = t.isPlaying;
        if (typeof t.isMuted === "boolean") this.trackState[id].isMuted = t.isMuted;
      }
    } catch {
      // Corrupt payload: keep defaults rather than crashing the component.
    }
  }

  private persist(): void {
    if (typeof localStorage === "undefined") return;
    const tracks: Record<string, PersistedTrack> = {};
    for (const id of TRACK_IDS) {
      const st = this.trackState[id];
      tracks[id] = { volume: st.volume, isPlaying: st.isPlaying, isMuted: st.isMuted };
    }
    try {
      localStorage.setItem(
        this.storageKey,
        JSON.stringify({
          v: PERSIST_VERSION,
          masterVolume: this.masterVolumeState,
          isPlaying: this.masterPlaying,
          tracks,
        })
      );
    } catch {
      // Quota/privacy errors: the mix simply won't resume next session.
    }
  }
}

/** App-wide singleton (mirrors the soundscape engine's shape). */
export const soundMixer = new SoundMixerEngine();

// One-way coordination with the solo engine: when the focus page starts a
// soundscape, this mixer pauses instead of double-playing. Registered at
// module scope (engine -> engine only) so there is no import cycle; the
// reverse direction (mixer starting silences the solo engine) happens in
// beginPlayback above.
soundscape.onExternalPlay(() => soundMixer.handleExternalPlay());
