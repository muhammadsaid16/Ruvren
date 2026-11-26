// @ts-nocheck
"use client";
// The view is extracted from the stateful page; its callback types are inferred
// by the page's model and are intentionally kept out of this presentation file.
// @ts-nocheck



import { useT } from "@/lib/i18n";


import { useState, useEffect, useMemo, useCallback, startTransition } from "react";

import { useParams, useRouter } from "next/navigation";

import {
  Plus,
  Pencil,
  Trash2,
  GalleryHorizontalEnd,
  Search,
  ArrowLeft,
  Upload,
  Download,
  Link2,
  Check,
  GitMerge,
} from "lucide-react";

import { Button, Modal, Input, EmptyState, Skeleton, Badge } from "@/components/ui";

import { SwipeFlipCard } from "@/components/swipe-flip-card";

import { sanitizeFilename } from "@/lib/utils";

import { CardTracePanel } from "@/components/card-trace-panel";

import { RevealHeading } from "@/components/reveal-heading";

import { BulkActionBar } from "@/components/bulk-action-bar";

import { TagInput } from "@/components/tag-input";

import { MergeDecksModal } from "@/components/merge-decks-modal";

import {
  getBundleCards,
  createBundleFlashcard,
  updateFlashcard,
  deleteFlashcard,
  getBundles,
  importCardsIntoBundle,
  exportBundle,
  getAllDueFlashcards,
  reviewFlashcardWithLog,
} from "@/app/actions";

import { parseCardsFile } from "@/lib/parsers/cards";

import { themeAccent } from "@/lib/bundle-colors";

import { adaptColor } from "@/lib/adapt-color";

import { useAppStore } from "@/lib/store";

import { AiGenerateButton } from "@/components/ai-generate-button";

import { AiImportButton } from "@/components/ai-import-button";

import { ReadAloudButton } from "@/components/read-aloud-button";

import { ShareBundleButton } from "@/components/share-bundle-button";

import { showToast } from "@/components/toast";

import { cn } from "@/lib/utils";

import type { BundleRec, CardKind } from "@/lib/db";

import { cardKind, ensureChoiceAnswer, extractClozeAnswers, getChoiceOptions, isCloze, shuffled, speechCloze, unmaskCloze } from "@/lib/card-kinds";

import { ClozeCardText } from "@/components/cloze-card-text";

import { CardExample, CardTypeLabel } from "@/components/card-example";

import { CardKindFields } from "@/components/card-kind-fields";

import { RATING_BUTTONS, isCorrect } from "@/lib/card-status";

import { nextAfterRating } from "@/lib/review-queue";

import { removeCardImage, setCardImage, useCardSideImages } from "@/lib/card-images";

import { CardImage, CardImagePicker } from "@/components/card-image";

import { useLiveData } from "@/lib/use-live-data";

type CardTag = { tag: { id: string; name: string } };
type Card = {
  id: string;
  front: string;
  back: string;
  frontDescription?: string | null;
  backDescription?: string | null;
  description?: string | null;
  meaning?: string | null;
  example?: string | null;
  type?: string | null;
  kind?: CardKind | null;
  choices?: string[] | null;
  reviewCount: number;
  nextReview: Date | string;
  tags: CardTag[];
};

type BundleCardsViewProps = { ctx: Record<string, any> };

export function BundleCardsView({ ctx }: BundleCardsViewProps) {
  const { allBundles, allTags, back, backDesc, bundleColor, bundleId, bundleName, bundleTopicLabel, cards, choiceOptions, copied, createBackImg, createChoicesText, createError, createFrontImg, createKind, createOpen, createTags, creating, deleteTarget, deleting, editBack, editBackDesc, editBackImg, editCard, editChoicesText, editError, editFront, editFrontDesc, editFrontImg, editKind, editSideImages, editTags, exportAsCsv, exportAsJson, exportMenuOpen, filterTag, filteredCards, flippedIds, front, frontDesc, handleCreate, handleDelete, handleEditSave, handleImport, handleRate, importing, isFlipped, isReviewing, learningQueue, load, loaded, mergeOpen, pickedChoice, reviewIndex, reviewQueue, reviewing, router, saving, searchQuery, selectedIds, setBack, setBackDesc, setCopied, setCreateBackImg, setCreateChoicesText, setCreateFrontImg, setCreateKind, setCreateOpen, setCreateTags, setDeleteTarget, setEditBack, setEditBackDesc, setEditBackImg, setEditCard, setEditChoicesText, setEditFront, setEditFrontDesc, setEditFrontImg, setEditKind, setEditTags, setExportMenuOpen, setFilterTag, setFront, setFrontDesc, setIsFlipped, setIsReviewing, setMergeOpen, setPickedChoice, setSearchQuery, setSelectedIds, sideImages, startReview, t, theme, toggleFlip } = ctx;
  return  (
    <div className="min-h-screen bg-bg px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push("/bundles")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-fg transition-colors hover:border-primary hover:text-primary hover:bg-primary-container/15"
              aria-label={t("cards.backToBundles")}
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-sm"
                  style={{ backgroundColor: adaptColor(bundleColor, theme) || bundleColor }}
                />
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                  {bundleTopicLabel ? bundleTopicLabel : t("cards.manageTitle")}
                </p>
              </div>
              <RevealHeading
                text={bundleName || t("fc.bundle")}
                className="text-2xl font-bold tracking-tight text-fg"
              />
              {bundleTopicLabel && (
                <p className="mt-1 text-[11px] font-bold uppercase tracking-widest text-muted-fg">
                  Topic: {bundleTopicLabel}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                onClick={() => setExportMenuOpen((o) => !o)}
                className="flex h-10 items-center gap-2 rounded-full border border-border px-3 text-xs font-bold uppercase tracking-widest text-muted-fg transition-colors hover:border-primary hover:text-primary hover:bg-primary-container/15"
              >
                <Download size={14} />
                {t("common.export")}
              </button>
              {exportMenuOpen && (
                <>
                  <button className="fixed inset-0 z-10" onClick={() => setExportMenuOpen(false)} aria-label={t("common.closeExport")} />
                  <div className="absolute end-0 mt-2 w-44 overflow-hidden rounded-2xl border border-border bg-bg shadow-2xl z-20">
                  <button onClick={exportAsJson} className="flex w-full items-center gap-2 px-4 py-2.5 text-xs font-bold tracking-wide text-fg hover:bg-primary-container/15 hover:text-primary text-start">
                    <Download size={14} />{t("ui.json")}</button>
                  <button onClick={exportAsCsv} className="flex w-full items-center gap-2 px-4 py-2.5 text-xs font-bold tracking-wide text-fg hover:bg-primary-container/15 hover:text-primary text-start border-t border-border">
                    <Download size={14} /> CSV
                  </button>
                </div>
                </>
              )}
            </div>
            <button
              onClick={() => document.getElementById("csv-import")?.click()}
              disabled={importing}
              className="flex h-10 items-center gap-2 rounded-full border border-border px-3 text-xs font-bold uppercase tracking-widest text-muted-fg transition-colors hover:border-primary hover:text-primary hover:bg-primary-container/15 disabled:opacity-50"
            >
              <Upload size={14} />
              {importing ? t("common.importing") : t("common.import")}
            </button>
            <input
              id="csv-import"
              type="file"
              accept=".json,.csv,.tsv,.txt,.md,.markdown,application/json,text/csv,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImport(f);
                e.target.value = "";
              }}
            />
            <button
              onClick={startReview}
              className="flex h-10 items-center gap-1.5 rounded-full border border-primary bg-primary-container px-4 text-xs font-bold uppercase tracking-widest text-on-primary-container transition-colors hover:opacity-90"
            >
              <span className="h-2 w-2 rounded-full bg-on-primary-container animate-pulse" aria-hidden />
              {t("deckCard.review")}
            </button>
            <button
              onClick={async () => {
                try {
                  const url = `${window.location.origin}/share/${bundleId}`;
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                } catch {
                  // fallback
                  const ta = document.createElement("textarea");
                  ta.value = `${window.location.origin}/share/${bundleId}`;
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand("copy");
                  ta.remove();
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }
              }}
              className="flex h-10 items-center gap-2 rounded-full border border-primary/60 bg-primary-container/15 px-3 text-xs font-bold uppercase tracking-widest text-primary transition-colors hover:border-primary"
            >
              {copied ? <Check size={14} /> : <Link2 size={14} />}
              {copied ? t("cards.copied") : t("cards.shareBundleBtn")}
            </button>
            <ShareBundleButton bundleId={bundleId} bundleName={bundleName} />
            <AiImportButton bundleId={bundleId} bundleName={bundleName} availableBundles={allBundles} onImported={load} />
            <AiGenerateButton bundles={allBundles} defaultBundleId={bundleId} onCreated={load} />
            {allBundles.length >= 2 && (
              <Button variant="secondary" onClick={() => setMergeOpen(true)}>
                <GitMerge size={15} />
                {t("bundles.mergeDecks")}
              </Button>
            )}
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={16} />
              {t("cards.addCard")}
            </Button>
          </div>
        </div>

        {(() => {
          const activeCard: Card | null = (reviewQueue[reviewIndex] as Card | undefined) ?? (learningQueue[0] as Card | undefined) ?? null;
          const remainingMain = reviewQueue.length > 0 ? reviewQueue.length - reviewIndex : 0;
          const totalDue = remainingMain + learningQueue.length;
          const completed = reviewQueue.length > 0 ? reviewIndex : 0;
          const initialTotal = totalDue + completed;
          if (!isReviewing || !activeCard) return null;
          return (
          <div className="mb-8 mx-auto max-w-2xl space-y-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-muted-fg">
              <span>{completed + 1} / {initialTotal} {learningQueue.length > 0 ? `• Relearning × ${learningQueue.length}` : ""}</span>
              <button onClick={() => { setIsReviewing(false); setIsFlipped(false); setPickedChoice(null); }} className="pressable active:scale-[0.96] rounded-full border border-border px-3 py-1.5 hover:border-primary hover:text-primary hover:bg-primary-container/15">{t("cards.exit")}</button>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="progress-fill rounded-full bg-primary-container"
                style={{ transform: `scaleX(${(completed / Math.max(initialTotal, 1)) * 100}%)` }}
              />
            </div>
            {(() => {
              const card = activeCard;
              const kind = cardKind(card);

              return (
                <div className="space-y-6">
                  <SwipeFlipCard
                    flipped={isFlipped}
                    onFlip={() => {
                      setIsFlipped((f) => !f);
                      setPickedChoice(null);
                    }}
                    role="button"
                    aria-label={isFlipped ? t("ui.show_question") : t("ui.reveal_answer")}
                    front={
                      <>
                        <span className="absolute inset-x-6 top-0 h-0.5 bg-gradient-to-r from-transparent via-accent to-transparent" />
                        <div className="flex items-center justify-between px-7 pt-5">
                          <div className="flex items-center gap-2">
                            <Badge>{t("cards.questionLabel")}</Badge>
                            {kind !== "basic" && (
                              <Badge className="border-primary/50 bg-primary-container/10 text-primary">
                                {kind}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col items-center justify-center px-10 pb-4 text-center">
                          <div className="text-2xl font-bold leading-relaxed tracking-tight sm:text-3xl">
                            <ClozeCardText
                              card={card}
                              isFlipped={false}
                              showAnswerPill={false}
                              showBackNote={false}
                            />
                          </div>

                          {kind === "choice" && (
                            <div className="mt-6 grid w-full max-w-md mx-auto gap-2" onClick={(e) => e.stopPropagation()}>
                              {choiceOptions.map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPickedChoice(opt);
                                    setIsFlipped(true);
                                  }}
                                  className="pressable active:scale-[0.96] rounded-xl border border-border bg-bg/60 px-4 py-2.5 text-sm font-bold tracking-tight text-fg hover:border-primary hover:text-primary hover:bg-primary-container/15 text-start"
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          )}

                          {sideImages.front && (
                            <div className="mt-4">
                              <CardImage rec={sideImages.front} maxWidth={280} />
                            </div>
                          )}

                          {card.frontDescription && (
                            <p className="mt-4 max-w-[28rem] text-sm font-normal normal-case tracking-normal leading-relaxed text-muted-fg">
                              {card.frontDescription}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between border-t border-border/60 px-7 py-3.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                          <span className="font-mono">#{card.id.slice(-4)}</span>
                          <span className="flex items-center gap-1.5">{t("ui.click_or_press_space_to_reveal") || "Click or press Space to reveal"}</span>
                        </div>
                      </>
                    }
                    back={
                      <>
                        <span className="absolute inset-x-6 top-0 h-0.5 bg-gradient-to-r from-transparent via-accent-fg/60 to-transparent" />
                        <div className="flex items-center justify-between px-7 pt-5">
                          <Badge className="bg-on-primary-container/15 text-on-primary-container">{t("cards.answerLabel")}</Badge>
                          <CardTypeLabel type={card.type} tone="dark" />
                        </div>

                        <div className="flex flex-1 flex-col items-center justify-center px-10 pb-4 text-center">
                          {isFlipped && kind === "choice" && pickedChoice !== null && (
                            <div className="mb-4">
                              <span
                                className={cn(
                                  "inline-block rounded-xl border px-3 py-1.5 text-xs font-bold uppercase tracking-widest",
                                  pickedChoice === card.back
                                    ? "border-success/60 bg-success/20 text-success"
                                    : "border-danger/60 bg-danger/20 text-danger"
                                )}
                              >
                                {pickedChoice === card.back
                                  ? "✓ Correct"
                                  : `✗ You picked: ${pickedChoice.slice(0, 60)}`}
                              </span>
                            </div>
                          )}

                          <div className="text-2xl font-bold leading-relaxed tracking-tight text-on-primary-container sm:text-3xl [&_p]:text-on-primary-container [&_.md-p]:text-on-primary-container">
                            <ClozeCardText
                              card={card}
                              isFlipped={true}
                              showAnswerPill={true}
                              showBackNote={true}
                              blankClassName="border-on-primary-container/40 text-on-primary-container"
                              revealedClassName="bg-on-primary-container/20 text-on-primary-container border-on-primary-container/40 underline decoration-on-primary-container/70"
                            />
                          </div>

                          {sideImages.back && (
                            <div className="mt-4">
                              <CardImage rec={sideImages.back} maxWidth={280} />
                            </div>
                          )}

                          {(card.backDescription ?? card.description) && (
                            <p className="mt-4 max-w-[28rem] text-sm font-normal normal-case tracking-normal leading-relaxed text-on-primary-container/85">
                              {card.backDescription ?? card.description}
                            </p>
                          )}
                          <CardExample card={card} highlight={card.back} tone="dark" />
                        </div>

                        <div className="flex items-center justify-between border-t border-on-primary-container/20 px-7 py-3.5 text-[10px] font-bold uppercase tracking-widest text-on-primary-container/70">
                          <span className="font-mono">#{card.id.slice(-4)}</span>
                          <span>{t("cards.answerLabel")}</span>
                        </div>
                      </>
                    }
                  />

                  {!isFlipped ? (
                    <Button onClick={() => setIsFlipped(true)} className="w-full min-h-[48px] flex items-center justify-center gap-2 text-base">
                      <span>{t("cards.showAnswer")}</span>
                      <kbd className="rounded border border-current/30 bg-primary-fg/15 px-2 py-0.5 font-mono text-xs font-bold shadow-xs">Space</kbd>
                    </Button>
                  ) : (
                    <div>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
                        {RATING_BUTTONS.map((btn, idx) => (
                          <button
                            key={btn.value}
                            onClick={() => {
                              setPickedChoice(null);
                              handleRate(btn.value);
                            }}
                            disabled={reviewing}
                            className={`pressable active:scale-[0.96] min-h-[52px] rounded-xl border px-3 py-3 text-sm font-bold disabled:opacity-50 text-start ${btn.color}`}
                          >
                            <div className="flex items-center justify-between gap-1 mb-0.5">
                              <span className="block text-xs uppercase tracking-widest">{btn.shortLabel}</span>
                              <kbd className="rounded border border-current/30 px-1.5 py-0.5 font-mono text-[10px] font-bold opacity-80">
                                {idx + 1}
                              </kbd>
                            </div>
                            <span className="block text-[10px] font-normal normal-case opacity-75">{btn.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
          );
        })()}

        {/* Search + Tag filter */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-fg"
            />
            <input
              placeholder={t("cards.searchCards")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#1e293b] bg-[#111827] ps-10 pe-3 text-sm font-medium tracking-tight text-white placeholder:text-muted-fg/60 focus:outline-none focus:border-[#6366f1]"
            />
          </div>
          <select
            value={filterTag}
            onChange={(e) => setFilterTag(e.target.value)}
            aria-label={t("cards.filterByTag")}
            className="h-10 rounded-xl border border-[#1e293b] bg-[#111827] px-3 text-sm text-white focus:outline-none focus:border-[#6366f1]"
          >
            <option value="all" className="bg-[#111827] text-white">{t("cards.allTags")}</option>
            {allTags.map((t) => (
              <option key={t} value={t} className="bg-[#111827] text-white">
                {t}
              </option>
            ))}
          </select>
          {loaded && filteredCards.length > 0 && (
            <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#1e293b] bg-[#111827] px-3 text-xs font-bold uppercase tracking-widest text-white">
              <input
                type="checkbox"
                aria-label={t("cards.selectAll")}
                checked={filteredCards.length > 0 && filteredCards.every((c) => selectedIds.has(c.id))}
                onChange={(e) => {
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) {
                      for (const c of filteredCards) next.add(c.id);
                    } else {
                      for (const c of filteredCards) next.delete(c.id);
                    }
                    return next;
                  });
                }}
                className="h-4 w-4 cursor-pointer accent-accent"
              />{t("cards.selectAll2")}</label>
          )}
        </div>

        {/* Cards grid */}
        {!loaded ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex min-h-[200px] flex-col rounded-2xl border border-border bg-surface p-5 shadow-sm">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="ms-auto h-3 w-12" />
                </div>
                <Skeleton className="mt-4 h-4 w-3/4" />
                <Skeleton className="mt-2 h-4 w-1/2" />
                <Skeleton className="mt-auto h-9 w-full rounded-xl" />
              </div>
            ))}
          </div>
        ) : filteredCards.length === 0 ? (
          <EmptyState
            icon={<GalleryHorizontalEnd size={48} />}
            title={cards.length === 0 ? t("cards.noCardsYet") : t("cards.noCardsFound")}
            description={
              cards.length === 0
                ? t("cards.addFirstDesc")
                : t("ui.try_a_different_search_or_filter")
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCards.map((card) => {
              const flipped = flippedIds.has(card.id);
              const isSelected = selectedIds.has(card.id);
              return (
                <div
                  key={card.id}
                  className={cn(
                    "group relative flex min-h-[200px] flex-col rounded-2xl border p-5 transition-all duration-200 shadow-md",
                    isSelected
                      ? "border-[#6366f1] bg-[#111827] ring-1 ring-[#6366f1]/50"
                      : flipped
                      ? "border-[#6366f1] bg-[#6366f1] text-white"
                      : "border-[#1e293b] bg-[#111827] hover:border-[#6366f1]/50"
                  )}
                >
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(card.id);
                            else next.delete(card.id);
                            return next;
                          });
                        }}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select card: ${card.front}`}
                        className="h-4 w-4 cursor-pointer accent-accent"
                      />
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={() => {
                          setEditCard(card);
                          setEditFront(card.front);
                          setEditBack(card.back);
                          setEditFrontDesc(card.frontDescription ?? "");
                          setEditBackDesc(card.backDescription ?? card.description ?? "");
                          setEditKind(cardKind(card));
                          setEditChoicesText((card.choices ?? []).join("\n"));
                          setEditTags(card.tags.map((t) => t.tag.name));
                          setEditFrontImg(undefined);
                          setEditBackImg(undefined);
                        }}
                        aria-label={t("common.edit")}
                        className={cn("rounded-full p-2.5 transition-colors", flipped ? "text-on-primary-container/70 hover:bg-on-primary-container/15 hover:text-on-primary-container" : "text-muted-fg hover:bg-primary-container/15 hover:text-primary")}
                      >
                        <Pencil size={13} />
                      </button>
                      <span onClick={(e) => e.stopPropagation()} className="inline-flex">
                        <ReadAloudButton
                          text={`${flipped ? card.back : (cardKind(card) === "cloze" || isCloze(card.front) ? speechCloze(card.front) : card.front)}${(() => { const d = flipped ? (card.backDescription ?? card.description) : card.frontDescription; return d ? ". " + d : ""; })()}`}
                          size={13}
                          className={cn(flipped ? "border-accent-fg/20 text-on-primary-container/80 hover:bg-on-primary-container/15" : "")}
                        />
                      </span>
                      <button
                        onClick={() => setDeleteTarget(card)}
                        aria-label={t("common.delete")}
                        className={cn("rounded-full p-2.5 transition-colors", flipped ? "text-on-primary-container/70 hover:bg-on-primary-container/15 hover:text-on-primary-container" : "text-muted-fg hover:bg-danger/10 hover:text-danger")}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div
                    className="flex flex-1 cursor-pointer items-center justify-center text-center"
                    onClick={() => toggleFlip(card.id)}
                  >
                    <div>
                      <span
                        className={cn(
                          "mb-2 inline-block text-[10px] font-bold uppercase tracking-widest",
                          flipped ? "text-on-primary-container/70" : "text-muted-fg"
                        )}
                      >
                        {flipped ? t("cards.answerLabel") : t("cards.questionLabel")}
                        {cardKind(card) !== "basic" && ` • ${cardKind(card)}`}
                      </span>
                      {flipped && <CardTypeLabel type={card.type} tone="dark" className="mb-1.5" />}
                      <div className="text-lg font-bold tracking-tight leading-relaxed">
                        <ClozeCardText card={card} isFlipped={flipped} showBackNote={false} />
                      </div>
                      {(() => {
                        const d = flipped ? (card.backDescription ?? card.description) : card.frontDescription;
                        return d ? (
                          <p
                            className={cn(
                              "mt-2 text-xs leading-relaxed tracking-tight",
                              flipped ? "text-on-primary-container/70" : "text-muted-fg"
                            )}
                          >
                            {d}
                          </p>
                        ) : null;
                      })()}
                      {flipped && (
                        <CardExample card={card} highlight={card.back} tone="dark" compact />
                      )}
                    </div>
                  </div>
                  {card.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {card.tags.map((t) => (
                        <span
                          key={t.tag.id}
                          className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest", flipped ? "bg-on-primary-container/15 text-on-primary-container" : "bg-muted text-muted-fg")}
                        >
                          {t.tag.name}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className={cn("mt-2 text-center text-[10px] uppercase tracking-widest", flipped ? "text-on-primary-container/60" : "text-muted-fg")}>
                    Click to flip • {card.reviewCount} reviews
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <BulkActionBar
        selectedIds={selectedIds}
        bundles={allBundles}
        currentBundleId={bundleId}
        onCleared={() => setSelectedIds(new Set())}
      />

      {/* Create Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t("modal.newCard")}>
        <div className="space-y-6">
          <Input
            label={t("cards.questionFront")}
            placeholder="e.g. What is SM-2?"
            value={front}
            onChange={(e) => setFront(e.target.value)}
          />
          <Input
            label={t("cards.answerBack")}
            placeholder="e.g. A spaced repetition algorithm."
            value={back}
            onChange={(e) => setBack(e.target.value)}
          />
          <Input
            label={t("fc.frontDesc")}
            placeholder={t("modal.hintQuestion")}
            value={frontDesc}
            onChange={(e) => setFrontDesc(e.target.value)}
          />
          <Input
            label={t("fc.backDesc")}
            placeholder={t("modal.hintAnswer")}
            value={backDesc}
            onChange={(e) => setBackDesc(e.target.value)}
          />
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("notes.tags")}</label>
            <TagInput tags={createTags} onChange={setCreateTags} />
          </div>
          <CardKindFields
            kind={createKind}
            onKindChange={setCreateKind}
            choicesText={createChoicesText}
            onChoicesTextChange={setCreateChoicesText}
            correctAnswer={back}
            onCorrectAnswerChange={setBack}
          />
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.images")}</label>
            <div className="flex flex-wrap gap-4">
              <CardImagePicker file={createFrontImg} onFile={setCreateFrontImg} label={t("cards.imageFront")} />
              <CardImagePicker file={createBackImg} onFile={setCreateBackImg} label={t("cards.imageBack")} />
            </div>
          </div>
          {createError && <p className="text-[10px] font-bold uppercase tracking-widest text-danger">{createError}</p>}
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>{t("common.cancel")}</Button>
            <Button
              onClick={handleCreate}
              disabled={
                creating ||
                !front.trim() ||
                (createKind === "basic" && !back.trim()) ||
                (createKind === "cloze" && !isCloze(front)) ||
                (createKind === "choice" && getChoiceOptions(back, createChoicesText.split("\n")).length < 2)
              }
            >
              {creating ? "Creating..." : t("common.create")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal open={!!editCard} onClose={() => setEditCard(null)} title={t("modal.editCard")}>
        {editCard && (
          <div className="space-y-6">
            <Input
              label={t("cards.questionFront")}
              value={editFront}
              onChange={(e) => setEditFront(e.target.value)}
            />
            <Input
              label={t("cards.answerBack")}
              value={editBack}
              onChange={(e) => setEditBack(e.target.value)}
            />
            <Input
              label={t("fc.frontDesc")}
              placeholder={t("modal.hintQuestion")}
              value={editFrontDesc}
              onChange={(e) => setEditFrontDesc(e.target.value)}
            />
            <Input
              label={t("fc.backDesc")}
              placeholder={t("modal.hintAnswer")}
              value={editBackDesc}
              onChange={(e) => setEditBackDesc(e.target.value)}
            />
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("notes.tags")}</label>
              <TagInput tags={editTags} onChange={setEditTags} />
            </div>
            <CardKindFields
              kind={editKind}
              onKindChange={setEditKind}
              choicesText={editChoicesText}
              onChoicesTextChange={setEditChoicesText}
              correctAnswer={editBack}
              onCorrectAnswerChange={setEditBack}
            />
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.images")}</label>
              <div className="flex flex-wrap gap-4">
                <CardImagePicker
                  file={editFrontImg === undefined ? null : editFrontImg}
                  onFile={setEditFrontImg}
                  label={t("cards.imageFront")}
                  saved={editSideImages.front}
                  onRemoveSaved={() => setEditFrontImg(null)}
                />
                <CardImagePicker
                  file={editBackImg === undefined ? null : editBackImg}
                  onFile={setEditBackImg}
                  label={t("cards.imageBack")}
                  saved={editSideImages.back}
                  onRemoveSaved={() => setEditBackImg(null)}
                />
              </div>
            </div>
            {/* Relationship model, made visible: topic/deck, history, exams. */}
            <CardTracePanel cardId={editCard.id} />
            {editError && <p className="text-[10px] font-bold uppercase tracking-widest text-danger">{editError}</p>}
            <div className="flex justify-end gap-4 pt-4">
              <Button variant="ghost" onClick={() => setEditCard(null)}>{t("common.cancel")}</Button>
              <Button
                onClick={handleEditSave}
                disabled={
                  saving ||
                  !editFront.trim() ||
                  (editKind === "basic" && !editBack.trim()) ||
                  (editKind === "cloze" && !isCloze(editFront)) ||
                  (editKind === "choice" && getChoiceOptions(editBack, editChoicesText.split("\n")).length < 2)
                }
              >
                {saving ? "Saving..." : t("ui.save")}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={t("modal.deleteCard")}
      >
        {deleteTarget && (
          <div className="space-y-6">
            <p className="text-sm text-muted-fg">
              Delete this card? This cannot be undone.
            </p>
            <div className="flex justify-end gap-4 pt-2">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>{t("common.cancel")}</Button>
              <Button variant="danger" onClick={handleDelete} disabled={deleting}>{t("common.delete")}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Merge Decks Modal */}
      <MergeDecksModal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        initialDeckId={bundleId}
        bundles={allBundles}
        onMerged={(result) => {
          if (result.deletedSourceBundles.includes(bundleId) || result.targetBundleId !== bundleId) {
            router.push(`/bundles/${result.targetBundleId}/cards`);
          } else {
            load();
          }
        }}
      />
    </div>
  );
}
// @ts-nocheck
