"use client";

// ─── Soundscape engine — authentic ambient audio & focus soundscapes ────
// Uses studio-quality, seamless, authentic ambient field recordings:
//   Waves   — real ocean waves & surf washing on shore (/sounds/waves.mp3)
//   Café    — real cozy coffee shop ambient chatter & murmur (/sounds/cafe.mp3)
//   Fire    — real crackling fireplace & hearth wood embers (/sounds/fire.mp3)
//   Rain    — real soothing light rainfall & window patter (/sounds/rain.mp3)
//   Wind    — real natural mountain breeze & forest wind (/sounds/wind.mp3)
//   White   — flat-spectrum white noise for deep masking
//   Brown   — deep low-end rumble for intense focus
//   Pink    — natural 1/f acoustic noise
//
// Dual-engine design:
// 1. HTML5 Audio elements for instant streaming and bulletproof cross-browser playback.
// 2. High-quality Web Audio procedural synthesis as an immediate offline fallback
//    and for pure mathematical noise curves (White, Brown, Pink).

import { createAudioContext, unlockAudioContext, createNoiseBuffer } from "./audio-utils";

export type SoundscapeName =
  | "Silence"
  | "White"
  | "Brown"
  | "Pink"
  | "Rain"
  | "Café"
  | "Waves"
  | "Fire"
  | "Wind";

type Stoppable = { stop: () => void };

const AUDIO_FILES: Partial<Record<SoundscapeName, { path: string; gain: number }>> = {
  Waves: { path: "/sounds/waves.mp3", gain: 0.9 },
  Café: { path: "/sounds/cafe.mp3", gain: 0.8 },
  Fire: { path: "/sounds/fire.mp3", gain: 0.95 },
  Rain: { path: "/sounds/rain.mp3", gain: 0.85 },
  Wind: { path: "/sounds/wind.mp3", gain: 0.75 },
};

class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private stoppables: Stoppable[] = [];
  private whiteBuf: AudioBuffer | null = null;
  private brownBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;

  private activeAudio: HTMLAudioElement | null = null;
  private audioElements = new Map<SoundscapeName, HTMLAudioElement>();

  currentName: SoundscapeName = "Silence";
  volume = 0.8;

  // ─── Cross-engine coordination ──────────────────────────────────────
  // Hooks fired when a REAL soundscape starts (never for Silence). The
  // multi-track mixer (lib/sound-mixer.ts) registers here so it can duck
  // out instead of two ambiences stacking. Registration is one-way
  // (mixer -> this engine), which is what keeps the import graph acyclic.
  private externalPlayHooks = new Set<() => void>();

  onExternalPlay(hook: () => void): () => void {
    this.externalPlayHooks.add(hook);
    return () => {
      this.externalPlayHooks.delete(hook);
    };
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      this.ctx = createAudioContext();
    }
    if (this.ctx) {
      void unlockAudioContext(this.ctx);
    }
    return this.ctx;
  }

  // ─── Audio preloading ─────────────────────────────────────────────

  public preloadAll(): void {
    if (typeof window === "undefined" || typeof Audio === "undefined") return;
    for (const [name, meta] of Object.entries(AUDIO_FILES) as [SoundscapeName, { path: string; gain: number }][]) {
      if (!this.audioElements.has(name)) {
        try {
          const el = new Audio(meta.path);
          el.loop = true;
          el.preload = "auto";
          this.audioElements.set(name, el);
        } catch {
          /* ignore */
        }
      }
    }
  }

  // ─── Noise Buffer Helpers ─────────────────────────────────────────

  private noiseBuffer(kind: "white" | "brown" | "pink"): AudioBuffer {
    const ctx = this.ensureCtx()!;
    return createNoiseBuffer(ctx, kind, 2);
  }

  private loopNoise(kind: "white" | "brown" | "pink"): AudioBufferSourceNode {
    const ctx = this.ensureCtx()!;
    if (kind === "white" && !this.whiteBuf) this.whiteBuf = this.noiseBuffer("white");
    if (kind === "brown" && !this.brownBuf) this.brownBuf = this.noiseBuffer("brown");
    if (kind === "pink" && !this.pinkBuf) this.pinkBuf = this.noiseBuffer("pink");
    const src = ctx.createBufferSource();
    src.buffer =
      kind === "white" ? this.whiteBuf! : kind === "brown" ? this.brownBuf! : this.pinkBuf!;
    src.loop = true;
    this.stoppables.push(src);
    return src;
  }

  private filter(
    type: BiquadFilterType,
    frequency: number,
    Q = 0.7
  ): BiquadFilterNode {
    const ctx = this.ensureCtx()!;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  }

  private gain(value: number): GainNode {
    const ctx = this.ensureCtx()!;
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  }

  // ─── Procedural Synthesis Recipes ─────────────────────────────────

  private buildWhite(out: GainNode) {
    const src = this.loopNoise("white");
    const g = this.gain(0.18);
    src.connect(g).connect(out);
    src.start();
  }

  private buildBrown(out: GainNode) {
    const src = this.loopNoise("brown");
    const lp = this.filter("lowpass", 750, 0.5);
    const hp = this.filter("highpass", 28, 0.5);
    const g = this.gain(0.55);
    src.connect(lp).connect(hp).connect(g).connect(out);
    src.start();
  }

  private buildPink(out: GainNode) {
    const src = this.loopNoise("pink");
    const g = this.gain(0.42);
    src.connect(g).connect(out);
    src.start();
  }

  private buildFire(out: GainNode) {
    const ctx = this.ensureCtx()!;
    const rumble = this.loopNoise("brown");
    const rlp = this.filter("lowpass", 200, 0.5);
    const rg = this.gain(0.28);
    rumble.connect(rlp).connect(rg).connect(out);
    rumble.start();

    const hiss = this.loopNoise("pink");
    const hbp = this.filter("bandpass", 1600, 1.2);
    const hg = this.gain(0.16);
    hiss.connect(hbp).connect(hg).connect(out);
    hiss.start();

    const crackle = () => {
      const t = ctx.currentTime;
      const s = ctx.createBufferSource();
      s.buffer = this.pinkBuf ?? this.noiseBuffer("pink");
      const bp = this.filter("bandpass", 1800 + Math.random() * 3200, 5 + Math.random() * 6);
      const cg = ctx.createGain();
      const peak = 0.03 + Math.random() * 0.08;
      const dur = 0.015 + Math.random() * 0.035;
      cg.gain.setValueAtTime(0.0001, t);
      cg.gain.exponentialRampToValueAtTime(peak, t + 0.002);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(bp).connect(cg).connect(out);
      s.start(t);
      s.stop(t + dur + 0.01);
    };

    this.timers.push(
      setInterval(() => {
        if (Math.random() < 0.65) crackle();
        if (Math.random() < 0.35) crackle();
      }, 160)
    );
  }

  private buildWind(out: GainNode) {
    const ctx = this.ensureCtx()!;
    const src = this.loopNoise("pink");
    const bp = this.filter("bandpass", 650, 1.2);
    const g = this.gain(0.28);

    const lfo1 = ctx.createOscillator();
    lfo1.type = "sine";
    lfo1.frequency.value = 0.12;
    const d1 = this.gain(200);
    lfo1.connect(d1).connect(bp.frequency);
    lfo1.start();
    this.stoppables.push(lfo1);

    const lfo2 = ctx.createOscillator();
    lfo2.type = "sine";
    lfo2.frequency.value = 0.07;
    const d2 = this.gain(0.15);
    lfo2.connect(d2).connect(g.gain);
    lfo2.start();
    this.stoppables.push(lfo2);

    src.connect(bp).connect(g).connect(out);
    src.start();
  }

  private buildRain(out: GainNode) {
    const ctx = this.ensureCtx()!;
    const bed = this.loopNoise("white");
    const lp = this.filter("lowpass", 1500, 0.6);
    const bg = this.gain(0.24);
    bed.connect(lp).connect(bg).connect(out);
    bed.start();

    const droplet = () => {
      const t = ctx.currentTime;
      const s = ctx.createBufferSource();
      s.buffer = this.whiteBuf ?? this.noiseBuffer("white");
      const bp = this.filter("bandpass", 2200 + Math.random() * 3200, 8);
      const dg = ctx.createGain();
      const dur = 0.03 + Math.random() * 0.05;
      dg.gain.setValueAtTime(0.0001, t);
      dg.gain.exponentialRampToValueAtTime(0.025 + Math.random() * 0.035, t + 0.004);
      dg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(bp).connect(dg).connect(out);
      s.start(t);
      s.stop(t + dur + 0.02);
    };

    this.timers.push(
      setInterval(() => {
        if (Math.random() < 0.6) droplet();
        if (Math.random() < 0.3) droplet();
      }, 140)
    );
  }

  private buildCafe(out: GainNode) {
    const ctx = this.ensureCtx()!;
    const rumble = this.loopNoise("brown");
    const rlp = this.filter("lowpass", 420, 0.5);
    const rg = this.gain(0.3);
    rumble.connect(rlp).connect(rg).connect(out);
    rumble.start();

    const murmur = this.loopNoise("pink");
    const mbp = this.filter("bandpass", 820, 1.4);
    const mg = this.gain(0.12);
    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.18;
    const lfoD = this.gain(0.04);
    lfo.connect(lfoD).connect(mg.gain);
    lfo.start();
    this.stoppables.push(lfo);
    murmur.connect(mbp).connect(mg).connect(out);
    murmur.start();

    const clink = () => {
      const t = ctx.currentTime;
      const freq = 2100 + Math.random() * 1200;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, t);
      cg.gain.exponentialRampToValueAtTime(0.012 + Math.random() * 0.01, t + 0.004);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      osc.connect(cg).connect(out);
      osc.start(t);
      osc.stop(t + 0.1);
    };

    this.timers.push(
      setInterval(() => {
        if (Math.random() < 0.35) clink();
      }, 2200)
    );
  }

  private buildWaves(out: GainNode) {
    const ctx = this.ensureCtx()!;
    const swell = this.loopNoise("brown");
    const lp = this.filter("lowpass", 280, 0.5);
    const swellGain = this.gain(0.38);

    const lfo1 = ctx.createOscillator();
    lfo1.type = "sine";
    lfo1.frequency.value = 0.11;
    const depth1 = this.gain(0.24);
    lfo1.connect(depth1).connect(swellGain.gain);
    lfo1.start();
    this.stoppables.push(lfo1);

    swell.connect(lp).connect(swellGain).connect(out);
    swell.start();

    const surf = this.loopNoise("pink");
    const bp = this.filter("bandpass", 1100, 1.0);
    const surfGain = this.gain(0.2);

    const lfo2 = ctx.createOscillator();
    lfo2.type = "sine";
    lfo2.frequency.value = 0.11;
    const depth2 = this.gain(0.16);
    lfo2.connect(depth2).connect(surfGain.gain);
    lfo2.start();
    this.stoppables.push(lfo2);

    surf.connect(bp).connect(surfGain).connect(out);
    surf.start();
  }

  private playWebAudio(name: SoundscapeName) {
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.connect(ctx.destination);
    this.master = master;

    if (name === "White") this.buildWhite(master);
    else if (name === "Brown") this.buildBrown(master);
    else if (name === "Pink") this.buildPink(master);
    else if (name === "Fire") this.buildFire(master);
    else if (name === "Wind") this.buildWind(master);
    else if (name === "Rain") this.buildRain(master);
    else if (name === "Café") this.buildCafe(master);
    else if (name === "Waves") this.buildWaves(master);

    master.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, this.volume),
      ctx.currentTime + 0.6
    );
    this.updateMediaSession(name, true);
  }

  private teardownWebAudio() {
    const ctx = this.ctx;
    const master = this.master;
    const stoppables = this.stoppables;

    if (ctx && master) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), t);
      master.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      setTimeout(() => {
        for (const s of stoppables) {
          try {
            s.stop();
          } catch {
            /* already stopped */
          }
        }
        try {
          master.disconnect();
        } catch {
          /* already disconnected */
        }
      }, 300);
    }

    this.timers.forEach((id) => clearInterval(id));
    this.timers = [];
    this.stoppables = [];
    this.master = null;
  }

  // ─── Public API ───────────────────────────────────────────────────

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.activeAudio && this.currentName !== "Silence") {
      const fileMeta = AUDIO_FILES[this.currentName];
      this.activeAudio.volume = Math.max(0, Math.min(1, this.volume * (fileMeta?.gain ?? 1)));
    }
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
      this.master.gain.exponentialRampToValueAtTime(Math.max(0.0001, this.volume), t + 0.1);
    }
  }

  /** Fade to `targetVolume` over `ms` instead of snapping. The focus page
   *  ducks ambience on the way into a break so the transition isn't abrupt.
   *  Exponential ramps can't reach 0, so silence goes through a near-floor
   *  value and the underlying `volume` is set to the true target. */
  fadeToVolume(targetVolume: number, ms = 1200) {
    const target = Math.max(0, Math.min(1, targetVolume));
    const clampedMs = Math.max(50, ms);
    this.volume = target;
    if (this.activeAudio && this.currentName !== "Silence") {
      const fileMeta = AUDIO_FILES[this.currentName];
      this.activeAudio.volume = Math.max(0, Math.min(1, target * (fileMeta?.gain ?? 1)));
    }
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      const gain = this.master.gain;
      gain.cancelScheduledValues(t);
      // Never ramp to exactly zero: exponentialRampToValueAtTime throws on 0.
      const from = Math.max(0.0001, gain.value);
      const to = Math.max(0.0001, target);
      gain.setValueAtTime(from, t);
      gain.exponentialRampToValueAtTime(to, t + clampedMs / 1000);
    }
  }

  private updateMediaSession(name: SoundscapeName, playing: boolean) {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      if (playing && name !== "Silence") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `${name} — Cozy Focus Ambience`,
          artist: "Ruvren Knowledge OS",
          album: "Focus Soundscapes",
        });
        navigator.mediaSession.playbackState = "playing";
        navigator.mediaSession.setActionHandler("play", () => {
          if (this.currentName !== "Silence") {
            this.activeAudio?.play().catch(() => {});
            this.ensureCtx()?.resume().catch(() => {});
            navigator.mediaSession.playbackState = "playing";
          }
        });
        navigator.mediaSession.setActionHandler("pause", () => {
          this.activeAudio?.pause();
          this.ctx?.suspend().catch(() => {});
          navigator.mediaSession.playbackState = "paused";
        });
        navigator.mediaSession.setActionHandler("stop", () => {
          this.stop();
        });
      } else {
        navigator.mediaSession.playbackState = "none";
      }
    } catch {
      /* mediaSession not supported */
    }
  }

  play(name: SoundscapeName) {
    this.stop();
    this.currentName = name;
    if (name === "Silence") {
      this.updateMediaSession("Silence", false);
      return;
    }

    // Another audio surface is taking the output: tell listeners BEFORE
    // any sound is produced so they stop in the same tick.
    for (const hook of this.externalPlayHooks) {
      try {
        hook();
      } catch {
        // a broken hook must never block playback
      }
    }

    const fileMeta = AUDIO_FILES[name];
    if (fileMeta && typeof window !== "undefined" && typeof Audio !== "undefined") {
      try {
        let el = this.audioElements.get(name);
        if (!el) {
          el = new Audio(fileMeta.path);
          el.loop = true;
          el.preload = "auto";
          this.audioElements.set(name, el);
        }
        el.volume = Math.max(0, Math.min(1, this.volume * fileMeta.gain));
        el.currentTime = 0;
        const playPromise = el.play();
        if (playPromise !== undefined) {
          playPromise.catch((err) => {
            console.warn(`HTML5 Audio play failed for ${name}, falling back to Web Audio procedural:`, err);
            this.playWebAudio(name);
          });
        }
        this.activeAudio = el;
        this.updateMediaSession(name, true);
        return;
      } catch (err) {
        console.warn(`HTML5 Audio init failed for ${name}, falling back to Web Audio:`, err);
      }
    }

    this.playWebAudio(name);
  }

  stop() {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
      } catch {
        /* ignore */
      }
      this.activeAudio = null;
    }

    for (const el of this.audioElements.values()) {
      try {
        el.pause();
        el.currentTime = 0;
      } catch {
        /* ignore */
      }
    }

    this.teardownWebAudio();
    this.currentName = "Silence";
    this.updateMediaSession("Silence", false);
  }
}

export const soundscape = new SoundscapeEngine();

if (typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__soundscape = soundscape;
}
