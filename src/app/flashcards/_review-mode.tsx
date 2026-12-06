"use client";

import { useT } from "@/lib/i18n";

// ─── Flashcards — REVIEW mode ────────────────────────────────────
// Extracted from the 1,683-line monolith (lines ~847-1169). Renders:
// bundle overview, session run (flip card, MCQ, sprint, ratings),
// completion screen. All state stays in the parent; this is pure view.

import { Layers, Plus, Brain, Zap, Timer } from "lucide-react";
import { Button, EmptyState, Badge, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import { spotlightProps } from "@/lib/interactions";
import { Markdown } from "@/components/markdown";
import { Volume2, VolumeX } from "lucide-react";
import { RATING_BUTTONS } from "@/lib/card-status";
import { predictFsrsIntervals, type Sm2Like } from "@/lib/fsrs";
import { CardImage } from "@/components/card-image";
import type { CardImageRec } from "@/lib/db";
import { isCloze, speechCloze } from "@/lib/card-kinds";
import { ClozeCardText } from "@/components/cloze-card-text";
import { CardExample, CardTypeLabel } from "@/components/card-example";
import { adaptColor } from "@/lib/adapt-color";
import { useAppStore } from "@/lib/store";

export interface ReviewCard {
  id: string;
  front: string;
  back: string;
  frontDescription?: string | null;
  backDescription?: string | null;
  description?: string | null;
  meaning?: string | null;
  example?: string | null;
  type?: string | null;
  choices?: string[] | null;
  topic?: { name: string; subject?: { name?: string } | null } | null;
  reviewCount: number;
  nextReview: Date | string;
  intervalDays?: number;
  easeFactor?: number;
  consecutiveAgain?: number;
  lastReview?: Date | string | number | null;
  lapseCount?: number | null;
  fsrsStability?: number | null;
  fsrsDifficulty?: number | null;
  fsrsLapses?: number | null;
}

export interface ReviewModeProps<C extends ReviewCard> {
  // context
  selectedBundle: string;
  allDue: boolean;
  topicParam: string | null;
  bundles: { id: string; name: string; description?: string | null; color?: string | null; _count: { flashcards: number } }[];
  loaded: boolean;
  // queue state
  totalDue: number;
  completedCount: number;
  totalReviewed: number;
  learningQueueLength: number;
  activeCard: C | null;
  isFlipped: boolean;
  pickedChoice: string | null;
  sprintMode: boolean;
  sprintTimer: number;
  reviewing: boolean;
  nowMs: number;
  ttsSupported: boolean;
  speaking: boolean;
  // derived card helpers (kind logic lives in parent)
  cardKindOf: (c: C) => string;
  maskCloze: (s: string) => string;
  choiceOptions: string[];
  // blob side-images (Study OS); null when the card has none
  cardImageFront: CardImageRec | null;
  cardImageBack: CardImageRec | null;
  // callbacks
  onSelectBundle: (id: string) => void;
  onOpenCreate: () => void;
  onOpenBundleCreate: () => void;
  onFlip: () => void;
  onFlipTo: (v: boolean) => void;
  onPickChoice: (opt: string) => void;
  onRate: (value: number) => void;
  onToggleSprint: () => void;
  onStudyAgain: () => void;
  onBackToBundles: () => void;
  onSpeak: (text: string) => void;
  onStopTts: () => void;
}

import { AudioStudyPlayer } from "@/components/audio-study-player";
import { SwipeFlipCard } from "@/components/swipe-flip-card";
import { useState } from "react";

/**
 * Type size for a card face, chosen from how much text it has to hold.
 *
 * The card now grows to fit its content instead of clipping it, but a wall of
 * 36px Arabic turns one answer into a 1400px-tall card that has to be scrolled
 * to be read. Long answers step down a size so the whole card still lands on
 * one screen most of the time; short ones keep the display size.
 */
function faceTextClass(text: string | undefined): string {
  const len = text?.trim().length ?? 0;
  if (len > 400) return "text-lg sm:text-xl";
  if (len > 180) return "text-xl sm:text-2xl";
  return "text-3xl sm:text-4xl";
}

export function ReviewMode<C extends ReviewCard>(p: ReviewModeProps<C>) {
  const t = useT();
  const theme = useAppStore((s) => s.theme);
  const [isHandsFree, setIsHandsFree] = useState(false);

  // If Hands-Free Mode is active, render AudioStudyPlayer
  if (isHandsFree && p.activeCard) {
    return (
      <div className="mx-auto max-w-2xl pb-20 md:pb-6">
        <AudioStudyPlayer
          card={{ front: p.activeCard.front, back: p.activeCard.back }}
          isFlipped={p.isFlipped}
          onFlipTo={p.onFlipTo}
          onRate={p.onRate}
          onCloseHandsFree={() => setIsHandsFree(false)}
        />
      </div>
    );
  }
  // No bundle selected → overview grid
  if (!p.selectedBundle && !p.allDue && !p.topicParam) {
    return (
      <div className="space-y-8">
        <p className="text-sm text-muted-fg uppercase tracking-widest">
          Select a bundle to start reviewing
        </p>
        {p.bundles.length === 0 ? (
          <EmptyState
            icon={<Layers size={48} />}
            title={t("flashcards.noBundles")}
            description={t("ui.create_your_first_bundle_to_orga")}
            action={
              <Button onClick={() => p.onOpenBundleCreate()}>
                <Plus size={16} />{t("fc.createBundle")}</Button>
            }
          />
        ) : (
          <div className="auto-grid">
            {p.bundles.map((bundle) => {
              const tint = adaptColor(bundle.color || "#8083ff", theme);
              return (
              <button
                key={bundle.id}
                onClick={() => p.onSelectBundle(bundle.id)}
                {...spotlightProps()}
                className="spotlight-card group relative flex h-48 w-full flex-col justify-between rounded-2xl border border-[#1e293b] bg-[#111827] hover:border-[#6366f1]/50 p-5 transition-all duration-200 hover:-translate-y-0.5 text-start shadow-lg"
                style={{ backgroundImage: `radial-gradient(140% 120% at 0% 0%, ${tint}14, transparent 55%)` }}
              >
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-black transition-transform duration-200 group-hover:scale-110"
                  style={{
                    backgroundColor: `${tint}1f`,
                    color: tint,
                    boxShadow: `inset 0 0 0 1px ${tint}3d`,
                  }}
                >
                  {bundle.name.charAt(0)}
                </div>
                <div className="mt-3 min-w-0">
                  <h3 className="truncate text-lg font-bold text-white transition-colors group-hover:text-[#818cf8]">
                    {bundle.name}
                  </h3>
                  {bundle.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-fg">{bundle.description}</p>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span
                    className="rounded-full px-2.5 py-1 font-mono text-xs border border-[#1e293b]"
                    style={{ backgroundColor: `${tint}14`, color: tint }}
                  >
                    {bundle._count.flashcards} card{bundle._count.flashcards !== 1 ? "s" : ""}
                  </span>
                  <span className="text-xs font-bold text-[#818cf8] group-hover:underline">Open →</span>
                </div>
              </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (!p.loaded) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-full" />
        <div className="flex min-h-[340px] flex-col justify-between rounded-2xl border border-border bg-surface p-8 shadow-sm">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <div className="my-auto space-y-3 py-8 text-center">
            <Skeleton className="mx-auto h-6 w-3/4" />
            <Skeleton className="mx-auto h-4 w-1/2" />
          </div>
          <Skeleton className="mx-auto h-12 w-48 rounded-xl" />
        </div>
      </div>
    );
  }

  if (p.totalDue === 0 && p.completedCount === 0) {
    return (
      <EmptyState
        icon={<Brain size={48} />}
        title={t("flashcards.noCardsYet")}
        description={t("ui.create_your_first_flashcard_to_s")}
        action={
          <Button onClick={() => p.onOpenCreate()}>
            <Plus size={16} />{t("ui.create_first_card")}</Button>
        }
      />
    );
  }

  if (p.totalDue === 0 && p.completedCount > 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 text-center">
        <div className="rounded-2xl border border-success bg-success/5 p-8">
          <Zap size={48} className="mx-auto mb-4 text-success" />
          <p className="text-2xl font-bold uppercase tracking-tight">{t("review.complete")}</p>
          <p className="mt-2 text-sm text-muted-fg uppercase tracking-widest">
            You reviewed {p.totalReviewed} card{p.totalReviewed !== 1 ? "s" : ""} this session
          </p>
        </div>
        <div className="flex justify-center gap-4">
          <Button onClick={p.onStudyAgain}>{t("review.studyAgain")}</Button>
          <Button variant="secondary" onClick={p.onBackToBundles}>{t("cards.backToBundles")}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-20 md:pb-6">
      {/* Session stats bar */}
      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-muted-fg">
        <span>{p.completedCount} reviewed • {p.totalReviewed} total</span>
        <div className="flex gap-3">
          {p.learningQueueLength > 0 && (
            <Badge variant="warning">Relearning × {p.learningQueueLength}</Badge>
          )}
          <Badge variant="success"><Zap size={12} className="me-1" />{p.totalDue} in queue</Badge>
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div
          className="progress-fill rounded-full bg-primary-container"
          style={{
            transform: `scaleX(${(p.completedCount / Math.max(p.totalDue + p.completedCount, 1)) * 100}%)`,
          }}
        />
      </div>

      {/* Speed Sprint & Hands-Free Audio toggles */}
      <div className="flex items-center gap-3">
        <button
          onClick={p.onToggleSprint}
          className={cn(
            "pressable active:scale-[0.96] flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold uppercase tracking-widest",
            p.sprintMode ? "border-primary bg-primary-container text-on-primary-container" : "border-border text-muted-fg hover:border-primary"
          )}
        >
          <Timer size={14} />{t("ui.speed_sprint")}</button>

        <button
          onClick={() => {
            setIsHandsFree(true);
          }}
          className="pressable active:scale-[0.96] flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-primary hover:bg-primary/20"
        >
          <Volume2 size={14} />
          <span>Hands-Free Audio Mode</span>
        </button>
        {p.sprintMode && p.isFlipped && (
          <div className="flex items-center gap-2">
            <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
              <div
                className="progress-fill rounded-full bg-danger"
                // Matches the 1s tick so the bar drains continuously instead of
                // stepping once per second.
                style={{ transform: `scaleX(${(p.sprintTimer / 5) * 100}%)`, transitionDuration: "1000ms" }}
              />
            </div>
            <span className="text-xs font-bold text-danger">{p.sprintTimer}s</span>
          </div>
        )}
      </div>

      {/* 3D flip card — spring-driven and interruptible */}
      {p.activeCard && (
        <SwipeFlipCard
          flipped={p.isFlipped}
          onFlip={p.onFlip}
          disabled={p.sprintMode}
          role="button"
          aria-label={p.isFlipped ? t("ui.show_question") : t("ui.reveal_answer")}
          front={
            <>
              <span className="absolute inset-x-6 top-0 h-0.5 bg-gradient-to-r from-transparent via-accent to-transparent" />
              <div className="flex items-center justify-between px-7 pt-5">
                <div className="flex items-center gap-2">
                  <Badge>{t("cards.questionLabel")}</Badge>
                  {p.activeCard && p.cardKindOf(p.activeCard) !== "basic" && p.activeCard && (
                    <Badge className="border-primary/50 bg-primary-container/10 text-primary">
                      {p.cardKindOf(p.activeCard)}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {p.ttsSupported && p.activeCard && (
                    <button
                      type="button"
                      aria-label={t("flashcards.readQuestion")}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        const card = p.activeCard;
                        if (!card) return;
                        if (p.speaking) p.onStopTts();
                        else
                          p.onSpeak(
                            p.cardKindOf(card) === "cloze" || isCloze(card.front)
                              ? speechCloze(card.front)
                              : card.front
                          );
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-border/70 text-muted-fg transition-colors hover:border-primary/50 hover:text-primary hover:bg-primary-container/15"
                    >
                      {p.speaking ? <VolumeX size={13} /> : <Volume2 size={13} />}
                    </button>
                  )}

                </div>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center px-10 pb-4 text-center">
                {p.activeCard?.topic && (
                  <p className="mb-4 text-[10px] font-bold uppercase tracking-widest text-muted-fg/70">
                    {p.activeCard.topic.subject?.name ?? t("ui.general")} › {p.activeCard.topic.name}
                  </p>
                )}
                <div className={cn("font-bold leading-relaxed tracking-tight", faceTextClass(p.activeCard?.front))}>
                  {p.activeCard && (
                    <ClozeCardText card={p.activeCard} isFlipped={false} showBackNote={false} />
                  )}
                </div>
                {p.cardImageFront && (
                  <div className="mt-5">
                    <CardImage rec={p.cardImageFront} />
                  </div>
 )}
                {p.activeCard?.frontDescription && (
                  <p className="mt-4 max-w-[28rem] text-sm font-normal normal-case tracking-normal leading-relaxed text-muted-fg">
                    {p.activeCard.frontDescription}
                  </p>
                )}
                {p.activeCard && p.cardKindOf(p.activeCard) === "choice" && (
                  <div className="mt-6 grid w-full max-w-[28rem] gap-2" onClick={(e) => e.stopPropagation()}>
                    {p.choiceOptions.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          p.onPickChoice(opt);
                        }}
                        className="pressable active:scale-[0.96] rounded-xl border border-border bg-bg/60 px-4 py-2.5 text-sm font-bold tracking-tight text-fg hover:border-primary hover:text-primary hover:bg-primary-container/15"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between border-t border-border/60 px-7 py-3.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                <span className="font-mono">#{p.activeCard.id.slice(-4)}</span>
                <span className="flex animate-pulse items-center gap-1.5">{t("ui.click_or_press_space_to_reveal")}<Zap size={11} />
                </span>
              </div>
            </>
          }
          back={
            <>
              <span className="absolute inset-x-6 top-0 h-0.5 bg-gradient-to-r from-transparent via-accent-fg/60 to-transparent" />
              <div className="flex items-center justify-between px-7 pt-5">
                <Badge className="bg-on-primary-container/15 text-on-primary-container">{t("cards.answerLabel")}</Badge>
                {p.ttsSupported && (
                  <button
                    type="button"
                    aria-label={t("flashcards.readAnswer")}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.currentTarget.blur();
                      if (p.speaking) p.onStopTts();
                      else
                        p.onSpeak(
                          [
                            p.activeCard!.back,
                            p.activeCard!.backDescription ?? p.activeCard!.description,
                            p.activeCard!.meaning,
                            p.activeCard!.example,
                          ]
                            .filter((s): s is string => !!s?.trim())
                            .join("\n")
                        );
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-accent-fg/25 text-on-primary-container/70 transition-colors hover:border-accent-fg/60 hover:text-on-primary-container"
                  >
                    {p.speaking ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  </button>
                )}
              </div>
              <div className="flex flex-1 flex-col items-center justify-center px-10 pb-4 text-center">
                {p.cardImageBack && (
                  <div className="mb-5">
                    <CardImage rec={p.cardImageBack} />
                  </div>
                )}
                {p.pickedChoice !== null && p.cardKindOf(p.activeCard) === "choice" && (
                  <p
                    className={cn(
                      "mb-4 rounded-xl border px-3 py-1.5 text-xs font-bold uppercase tracking-widest",
                      p.pickedChoice === p.activeCard.back
                        ? "border-success/60 bg-success/10 text-success"
                        : "border-danger/60 bg-danger/10 text-danger"
                    )}
                  >
                    {p.pickedChoice === p.activeCard.back
                      ? "✓ Correct"
                      : `✗ You picked: ${p.pickedChoice.slice(0, 60)}`}
                  </p>
                )}
                <CardTypeLabel type={p.activeCard.type} tone="dark" className="mb-3" />
                <div className={cn("[&_p]:text-on-primary-container [&_li]:text-on-primary-container font-bold leading-relaxed tracking-tight text-on-primary-container [&_.md-p]:text-on-primary-container", faceTextClass(p.activeCard.back))}>
                  {p.cardKindOf(p.activeCard) === "cloze" || isCloze(p.activeCard.front) ? (
                    <ClozeCardText
                      card={p.activeCard}
                      isFlipped={true}
                      showAnswerPill={true}
                      showBackNote={true}
                      blankClassName="border-on-primary-container/40 text-on-primary-container"
                      revealedClassName="bg-on-primary-container/20 text-on-primary-container border-on-primary-container/40 underline decoration-on-primary-container/70"
                    />
                  ) : (
                    <Markdown content={p.activeCard.back} align="center" />
                  )}
                </div>
                {(p.activeCard.backDescription ?? p.activeCard.description) && (
                  <p className="mt-4 max-w-[28rem] text-sm font-normal normal-case tracking-normal leading-relaxed text-on-primary-container/70">
                    {p.activeCard.backDescription ?? p.activeCard.description}
                  </p>
                )}
                <CardExample card={p.activeCard} highlight={p.activeCard.back} tone="dark" className="max-w-[28rem]" />
              </div>
              <div className="flex items-center justify-between border-t border-accent-fg/15 px-7 py-3.5 text-[10px] font-bold uppercase tracking-widest text-on-primary-container/70">
                <span className="font-mono">#{p.activeCard.id.slice(-4)}</span>
                <span>{t("ui.rate_it_below")}</span>
              </div>
            </>
          }
        />
      )}

      {/* Show Answer button */}
      {!p.isFlipped && p.activeCard && (
        <Button className="w-full min-h-[48px] flex items-center justify-center gap-2 text-base" onClick={() => p.onFlipTo(true)}>
          <span>{t("cards.showAnswer")}</span>
          <kbd className="rounded border border-current/30 bg-primary-fg/15 px-2 py-0.5 font-mono text-xs font-bold shadow-xs">Space</kbd>
        </Button>
      )}

      {/* Rating buttons */}
      {p.isFlipped && (() => {
        const cardState: (Sm2Like & { fsrsStability?: number | null; fsrsDifficulty?: number | null; fsrsLapses?: number | null }) | null = p.activeCard ? {
          intervalDays: p.activeCard.intervalDays ?? 0,
          easeFactor: p.activeCard.easeFactor ?? 2.5,
          reviewCount: p.activeCard.reviewCount,
          consecutiveAgain: p.activeCard.consecutiveAgain ?? 0,
          lastReview: p.activeCard.lastReview,
          lapseCount: p.activeCard.lapseCount,
          fsrsStability: p.activeCard.fsrsStability,
          fsrsDifficulty: p.activeCard.fsrsDifficulty,
          fsrsLapses: p.activeCard.fsrsLapses,
        } : null;
        const predictions = cardState
          ? predictFsrsIntervals(cardState, p.nowMs)
          : { again: "10m", hard: "1d", good: "3d", easy: "7d" };

        const gradeKeyFor = (val: number): keyof typeof predictions =>
          val === 0 ? "again" : val === 3 ? "hard" : val === 4 ? "good" : "easy";

        return (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {RATING_BUTTONS.map((q, idx) => {
              const interval = predictions[gradeKeyFor(q.value)];
              return (
                <button
                  key={q.value}
                  className={cn(
                    // `pressable` owns the transition (transform + colour, 150ms);
                    // `transition-all` here would drag in layout properties.
                    "pressable active:scale-[0.96] min-h-[48px] rounded-2xl border bg-bg p-3 text-center flex flex-col items-center justify-center sm:p-4",
                    q.color
                  )}
                  onClick={() => p.onRate(q.value)}
                  disabled={false}
                >
                  <div className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
                    <p className="text-sm font-bold uppercase tracking-tight sm:tracking-tighter">{q.label}</p>
                    <span className="rounded-md bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-fg/80">
                      {interval}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-center gap-1">
                    <kbd className="rounded border border-current/30 px-1.5 py-0.5 font-mono text-[10px] font-bold opacity-80">
                      {idx + 1}
                    </kbd>
                  </div>
                </button>
              );
            })}
            </div>
          </>
        );
      })()}

      <p className="text-center font-mono text-[11px] text-muted-fg/70">
        <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 text-[10px] text-fg font-bold">Space</kbd> {t("cards.showAnswer").toLowerCase()} • <kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 text-[10px] text-fg font-bold">1</kbd>-<kbd className="rounded border border-border/80 bg-muted/60 px-1.5 py-0.5 text-[10px] text-fg font-bold">4</kbd> {t("review.rate") || "rate"}
      </p>
    </div>
  );
}
