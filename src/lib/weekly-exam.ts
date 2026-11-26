// ─── Weekly Review Exam (Algorithm #1: smart diagnostic sampling) ──────────
//
// Pure, offline, no Dexie/DOM: every function takes `nowMs` explicitly, so the
// whole sampler is unit-testable and reusable by the exam route.
//
// Why not sample uniformly. Over thousands of cards a uniform draw spends most
// of its budget on material the student already knows: a card at R = 0.97
// carries ~0.1 bits of diagnostic signal, one at R = 0.5 carries ~1 bit.
// Expected information gain for a binary observation is the binary-entropy gap
//
//     I(R; Y) = h(r) - h(R)      with h(p) = -p log p - (1-p) log(1-p)
//
// approximated here by the variance proxy R(1-R). Two deliberate departures
// from the pure proxy, both aimed at blind spots rather than coin-flips:
//
//   1. GAMMA > 1 over-weights deep decay, because being tested on material
//      already forgotten beyond recognition teaches the student nothing.
//   2. Subject coverage is a hard FLOOR, not a weight. Pure weighted sampling
//      lets a 900-card subject absorb the entire exam; the floor guarantees
//      every active subject appears, which is what makes the result read as a
//      diagnostic of their studies rather than of their largest deck.

import { retrievability } from "@/lib/fsrs";

const MS_PER_DAY = 86_400_000;

/** Superlinear decay bias. 1 = plain variance proxy, >1 favours deep decay. */
const GAMMA = 1.4;
/** Weight on grade oscillation (interference / possibly ambiguous cards). */
const OMEGA_FLIP = 0.9;
/** Weight on Laplace-smoothed lapse frequency. */
const OMEGA_LAPSE = 1.1;
/** Recency half-life (days) so this week's material dominates the exam. */
const RECENCY_TAU_DAYS = 3.5;

export const WEEKLY_EXAM_INTERVAL_DAYS = 7;
export const WEEKLY_EXAM_QUESTION_COUNT = 18;
/** Minimum share of the exam reserved for each active subject. */
export const WEEKLY_EXAM_SUBJECT_FLOOR = 0.15;

/** The slice of a card the sampler needs. Dates are epoch ms. */
export interface ExamCandidate {
  cardId: string;
  subjectId: string | null;
  bundleId: string | null;
  /** FSRS stability in days. Cards without one are not trackable. */
  stability: number;
  /** Epoch ms of last review, or null if never reviewed. */
  lastReview: number | null;
  lapses: number;
  reviewCount: number;
  /** Precomputed grade-oscillation rate in [0,1] (algorithms doc §2). */
  flipRate?: number;
}

export interface ScoredCandidate {
  card: ExamCandidate;
  weight: number;
  retention: number;
  reason: "decayed" | "unstable" | "oscillating" | "lapsed" | "steady";
}

export function currentRetention(c: ExamCandidate, nowMs: number): number {
  if (!(c.stability > 0) || c.lastReview == null) return 0;
  const elapsedDays = Math.max((nowMs - c.lastReview) / MS_PER_DAY, 0);
  return retrievability(c.stability, elapsedDays);
}

/** Laplace-smoothed lapse rate, so one miss on one review is not "always fails". */
export function smoothedLapseRate(lapses: number, reviewCount: number): number {
  return (lapses + 1) / (reviewCount + 2);
}

/**
 * Diagnostic weight for one card (see the module header for the derivation).
 * Deterministic: no RNG, so scoring is stable and directly testable.
 */
export function diagnosticWeight(
  c: ExamCandidate,
  nowMs: number,
  retention = currentRetention(c, nowMs)
): { weight: number; reason: ScoredCandidate["reason"] } {
  const decay = Math.pow(Math.max(0, 1 - retention), GAMMA);
  const flip = Math.max(0, Math.min(1, c.flipRate ?? 0));
  const lapse = smoothedLapseRate(c.lapses, c.reviewCount);
  const ageDays =
    c.lastReview == null ? RECENCY_TAU_DAYS * 3 : (nowMs - c.lastReview) / MS_PER_DAY;
  const recency = Math.exp(-Math.max(0, ageDays) / RECENCY_TAU_DAYS);

  const weight = decay * (1 + OMEGA_FLIP * flip + OMEGA_LAPSE * lapse) * recency;

  // Most informative reason, so the banner can explain why a card was picked.
  const reason: ScoredCandidate["reason"] =
    retention < 0.7
      ? "decayed"
      : flip > 0.4
        ? "oscillating"
        : lapse > 0.3
          ? "lapsed"
          : retention < 0.9
            ? "unstable"
            : "steady";
  return { weight, reason };
}

export interface WeeklyExamOptions {
  count?: number;
  subjectFloor?: number;
  seed?: number;
  now?: number;
}

/**
 * Select the weekly exam's question pool.
 *
 * Pass 1 reserves a per-subject floor (water-filling / max-min fairness) so no
 * active subject can be crowded out. Pass 2 tops up from the global ranking.
 *
 * O(N log N): one scoring pass plus two sorts — no quadratic behaviour and no
 * per-subject re-scan. At 5,000 cards this is a fraction of a millisecond, so
 * it runs inline on the main thread; a Web Worker would be overhead.
 */
export function selectWeeklyExam(
  candidates: readonly ExamCandidate[],
  opts: WeeklyExamOptions = {}
): ScoredCandidate[] {
  const {
    count = WEEKLY_EXAM_QUESTION_COUNT,
    subjectFloor = WEEKLY_EXAM_SUBJECT_FLOOR,
    seed = 0x9e3779b9,
    now = Date.now(),
  } = opts;

  const target = Math.max(1, Math.min(count, candidates.length));
  const trackable = candidates.filter((c) => c.stability > 0 && c.lastReview != null);
  if (trackable.length === 0) return [];

  const scored: ScoredCandidate[] = trackable.map((card) => {
    const retention = currentRetention(card, now);
    const { weight, reason } = diagnosticWeight(card, now, retention);
    return { card, weight, retention, reason };
  });
  scored.sort((a, b) => b.weight - a.weight || a.card.cardId.localeCompare(b.card.cardId));

  // Pass 1 — subject floor.
  const bySubject = new Map<string, ScoredCandidate[]>();
  for (const s of scored) {
    const key = s.card.subjectId ?? "__none__";
    const list = bySubject.get(key);
    if (list) list.push(s);
    else bySubject.set(key, [s]);
  }
  const floor = Math.max(1, Math.ceil(subjectFloor * target));
  const floorPicked: ScoredCandidate[] = [];
  for (const list of bySubject.values()) {
    for (const s of list.slice(0, Math.min(floor, list.length))) {
      floorPicked.push(s);
    }
  }

  // When floor picks alone exceed the target (many subjects, small exam), the
  // old trim kept the globally-heaviest floor cards and could zero out a whole
  // subject. Trim weakest-first, but always keep each subject's single
  // heaviest floor card so every active subject survives when target >= #subjects.
  const chosen = new Set<string>(floorPicked.map((s) => s.card.cardId));
  const excess = Math.max(0, floorPicked.length - target);
  if (excess > 0) {
    const subjectSurvivors = new Set<string>();
    for (const list of bySubject.values()) {
      const floors = list.filter((s) => chosen.has(s.card.cardId));
      if (floors.length > 0) subjectSurvivors.add(floors[0].card.cardId);
    }
    const lightFirst = [...floorPicked].sort(
      (a, b) => a.weight - b.weight || a.card.cardId.localeCompare(b.card.cardId)
    );
    let dropped = 0;
    for (const s of lightFirst) {
      if (dropped >= excess) break;
      if (subjectSurvivors.has(s.card.cardId)) continue;
      chosen.delete(s.card.cardId);
      dropped++;
    }
  }

  const scoredKept = floorPicked.filter((s) => chosen.has(s.card.cardId));
  // Pass 2 — global top-up to exactly `target`.
  const picked: ScoredCandidate[] = [...scoredKept];
  for (const s of scored) {
    if (picked.length >= target) break;
    if (chosen.has(s.card.cardId)) continue;
    picked.push(s);
    chosen.add(s.card.cardId);
  }

  // Final deterministic order: weight desc, stable seeded tie-break. (A
  // comparator that calls rnd() — as before — is not a valid total order and
  // its result is engine-dependent.) Hashing cardId+seed yields a consistent,
  // per-seed ordering the exam runner can trust.
  const seedTie = (cardId: string): number => {
    let h = (seed >>> 0) ^ 0x9e3779b9;
    for (let i = 0; i < cardId.length; i++) h = Math.imul(h ^ cardId.charCodeAt(i), 0x85ebca6b);
    return (h ^ (h >>> 13)) >>> 0;
  };
  picked.sort((a, b) => b.weight - a.weight || seedTie(a.card.cardId) - seedTie(b.card.cardId));
  return picked.slice(0, target);
}

// ─── Data-layer glue ────────────────────────────────────────────────────────
// The sampler above is pure; these read Dexie and persist the result, so the
// exam is durable in IndexedDB. If the student refreshes or leaves mid-exam,
// the paper is still there — which is exactly why the chosen card ids are
// written to an ExamRec rather than carried in a query string.

import { db } from "@/lib/db";
import { createExam } from "@/lib/data/studyos";

/** Grade oscillation rate in [0,1]: share of consecutive reviews that jump by
 *  two or more on the 0..5 quality scale (Good→Again is a contradiction;
 *  Good→Easy is normal gradation). Feeds Algorithm #1's weighting. */
export function flipRateFromLogs(logs: readonly { quality: number }[]): number {
  if (logs.length < 2) return 0;
  let flips = 0;
  for (let i = 1; i < logs.length; i++) if (Math.abs(logs[i].quality - logs[i - 1].quality) >= 2) flips++;
  return flips / (logs.length - 1);
}

/** Every trackable card, shaped for the sampler. One pass over cards + logs. */
export async function loadExamCandidates(): Promise<ExamCandidate[]> {
  const cards = await db.flashcards.toArray();
  const trackable = cards.filter((c) => (c.fsrsStability ?? 0) > 0 && c.lastReview != null);
  if (trackable.length === 0) return [];

  const logsByCard = new Map<string, { quality: number }[]>();
  const ids = new Set(trackable.map((c) => c.id));
  // Only the trackable cards matter here, and `flashcardId` is an index, so
  // this asks for those rows by key instead of reading the whole table and
  // discarding most of it in JS.
  const logs =
    ids.size > 0
      ? await db.reviewLogs.where("flashcardId").anyOf([...ids]).toArray()
      : [];
  for (const l of logs) {
    if (!ids.has(l.flashcardId)) continue;
    const arr = logsByCard.get(l.flashcardId);
    if (arr) arr.push({ quality: l.quality });
    else logsByCard.set(l.flashcardId, [{ quality: l.quality }]);
  }

  return trackable.map((c) => ({
    cardId: c.id,
    subjectId: c.subjectId ?? null,
    bundleId: c.bundleId ?? null,
    stability: c.fsrsStability as number,
    lastReview: c.lastReview ? new Date(c.lastReview).getTime() : null,
    lapses: c.fsrsLapses ?? 0,
    reviewCount: c.reviewCount ?? 0,
    flipRate: flipRateFromLogs(logsByCard.get(c.id) ?? []),
  }));
}

export interface WeeklyExamPaper {
  examId: string;
  picked: ScoredCandidate[];
}

/**
 * Build and persist the weekly diagnostic exam. Returns null when there is
 * nothing trackable to test (a brand-new student, or every card pre-FSRS).
 */
export async function startWeeklyExam(opts: {
  now?: number;
  count?: number;
  seed?: number;
  title?: string;
} = {}): Promise<WeeklyExamPaper | null> {
  const now = opts.now ?? Date.now();
  const candidates = await loadExamCandidates();
  const picked = selectWeeklyExam(candidates, { now, count: opts.count, seed: opts.seed });
  if (picked.length === 0) return null;

  const subjectIds = [...new Set(picked.map((p) => p.card.subjectId).filter((s): s is string => !!s))];
  const exam = await createExam({
    title: opts.title ?? `Weekly Diagnostic Exam — ${new Date(now).toLocaleDateString()}`,
    subjectIds,
    topicIds: [],
    questionCount: picked.length,
    timeLimitSec: null,
    // Real grading: a graded exam feeds misses back as lapses, which is the
    // whole point of a diagnostic rather than a scored no-op.
    practiceOnly: false,
    cardIds: picked.map((p) => p.card.cardId),
  });
  return { examId: exam.id, picked };
}

const LAST_WEEKLY_EXAM_KEY = "ruvren:last_weekly_exam_at";

export interface WeeklyExamSummary {
  due: boolean;
  /** Days since the last exam; Infinity when never taken. */
  daysSinceLast: number;
  nextDueAt: number | null;
}

/** Read the last-exam stamp from the settings store. Null when never taken. */
export function readLastWeeklyExamAt(
  getSetting: (k: string) => Promise<unknown> | unknown
): Promise<number | null> {
  return Promise.resolve(getSetting(LAST_WEEKLY_EXAM_KEY)).then((v) => {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  });
}

export function writeLastWeeklyExamAt(setSetting: (k: string, v: unknown) => unknown, atMs = Date.now()): void {
  setSetting(LAST_WEEKLY_EXAM_KEY, atMs);
}

/**
 * Is a weekly exam due? True once WEEKLY_EXAM_INTERVAL_DAYS have elapsed. A
 * student who has never taken one is due immediately: the first exam is how
 * they discover the feature exists at all.
 */
export function weeklyExamStatus(
  lastExamAt: number | null,
  nowMs: number = Date.now()
): WeeklyExamSummary {
  if (lastExamAt == null) {
    return { due: true, daysSinceLast: Infinity, nextDueAt: null };
  }
  const daysSinceLast = (nowMs - lastExamAt) / MS_PER_DAY;
  const due = daysSinceLast >= WEEKLY_EXAM_INTERVAL_DAYS;
  return {
    due,
    daysSinceLast,
    nextDueAt: due ? null : lastExamAt + WEEKLY_EXAM_INTERVAL_DAYS * MS_PER_DAY,
  };
}
