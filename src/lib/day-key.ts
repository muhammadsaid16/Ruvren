// ─── Canonical local-time day key ──────────────────────────────────
// One rule for "which calendar day is this timestamp in?" — local time,
// zero-padded "YYYY-MM-DD". Previously reimplemented (in two incompatible
// formats) in habit-insights.ts, stats/streak.ts and data/stats.ts; any
// change to the day boundary rule must now happen exactly here.
//
// Note: ai-quota.ts deliberately uses UTC (toISOString().slice(0, 10))
// because server-side quota buckets roll over on the UTC day, not the
// user's — that is a different rule, not a duplicate of this one.

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Local-time day key: "YYYY-MM-DD". */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
