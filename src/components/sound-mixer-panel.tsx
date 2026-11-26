"use client";

// ─── Sound Mixer Panel ───────────────────────────────────────────────────
// Visual home for lib/sound-mixer inside the Focus page's sound drawer:
// master transport, three one-click mixes, and one compact row per track
// (volume slider + mute + play toggle). All state and audio logic come from
// useSoundMixer; this file is markup only, so restyling means editing these
// classes, not the engine.
//
// Styled to the drawer's own vocabulary (dark glass, emerald accent,
// white/10 borders) rather than the light-theme Card tokens: it renders
// inside that popover, and theme-token cards would fight it. Selected
// states borrow the accent fill (aria-pressed), which is allowed to read
// "active" without being a primary CTA.

import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useSoundMixer } from "@/hooks/use-sound-mixer";

export interface SoundMixerPanelProps {
  /** Called when one of this panel's actions starts mixer audio, so the
   *  host can sync its own UI: the engine has already silenced the solo
   *  soundscape at that point, and the focus page flips its ambient chip
   *  to Silence (and pauses YouTube music, like the ambient picker does). */
  onTakeover?: () => void;
  className?: string;
}

export function SoundMixerPanel({ onTakeover, className }: SoundMixerPanelProps) {
  const t = useT();
  const {
    tracks,
    setTrackVolume,
    toggleTrack,
    toggleMute,
    masterVolume,
    setMasterVolume,
    isPlaying,
    togglePlay,
    activePreset,
    applyPreset,
    presets,
    audioState,
  } = useSoundMixer();

  const startAudio = () => onTakeover?.();

  return (
    <div className={cn("space-y-4", className)}>
      {/* Master transport + volume */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isPlaying) startAudio();
                togglePlay();
              }}
              aria-pressed={isPlaying}
              aria-label={t("mixer.masterPlay")}
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors",
                isPlaying
                  ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                  : "border-white/10 bg-white/5 text-white/70 hover:text-white"
              )}
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <span className="truncate text-xs font-semibold text-white/85">
              {t("mixer.master")}
            </span>
          </div>
          <span className="font-mono text-[10px] text-white/50">
            {Math.round(masterVolume * 100)}%
          </span>
        </div>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={masterVolume}
          onChange={(e) => setMasterVolume(parseFloat(e.target.value))}
          aria-label={t("mixer.master")}
          className="mt-2 h-1.5 w-full cursor-pointer rounded-lg bg-white/20 accent-emerald-400"
        />
        {isPlaying && audioState !== "running" && (
          <p className="mt-1.5 text-[10px] text-white/50">{t("mixer.tapToStart")}</p>
        )}
      </div>

      {/* One-click mixes */}
      <div>
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40">
          {t("mixer.presets")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                startAudio();
                applyPreset(preset.id);
              }}
              aria-pressed={activePreset === preset.id}
              className={cn(
                "rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors",
                activePreset === preset.id
                  ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
                  : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
              )}
            >
              {t(preset.nameKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Per-track channels */}
      <div className="space-y-2">
        {tracks.map((track) => {
          const audible = isPlaying && track.isPlaying && !track.isMuted;
          return (
            <div
              key={track.id}
              className="rounded-2xl border border-white/10 bg-white/5 p-2.5"
            >
              <div className="flex items-center gap-2">
                <span aria-hidden className="text-sm leading-none">
                  {track.icon}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-white/85">
                  {t(track.nameKey)}
                </span>
                <span className="font-mono text-[10px] text-white/50">
                  {Math.round(track.volume * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => toggleMute(track.id)}
                  aria-pressed={track.isMuted}
                  aria-label={`${t("mixer.mute")} ${t(track.nameKey)}`}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-lg border transition-colors",
                    track.isMuted
                      ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                      : "border-transparent text-white/50 hover:text-white"
                  )}
                >
                  {track.isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!track.isPlaying) startAudio();
                    toggleTrack(track.id);
                  }}
                  aria-pressed={track.isPlaying}
                  aria-label={t(track.nameKey)}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-lg border transition-colors",
                    audible
                      ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                      : track.isPlaying
                        ? "border-white/20 text-white/60"
                        : "border-transparent text-white/50 hover:text-white"
                  )}
                >
                  {track.isPlaying ? <Pause size={13} /> : <Play size={13} />}
                </button>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={track.volume}
                onChange={(e) => setTrackVolume(track.id, parseFloat(e.target.value))}
                aria-label={t("mixer.trackVolume", { name: t(track.nameKey) })}
                className="mt-2 h-1.5 w-full cursor-pointer rounded-lg bg-white/20 accent-emerald-400"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default SoundMixerPanel;
