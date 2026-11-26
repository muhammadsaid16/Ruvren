import { describe, expect, it } from "vitest";
import {
  isYouTubeUrl,
  toPlayerSrc,
  toSpotifyEmbedUrl,
  toSpotifyWebUrl,
} from "@/lib/spotify-embed";

const ORIGIN = "https://openstudy.example";

describe("toSpotifyEmbedUrl", () => {
  it("accepts a URI, a share link and an embed link", () => {
    expect(toSpotifyEmbedUrl("spotify:playlist:37i9dQZF1DXcBWIGoYBM5M")).toBe(
      "https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M?theme=0"
    );
    expect(
      toSpotifyEmbedUrl("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc")
    ).toBe("https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?theme=0");
    expect(toSpotifyEmbedUrl("https://open.spotify.com/embed/album/xyz")).toBe(
      "https://open.spotify.com/embed/album/xyz?theme=0"
    );
  });

  it("returns null for anything that is not a Spotify resource", () => {
    expect(toSpotifyEmbedUrl("https://youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(toSpotifyEmbedUrl("")).toBeNull();
  });
});

describe("toSpotifyWebUrl", () => {
  it("rewrites an embed URL back to a shareable one", () => {
    expect(toSpotifyWebUrl("https://open.spotify.com/embed/track/abc?theme=0")).toBe(
      "https://open.spotify.com/track/abc?theme=0"
    );
  });
});

// The bug these guard: the mini-player drives *two* different iframes over
// postMessage and picked the protocol with `url.includes("youtube.com")`.
// That substring misses youtube-nocookie.com entirely, so a nocookie URL was
// classified as Spotify and play/pause/volume were sent down the wrong
// protocol — silently, because both sides just ignore unknown messages.
describe("isYouTubeUrl", () => {
  it("recognises every YouTube host the player can be pointed at", () => {
    expect(isYouTubeUrl("https://www.youtube.com/embed/abc?enablejsapi=1")).toBe(true);
    expect(isYouTubeUrl("https://music.youtube.com/watch?v=abc")).toBe(true);
    expect(isYouTubeUrl("https://youtube-nocookie.com/embed/abc")).toBe(true);
    expect(isYouTubeUrl("https://www.youtube-nocookie.com/embed/abc")).toBe(true);
    expect(isYouTubeUrl("https://youtu.be/abc")).toBe(true);
  });

  it("rejects Spotify, lookalike domains and non-URL input", () => {
    expect(isYouTubeUrl("https://open.spotify.com/embed/track/abc")).toBe(false);
    expect(isYouTubeUrl("https://notyoutube.com/embed/abc")).toBe(false);
    expect(isYouTubeUrl(null)).toBe(false);
    expect(isYouTubeUrl("")).toBe(false);
    expect(isYouTubeUrl("not a url")).toBe(false);
  });
});

// The other half of the same bug: `visibleSrc` appended `autoplay=1` with a
// naive string concat, so a URL that already carried one ended up with two,
// and `origin` was never declared — without it the YouTube player ignores
// enablejsapi=1 commands and stops emitting the infoDelivery events that keep
// the ▶/⏸ button in sync with the actual video.
describe("toPlayerSrc", () => {
  it("declares origin for YouTube without duplicating autoplay", () => {
    const src = toPlayerSrc(
      "https://www.youtube.com/embed/abc?enablejsapi=1&autoplay=1",
      ORIGIN
    );
    const url = new URL(src);
    expect(url.searchParams.getAll("autoplay")).toEqual(["1"]);
    expect(url.searchParams.get("origin")).toBe(ORIGIN);
    expect(url.searchParams.get("enablejsapi")).toBe("1");
  });

  it("adds autoplay exactly once and leaves Spotify free of YouTube params", () => {
    const url = new URL(toPlayerSrc("https://open.spotify.com/embed/track/abc?theme=0", ORIGIN));
    expect(url.searchParams.getAll("autoplay")).toEqual(["1"]);
    expect(url.searchParams.has("origin")).toBe(false);
    expect(url.searchParams.get("theme")).toBe("0");
  });

  it("returns an empty src for no URL, and passes unparseable input through", () => {
    expect(toPlayerSrc(null, ORIGIN)).toBe("");
    expect(toPlayerSrc(undefined, ORIGIN)).toBe("");
    expect(toPlayerSrc("not a url", ORIGIN)).toBe("not a url");
  });

  it("omits origin during SSR where location is unavailable", () => {
    const url = new URL(toPlayerSrc("https://www.youtube.com/embed/abc", ""));
    expect(url.searchParams.has("origin")).toBe(false);
    expect(url.searchParams.get("autoplay")).toBe("1");
  });
});
