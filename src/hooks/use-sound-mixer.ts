"use client";

// ─── useSoundMixer ───────────────────────────────────────────────────────
// Thin binding between React and the SoundMixerEngine singleton. State
// travels through useSyncExternalStore with a CACHED snapshot (the engine
// only rebuilds it on commit) — the exact pattern lib/clock.ts documents:
// a snapshot that changes on every read re-renders the tree forever.
//
// The returned surface matches the product spec (tracks, per-track volume
// and toggle, master volume/play, presets, stopAll) plus three honest
// extras a real UI needs: toggleMute (the mixer has per-track mute),
// presets (so a card can render the one-click mixes), and audioState
// ("none"/"suspended" tells the UI whether a gesture is still needed to
// unlock sound under browser autoplay policy).

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  MIXER_PRESETS,
  soundMixer,
  type MixerAudioState,
  type MixerPreset,
  type MixerSnapshot,
  type MixerTrack,
} from "@/lib/sound-mixer";

export interface UseSoundMixerResult {
  tracks: MixerTrack[];
  setTrackVolume: (trackId: string, volume: number) => void;
  toggleTrack: (trackId: string) => void;
  toggleMute: (trackId: string) => void;
  masterVolume: number;
  setMasterVolume: (volume: number) => void;
  isPlaying: boolean;
  togglePlay: () => void;
  activePreset: string | null;
  applyPreset: (presetId: string) => void;
  stopAll: () => void;
  /** The three one-click mixes, ready to render. */
  presets: readonly MixerPreset[];
  audioState: MixerAudioState;
}

export function useSoundMixer(): UseSoundMixerResult {
  const snapshot: MixerSnapshot = useSyncExternalStore(
    soundMixer.subscribe,
    soundMixer.getSnapshot,
    soundMixer.getServerSnapshot
  );

  useEffect(() => {
    // Restored mixes unlock on the first gesture of the session.
    soundMixer.armAutoResume();
  }, []);

  const setTrackVolume = useCallback((trackId: string, volume: number) => {
    soundMixer.setTrackVolume(trackId, volume);
  }, []);
  const toggleTrack = useCallback((trackId: string) => {
    soundMixer.toggleTrack(trackId);
  }, []);
  const toggleMute = useCallback((trackId: string) => {
    soundMixer.toggleMute(trackId);
  }, []);
  const setMasterVolume = useCallback((volume: number) => {
    soundMixer.setMasterVolume(volume);
  }, []);
  const togglePlay = useCallback(() => {
    soundMixer.togglePlay();
  }, []);
  const applyPreset = useCallback((presetId: string) => {
    soundMixer.applyPreset(presetId);
  }, []);
  const stopAll = useCallback(() => {
    soundMixer.stopAll();
  }, []);

  return {
    tracks: snapshot.tracks,
    setTrackVolume,
    toggleTrack,
    toggleMute,
    masterVolume: snapshot.masterVolume,
    setMasterVolume,
    isPlaying: snapshot.isPlaying,
    togglePlay,
    activePreset: snapshot.activePreset,
    applyPreset,
    stopAll,
    presets: MIXER_PRESETS,
    audioState: snapshot.audioState,
  };
}

export type { MixerTrack, MixerPreset, MixerAudioState };
