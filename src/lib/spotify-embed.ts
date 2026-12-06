// Pure Spotify link helpers for the embed player.
// No auth, no API key, no Premium — the official Spotify iframe embed
// renders any public playlist / track / album from a share link or URI.

export type EmbedKind = "playlist" | "track" | "album" | "episode" | "show" | "artist";

const KINDS: EmbedKind[] = ["playlist", "track", "album", "episode", "show", "artist"];

// Turn a Spotify URI (spotify:playlist:ID), a share link
// (https://open.spotify.com/playlist/ID?si=...), or an existing embed URL
// into the canonical https://open.spotify.com/embed/... URL. Returns null
// when the input can't be parsed as a Spotify resource.
export function toSpotifyEmbedUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  // spotify:playlist:ID  /  spotify:track:ID  etc.
  const uri = raw.match(/^spotify:(playlist|track|album|episode|show|artist):([A-Za-z0-9]+)/);
  if (uri) return `https://open.spotify.com/embed/${uri[1]}/${uri[2]}?theme=0`;

  try {
    const url = new URL(raw);
    if (url.hostname.replace(/^www\./, "") === "open.spotify.com") {
      const parts = url.pathname.split("/").filter(Boolean);
      const [kind, id] = parts;
      if (KINDS.includes(kind as EmbedKind) && id) {
        // strip ?si=... noise, force dark theme (?theme=0)
        return `https://open.spotify.com/embed/${kind}/${id}?theme=0`;
      }
      // already an embed url — pass through (ensure theme=0)
      if (kind === "embed" && parts[1] && parts[2]) {
        return raw.includes("theme=") ? raw : `${raw}${raw.includes("?") ? "&" : "?"}theme=0`;
      }
    }
  } catch {
    /* not a URL */
  }
  return null;
}

// Convert an embed URL back into a normal open.spotify.com link (for the
// "Open in Spotify" button).
export function toSpotifyWebUrl(embedUrl: string): string {
  return embedUrl.replace("/embed/", "/");
}

// ─── YouTube player helpers ──────────────────────────────────────────
// The mini-player embeds either a Spotify or a YouTube iframe and drives
// both over postMessage, so every call site has to agree on what counts as
// a YouTube URL. This is a hostname check rather than a substring check:
// `includes("youtube.com")` misses `youtube-nocookie.com`, which would
// silently route play/pause/volume down the Spotify iframe protocol.
export function isYouTubeUrl(input: string | null | undefined): boolean {
  if (!input) return false;
  let host = "";
  try {
    host = new URL(input).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  if (host === "youtu.be") return true;
  return (
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtube-nocookie.com" ||
    host.endsWith(".youtube-nocookie.com")
  );
}

// Canonical iframe src for a player URL. Guarantees `autoplay` is set
// exactly once (the search API already ships one, the player used to append
// a second) and, for YouTube, declares `origin` — the player requires it
// alongside `enablejsapi=1` before it will honour postMessage commands or
// emit the infoDelivery events that keep the ▶/⏸ button in sync.
export function toPlayerSrc(rawUrl: string | null | undefined, origin: string): string {
  if (!rawUrl) return "";
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return rawUrl;
  }
  if (origin && isYouTubeUrl(rawUrl)) u.searchParams.set("origin", origin);
  u.searchParams.set("autoplay", "1");
  return u.toString();
}
