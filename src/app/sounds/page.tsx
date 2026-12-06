"use client";

// ─── Sounds tab ─────────────────────────────────────────────────────
// Zero-auth Sounds playback via the official iframe embed. No API key,
// no Premium, no OAuth — paste a public Spotify link and it plays in the
// background (global audio source) while you browse other tabs. A spinning
// vinyl rides along in the persistent mini-player.
import { Headphones } from "lucide-react";
import { useT } from "@/lib/i18n";
import { SpotifyEmbedPicker } from "@/components/spotify-embed";
import { HubTabs } from "@/components/hub-tabs";

export default function SpotifyPage() {
  const t = useT();
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-8">
      <HubTabs hub="focus" />
      <header className="mb-6 flex items-center justify-between rounded-2xl border border-border bg-surface p-5 md:p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary shadow-inner">
            <Headphones size={22} aria-hidden />
          </span>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-primary mb-1">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              {t("nav.focus")}
            </span>
            <h1 className="text-xl font-bold text-fg tracking-tight">{t("nav.spotify")}</h1>
            <p className="text-xs text-muted-fg mt-0.5">{t("spotify.embedHint")}</p>
          </div>
        </div>
      </header>

      <SpotifyEmbedPicker />

      <p className="mt-4 text-center text-xs text-muted-fg">{t("spotify.embedFree")}</p>
    </main>
  );
}
