import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type YTResult = {
  id: string;
  name: string;
  artist: string;
  type: "track";
  image: string | null;
  embedUrl: string;
  webUrl: string;
  videoId: string;
};

// Public Invidious instances (no key, free). Raced in parallel, not tried in
// order — several of these go dark without notice.
const INVIDIOUS = [
  "https://vid.puffyan.us",
  "https://yewtu.be",
  "https://inv.tux.pizza",
  "https://invidious.privacydev.net",
];

// Budget for a single public instance. They are best-effort, so one hanging
// host must not hold the whole search open for long.
const INSTANCE_BUDGET_MS = 3000;

function toResult(videoId: string, name: string, artist: string, image: string | null): YTResult {
  return {
    id: videoId,
    name,
    artist,
    type: "track",
    image,
    embedUrl: `https://www.youtube.com/embed/${videoId}?enablejsapi=1&modestbranding=1&autoplay=1`,
    webUrl: `https://music.youtube.com/watch?v=${videoId}`,
    videoId,
  };
}

async function searchInvidiousInstance(base: string, q: string): Promise<YTResult[]> {
  try {
    const musicQ = q.toLowerCase().includes("music") || q.toLowerCase().includes("song") ? q : `${q} music`;
    const url = `${base}/api/v1/search?q=${encodeURIComponent(musicQ)}&type=video&sort_by=relevance`;
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      cache: "no-store",
      signal: AbortSignal.timeout(INSTANCE_BUDGET_MS),
    });
    if (!r.ok) return [];
    const j = (await r.json()) as Array<{
      videoId: string;
      title: string;
      author: string;
      videoThumbnails?: Array<{ url: string; width: number }>;
    }>;
    if (!Array.isArray(j) || j.length === 0) return [];
    return j.slice(0, 12).map((v) => {
      const thumb = v.videoThumbnails?.find((t) => t.width === 720)?.url ?? v.videoThumbnails?.[0]?.url ?? null;
      return toResult(v.videoId, v.title, v.author, thumb);
    });
  } catch {
    return [];
  }
}

async function searchInvidious(q: string): Promise<YTResult[]> {
  // Fire every instance at once and take the first non-empty answer. These
  // public instances die without notice, so they must never be awaited in
  // series — a dead host used to cost the full INSTANCE_BUDGET_MS on its own.
  const batches = await Promise.all(INVIDIOUS.map((base) => searchInvidiousInstance(base, q)));
  return batches.find((b) => b.length > 0) ?? [];
}

async function searchYoutubeScrape(q: string): Promise<YTResult[]> {
  try {
    const musicQ2 = q.toLowerCase().includes("music") || q.toLowerCase().includes("song") ? q : `${q} music`;
    const html = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(musicQ2)}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    }).then((r) => (r.ok ? r.text() : ""));
    if (!html) return [];
    const ids = [...new Set([...html.matchAll(/watch\?v=([a-zA-Z0-9_-]{11})/g)].map((m) => m[1]))].slice(0, 8);
    if (ids.length === 0) return [];

    // Enrich via oembed in parallel — one round trip per video, in series,
    // made the fallback slower than the Invidious path it was meant to beat.
    return await Promise.all(
      ids.map(async (vid) => {
        const thumb = `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        try {
          const o = (await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${vid}`)}&format=json`,
            { cache: "no-store", signal: AbortSignal.timeout(4000) }
          ).then((r) => (r.ok ? r.json() : null))) as { title?: string; author_name?: string; thumbnail_url?: string } | null;
          if (!o) return toResult(vid, vid, "YouTube", thumb);
          return toResult(vid, o.title ?? vid, o.author_name ?? "YouTube", o.thumbnail_url ?? thumb);
        } catch {
          return toResult(vid, vid, "YouTube", thumb);
        }
      })
    );
  } catch {
    return [];
  }
}

// Resolve with the first candidate that returns results; only fall back to
// [] once every candidate has settled. Lets the scrape and the Invidious
// fleet race instead of one gating the other.
function firstNonEmpty(candidates: Array<Promise<YTResult[]>>): Promise<YTResult[]> {
  return new Promise<YTResult[]>((resolve) => {
    let pending = candidates.length;
    let settled = false;
    if (pending === 0) {
      resolve([]);
      return;
    }
    for (const candidate of candidates) {
      candidate
        .then((value) => {
          if (!settled && Array.isArray(value) && value.length > 0) {
            settled = true;
            resolve(value);
          }
        }, () => undefined)
        .then(() => {
          pending -= 1;
          if (!settled && pending === 0) resolve([]);
        });
    }
  });
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim();
  if (!q || q.length < 2) return NextResponse.json({ results: [] as YTResult[] });

  // Race the YouTube scrape against the Invidious fleet. Invidious used to be
  // awaited first, in series; three of the four instances are dead, so every
  // search stalled ~9s before the working scrape even started.
  const results = await firstNonEmpty([searchYoutubeScrape(q), searchInvidious(q)]);

  return NextResponse.json({ results, source: results.length ? "ytmusic" : "none" });
}
