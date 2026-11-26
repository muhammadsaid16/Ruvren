"use client";
import type { TranslationKey } from "@/lib/i18n";

// ─── Live Wallpaper Cache & Download Manager ─────────────────────────
// Manages on-demand downloading and persistent caching of high-definition
// live video wallpapers using the browser's CacheStorage API.
// Keeps downloads strictly optional so bandwidth is never wasted automatically.

export interface LiveWallpaperMeta {
  id: string;
  labelKey: TranslationKey;
  filename: string;
  sizeMb: number;
  poster: string;
  videoUrl: string;
}

export const LIVE_WALLPAPERS: LiveWallpaperMeta[] = [
  {
    id: "hill-sea",
    labelKey: "focusMode.sceneHillSea",
    filename: "hill-sea.mp4",
    sizeMb: 58,
    poster: "/live-wallpapers/hill-sea.jpg",
    videoUrl: "/live-wallpapers/hill-sea.mp4",
  },
  {
    id: "falling-blossom",
    labelKey: "focusMode.sceneFallingBlossom",
    filename: "falling-blossom.mp4",
    sizeMb: 50,
    poster: "/live-wallpapers/falling-blossom.jpg",
    videoUrl: "/live-wallpapers/falling-blossom.mp4",
  },
  {
    id: "twilight-beach",
    labelKey: "focusMode.sceneTwilightBeach",
    filename: "twilight-beach.mp4",
    sizeMb: 71,
    poster: "/live-wallpapers/twilight-beach.jpg",
    videoUrl: "/live-wallpapers/twilight-beach.mp4",
  },
  {
    id: "underwater-gallery",
    labelKey: "focusMode.sceneUnderwaterGallery",
    filename: "underwater-gallery.mp4",
    sizeMb: 60,
    poster: "/live-wallpapers/underwater-gallery.jpg",
    videoUrl: "/live-wallpapers/underwater-gallery.mp4",
  },
];

const CACHE_NAME = "ruvren-live-wallpapers-v1";
const objectUrlMap = new Map<string, string>();

function hasCacheStorage(): boolean {
  return typeof window !== "undefined" && "caches" in window;
}

export async function isWallpaperCached(videoUrl: string): Promise<boolean> {
  if (!hasCacheStorage()) return false;
  try {
    const cache = await caches.open(CACHE_NAME);
    const match = await cache.match(videoUrl);
    return !!match;
  } catch {
    return false;
  }
}

export async function getCachedWallpaperUrl(videoUrl: string): Promise<string | null> {
  if (objectUrlMap.has(videoUrl)) {
    return objectUrlMap.get(videoUrl)!;
  }
  if (!hasCacheStorage()) return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(videoUrl);
    if (!response) return null;
    const blob = await response.blob();
    const objUrl = URL.createObjectURL(blob);
    objectUrlMap.set(videoUrl, objUrl);
    return objUrl;
  } catch {
    return null;
  }
}

export async function downloadWallpaper(
  videoUrl: string,
  onProgress?: (progressPercent: number) => void
): Promise<string> {
  // If already in object URL map, return immediately
  const existing = await getCachedWallpaperUrl(videoUrl);
  if (existing) {
    onProgress?.(100);
    return existing;
  }

  const response = await fetch(videoUrl);
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download wallpaper: ${response.statusText}`);
  }

  const contentLengthHeader = response.headers.get("Content-Length");
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let receivedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      receivedBytes += value.length;
      if (totalBytes > 0 && onProgress) {
        const pct = Math.min(100, Math.round((receivedBytes / totalBytes) * 100));
        onProgress(pct);
      }
    }
  }

  const blob = new Blob(chunks, { type: "video/mp4" });

  if (hasCacheStorage()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cacheResponse = new Response(blob, {
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": blob.size.toString(),
        },
      });
      await cache.put(videoUrl, cacheResponse);
    } catch {
      /* Cache put might fail on strict quota */
    }
  }

  const objUrl = URL.createObjectURL(blob);
  objectUrlMap.set(videoUrl, objUrl);
  onProgress?.(100);
  return objUrl;
}

/** Revoke every object URL this module minted. Call when the component that
 *  holds them unmounts: object URLs pin the whole blob (50–71 MB per live
 *  wallpaper) in memory for the page's lifetime, and the browser only frees
 *  them on document unload. Revoking an already-stale URL is harmless. */
export function releaseCachedWallpaperUrls(): void {
  for (const url of objectUrlMap.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlMap.clear();
}

export async function removeCachedWallpaper(videoUrl: string): Promise<void> {
  const existing = objectUrlMap.get(videoUrl);
  if (existing) {
    URL.revokeObjectURL(existing);
    objectUrlMap.delete(videoUrl);
  }
  if (hasCacheStorage()) {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.delete(videoUrl);
    } catch {
      /* ignore */
    }
  }
}
