// ─── Card kinds: basic / cloze / multiple-choice ────────────────
// Cloze syntax: {{answer}} or Anki-style {{c1::answer}} / {{c1::answer::hint}}.
// Choice cards: `back` is the correct answer, `choices` holds distractors.

import type { CardKind } from "./db";
export type { CardKind };

export const CARD_KINDS: CardKind[] = ["basic", "cloze", "choice"];

/** Old records predate `kind` — they are basic cards. */
export function cardKind(c: { kind?: string | null }): CardKind {
  return c.kind === "cloze" || c.kind === "choice" ? c.kind : "basic";
}

/** Raw cloze spans in source order, e.g. ["Paris", "1792"]. */
export function extractClozeAnswers(front: string): string[] {
  const out: string[] = [];
  const re = /\{\{(?:c\d+::)?(.+?)(?:::.+?)?\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(front)) !== null) out.push(m[1]);
  return out;
}

export function isCloze(front: string): boolean {
  return extractClozeAnswers(front).length > 0;
}

/** Front with every cloze span replaced by blanks (hint shown when present). */
export function maskCloze(front: string): string {
  return front.replace(/\{\{(?:c\d+::)?(.+?)(?:::(.+?))?\}\}/g, (_m, _ans, hint) =>
    hint ? `▯▯▯ (${hint})` : "▯▯▯"
  );
}

/** Front with cloze markup stripped, returning the raw unmasked sentence. */
export function unmaskCloze(front: string): string {
  return front.replace(/\{\{(?:c\d+::)?(.+?)(?:::.+?)?\}\}/g, "$1");
}

/** Replace cloze spans with "blank" (with hint if present) for TTS speech synthesis. */
export function speechCloze(front: string): string {
  return front.replace(/\{\{(?:c\d+::)?(.+?)(?:::(.+?))?\}\}/g, (_m, _ans, hint) =>
    hint ? `blank, hint: ${hint}` : "blank"
  );
}

export type ClozeSpan = {
  text: string;
  isBlank: boolean;
  hint?: string;
};

/** Parses text into an array of plain and blank spans for rich inline UI rendering. */
export function parseClozeSpans(front: string): ClozeSpan[] {
  const spans: ClozeSpan[] = [];
  const re = /\{\{(?:c\d+::)?(.+?)(?:::(.+?))?\}\}/g;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(front)) !== null) {
    if (m.index > lastIndex) {
      spans.push({ text: front.slice(lastIndex, m.index), isBlank: false });
    }
    spans.push({
      text: m[1],
      isBlank: true,
      hint: m[2] ? m[2].trim() : undefined,
    });
    lastIndex = re.lastIndex;
  }

  if (lastIndex < front.length) {
    spans.push({ text: front.slice(lastIndex), isBlank: false });
  }

  return spans;
}

/** Returns masked front if cloze card or contains cloze brackets, else plain front. */
export function formatCardFront(card: { front: string; kind?: string | null }): string {
  return cardKind(card) === "cloze" || isCloze(card.front) ? maskCloze(card.front) : card.front;
}

/** Non-mutating shuffle for presenting choice options. */
export function shuffled<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Clean a raw choices list: trim, drop empties and dupes. */
export function cleanChoices(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const t = r.trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

/** Clean raw distractors: trim, drop empties, drop dupes, and exclude correctAnswer so it never duplicates. */
export function cleanDistractors(raw: string[], correctAnswer?: string): string[] {
  const seen = new Set<string>();
  const ansKey = correctAnswer?.trim().toLowerCase();
  if (ansKey) {
    seen.add(ansKey);
  }
  const out: string[] = [];
  for (const r of raw) {
    const t = r.trim();
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out;
}

/**
 * Returns the full list of options that will be presented to the learner during review or exam.
 * Always includes the correct answer (`back`) exactly once, plus all unique distractors.
 */
export function getChoiceOptions(back: string, choices?: string[] | null): string[] {
  const answer = (back || "").trim();
  const distractors = cleanDistractors(choices ?? [], answer);
  return answer ? [answer, ...distractors] : distractors;
}

/**
 * Appends the correct answer to a choices list if it is not already present (case-insensitive).
 */
export function ensureChoiceAnswer(choices: string[], correctAnswer: string): string[] {
  const ans = correctAnswer.trim();
  if (!ans) return cleanChoices(choices);
  const exists = choices.some((c) => c.trim().toLowerCase() === ans.toLowerCase());
  if (exists) {
    return cleanChoices(choices);
  }
  return cleanChoices([...choices, ans]);
}

