import type {
  BundleRec,
  FlashcardRec,
  ReviewLogRec,
} from "@/lib/db";
import { isDueCard } from "@/lib/review-queue";
import { isCorrect } from "@/lib/card-status";

/** A card counts as mastered once its interval reaches three weeks. */
export const MASTERED_INTERVAL_DAYS = 21;

export function isMastered(card: { intervalDays?: number | null }): boolean {
  return (card.intervalDays ?? 0) >= MASTERED_INTERVAL_DAYS;
}

/**
 * Calculates a continuous mastery score for a card (0.0 to 1.0).
 * Every study action (reviewing, practicing, answering exam questions) immediately
 * increases the card's mastery progression!
 */
export function calculateCardMastery(card: {
  intervalDays?: number | null;
  reviewCount?: number | null;
}): number {
  const reviews = card.reviewCount ?? 0;
  const interval = card.intervalDays ?? 0;

  // Unstudied card: 0%
  if (reviews === 0 && !interval) return 0;

  // Immediate boost on first study + scaling FSRS progression:
  // 1st review (interval 1d) -> ~0.20 (20%)
  // 2nd review (interval 4d) -> ~0.40 (40%)
  // 3rd review (interval 10d) -> ~0.70 (70%)
  // 21+ days -> 1.00 (100% full mastery)
  const intervalRatio = Math.min(1, Math.max(0, interval / MASTERED_INTERVAL_DAYS));
  const baseBoost = reviews > 0 ? 0.15 : 0;
  const progress = baseBoost + (1 - baseBoost) * intervalRatio;

  return Math.min(1, Math.max(0, progress));
}

/**
 * Calculates the overall subject/topic mastery score (0 to 100%).
 * Integrates both Flashcard FSRS progression AND Diagnostic Exam performance!
 */
export function calculateSubjectMasteryPct(
  cards: { intervalDays?: number | null; reviewCount?: number | null }[],
  completedExams: { scorePct?: number | null }[] = []
): number {
  if (cards.length === 0 && completedExams.length === 0) return 0;

  // 1. Flashcards Mastery component
  let cardSum = 0;
  for (const c of cards) {
    cardSum += calculateCardMastery(c);
  }
  const cardAvg = cards.length > 0 ? (cardSum / cards.length) * 100 : 0;

  // 2. Exam Performance component
  const validExams = completedExams.filter((e) => typeof e.scorePct === "number");
  const examAvg = validExams.length > 0
    ? validExams.reduce((sum, e) => sum + (e.scorePct ?? 0), 0) / validExams.length
    : null;

  // Combine components: if both exist, 75% card progression + 25% exam performance
  if (cards.length > 0 && examAvg !== null) {
    return Math.round(cardAvg * 0.75 + examAvg * 0.25);
  }
  if (cards.length > 0) return Math.round(cardAvg);
  if (examAvg !== null) return Math.round(examAvg);
  return 0;
}

export interface BundleMastery {
  bundleId: string;
  bundleName: string;
  bundleColor: string;
  total: number;
  /** 0..1 — fraction of reviews with quality >= 3. NaN if no reviews. */
  accuracy: number;
  dueCount: number;
  leechCount: number;
}

/**
 * Per-bundle mastery: total cards, accuracy, currently due, leech count.
 * Sorted by accuracy ASC (weakest first) so the table surfaces
 * the bundles the user is struggling with most.
 */
export function buildBundleMastery(
  reviews: ReviewLogRec[],
  cards: FlashcardRec[],
  bundles: BundleRec[],
  nowMs: number = Date.now()
): BundleMastery[] {
  const now = nowMs;
  const cardByBundle = new Map<string, FlashcardRec[]>();
  for (const c of cards) {
    if (!c.bundleId) continue;
    const list = cardByBundle.get(c.bundleId) ?? [];
    list.push(c);
    cardByBundle.set(c.bundleId, list);
  }

  // For each card, count correct/total reviews
  const cardStats = new Map<string, { correct: number; total: number }>();
  for (const r of reviews) {
    const s = cardStats.get(r.flashcardId) ?? { correct: 0, total: 0 };
    s.total++;
    if (isCorrect(r.quality)) s.correct++;
    cardStats.set(r.flashcardId, s);
  }

  const result: BundleMastery[] = bundles.map((b) => {
    const list = cardByBundle.get(b.id) ?? [];
    let correct = 0;
    let total = 0;
    let dueCount = 0;
    let leechCount = 0;
    for (const c of list) {
      const s = cardStats.get(c.id);
      if (s) { correct += s.correct; total += s.total; }
      if (isDueCard(c, now)) dueCount++;
      if (c.isLeech) leechCount++;
    }
    return {
      bundleId: b.id,
      bundleName: b.name,
      bundleColor: b.color || "#FACC15",
      total: list.length,
      accuracy: total === 0 ? NaN : correct / total,
      dueCount,
      leechCount,
    };
  });

  // Sort by accuracy ASC (NaN treated as 0 — least-rehearsed first)
  result.sort((a, b) => {
    const aa = isNaN(a.accuracy) ? -1 : a.accuracy;
    const bb = isNaN(b.accuracy) ? -1 : b.accuracy;
    return aa - bb;
  });

  return result;
}

/** Top N hardest cards by accuracy ratio (min 3 reviews to qualify). */
export interface HardestCard {
  cardId: string;
  front: string;
  back: string;
  bundleId: string | null;
  bundleName: string;
  accuracy: number;
  reviewCount: number;
  isLeech: boolean;
}

export function findHardestCards(
  reviews: ReviewLogRec[],
  cards: FlashcardRec[],
  bundles: BundleRec[],
  limit: number = 20,
  minReviews: number = 3
): HardestCard[] {
  // Per-card stats
  const stats = new Map<string, { correct: number; total: number }>();
  for (const r of reviews) {
    const s = stats.get(r.flashcardId) ?? { correct: 0, total: 0 };
    s.total++;
    if (isCorrect(r.quality)) s.correct++;
    stats.set(r.flashcardId, s);
  }

  const bundleName = (id: string | null | undefined): string => {
    if (!id) return "—";
    return bundles.find((b) => b.id === id)?.name ?? "—";
  };

  const out: HardestCard[] = [];
  for (const c of cards) {
    const s = stats.get(c.id);
    if (!s || s.total < minReviews) continue;
    out.push({
      cardId: c.id,
      front: c.front,
      back: c.back,
      bundleId: c.bundleId ?? null,
      bundleName: bundleName(c.bundleId),
      accuracy: s.correct / s.total,
      reviewCount: s.total,
      isLeech: c.isLeech,
    });
  }

  out.sort((a, b) => a.accuracy - b.accuracy || b.reviewCount - a.reviewCount);
  return out.slice(0, limit);
}
