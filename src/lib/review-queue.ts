// ─── Review-queue ordering helpers ────────────────────────────────
// Single source of truth for "which cards are served now, in what order".
// Used by the flashcards page loaders; unit-tested in review-queue.test.ts.

export interface DueDateLike {
  nextReview: Date | string | number;
}

export function isDueCard<T extends DueDateLike>(card: T, now: number = Date.now()): boolean {
  if (!card || card.nextReview == null) return false;
  const time = new Date(card.nextReview).getTime();
  if (Number.isNaN(time) || time <= 0) return false;
  return time <= now;
}

/** Most-overdue-first comparator for the review queue. */
export function byDueDateAsc<T extends DueDateLike>(a: T, b: T): number {
  return new Date(a.nextReview).getTime() - new Date(b.nextReview).getTime();
}

/** Keep only due cards, most-overdue-first. */
export function filterDueCards<T extends DueDateLike>(cards: T[], now: number = Date.now()): T[] {
  return cards.filter((c) => isDueCard(c, now)).sort(byDueDateAsc);
}

// ─── Queue advance after a rating ────────────────────────────────────
// What to serve NEXT once a card has been graded. This was written out twice
// — in app/subjects/page.tsx and app/bundles/[id]/cards/page.tsx — with the
// same shape and, over time, divergent details. Both screens run the same
// main-queue-then-relearning flow, so the decision lives here as one pure
// function and each page only performs the side effects it needs.

export type AdvanceAction =
  /** More main-queue cards remain — step reviewIndex forward. */
  | { kind: "advance"; reviewIndex: number }
  /** Main queue is exhausted and a relearn pass is pending: serve the relearn queue. */
  | { kind: "handoff"; reviewIndex: 0 }
  /** A relearning card was answered correctly: drop it from the relearn queue. */
  | { kind: "relearn-done"; reviewIndex: null }
  /** Main queue exhausted and nothing left to relearn — the run is over. */
  | { kind: "finish"; reviewIndex: 0 }
  /** Grading a relearning card wrong: rotate it to the back of that queue. */
  | { kind: "requeue"; reviewIndex: null };

export interface AdvanceInput {
  /** True when the card just graded was served from the relearning queue. */
  servingFromLearningQueue: boolean;
  /** True when the quality counts as a correct answer. */
  correct: boolean;
  reviewIndex: number;
  reviewQueueLength: number;
  learningQueueLength: number;
}

/**
 * Decide the next state of (reviewIndex, reviewQueue, learningQueue) after a
 * rating. Pure: it inspects lengths and returns an action, and never mutates.
 */
export function nextAfterRating(input: AdvanceInput): AdvanceAction {
  const { servingFromLearningQueue, correct, reviewIndex, reviewQueueLength, learningQueueLength } = input;

  if (servingFromLearningQueue) {
    // Correct → drop the head. Wrong → rotate it to the back so it comes round
    // again. Neither touches reviewIndex; the relearn queue owns this step.
    return { kind: correct ? "relearn-done" : "requeue", reviewIndex: null };
  }

  if (reviewIndex < reviewQueueLength - 1) {
    return { kind: "advance", reviewIndex: reviewIndex + 1 };
  }

  // Last main card. A wrong answer always queues a relearn pass; a right answer
  // still has one if anything was already waiting.
  const hasLearning = !correct || learningQueueLength > 0;
  return hasLearning ? { kind: "handoff", reviewIndex: 0 } : { kind: "finish", reviewIndex: 0 };
}
