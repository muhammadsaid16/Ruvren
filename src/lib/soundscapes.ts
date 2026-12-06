"use client";

// ─── Noise Generator Controls ────────────────────────────────────────────
// The three noise types requested here (brown, white, pink) are synthesized
// live by the existing SoundscapeEngine with the Web Audio API: zero audio
// files, zero npm packages, fully offline. What this module adds is the
// simple control surface the rest of the app asks for:
//
//   startNoise(type, volume)   start (or switch to) a noise type
//   stopNoise()                silence everything
//
// Delegating to the shared engine instead of opening a second AudioContext
// is deliberate: the focus page, pomodoro and audio player already drive
// that one engine, and two competing contexts would double audio, fight
// over the output stream, and leak timers.

import { soundscape, type SoundscapeName } from "@/lib/soundscape";

export type NoiseType = "brown" | "white" | "pink";

const NOISE_NAMES: Record<NoiseType, SoundscapeName> = {
  brown: "Brown",
  white: "White",
  pink: "Pink",
};

export type { SoundscapeName };

function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0.6;
  return Math.max(0, Math.min(1, volume));
}

/**
 * Start a looping background noise generator.
 * @param type "brown" (deep relaxing rumble), "white" (crisp focus hum),
 *   or "pink" (natural 1/f balance). Defaults to brown.
 * @param volume 0..1, clamped. Defaults to 0.6.
 *
 * Calling it while another sound plays switches cleanly (the engine stops
 * the previous source first); calling it with the same type restarts the
 * loop at the new volume.
 */
export function startNoise(type: NoiseType = "brown", volume = 0.6): void {
  const name = NOISE_NAMES[type] ?? NOISE_NAMES.brown;
  soundscape.setVolume(clampVolume(volume));
  soundscape.play(name);
}

/** Silence the noise generator (and any other active soundscape). */
export function stopNoise(): void {
  soundscape.stop();
}

/** Currently playing noise type, or null when silence is active. */
export function getActiveNoise(): NoiseType | null {
  const current = soundscape.currentName;
  if (current === "White") return "white";
  if (current === "Brown") return "brown";
  if (current === "Pink") return "pink";
  return null;
}
