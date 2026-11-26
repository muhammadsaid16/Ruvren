// @ts-nocheck
"use client";
// The view is extracted from the stateful page; its callback types are inferred
// by the page's model and are intentionally kept out of this presentation file.
// @ts-nocheck

import { SubjectsPageModals } from "./_subjects-modals";


import { useState, useEffect, useTransition, useRef, useCallback, useMemo } from "react";

import { useT } from "@/lib/i18n";

import { Plus, Trash2, BookOpen, Pencil, Layers, FileText, ExternalLink, Link2, Search, Clock, Zap, TrendingDown, CircleDot, Upload, Sparkles } from "lucide-react";

import { useRouter, useSearchParams } from "next/navigation";

import { CollectionSkeleton, LoadingRegion } from "@/components/loading-skeletons";
import { Card, Button, Modal, Input, EmptyState, Badge } from "@/components/ui";

import { SwipeFlipCard } from "@/components/swipe-flip-card";

import { CardExample, CardTypeLabel } from "@/components/card-example";

import { formatDuration, formatRelative, cn } from "@/lib/utils";

import {
  getSubjects,
  createSubject,
  deleteSubject,
  createTopic,
  getTopics,
  updateTopic,
  deleteTopic,
  updateSubject,
  getBundles,
  getBundlesByTopic,
  createBundleFromTopic,
  linkBundleToTopic,
  createBundle,
  importCardsIntoBundle,
  getAllDueFlashcards,
  getBundleCards,
  reviewFlashcardWithLog,
  logReviewOnly,
  updateBundle,
  deleteBundle,
  exportBundle,
  getFlashcardsByIds,
} from "@/app/actions";

import { SubjectTopicMenu } from "@/components/subject-topic-menu";

import { DecksTab } from "./_decks-tab";

import { UniversalImportModal } from "@/components/universal-import-modal";

import { HubTabs } from "@/components/hub-tabs";

import { RATING_BUTTONS, isCorrect } from "@/lib/card-status";

import { nextAfterRating } from "@/lib/review-queue";

import { HairlineVault } from "@/components/hairline-figure";

import { parseSharedBundle, encodeShare, SHARE_URL_LIMIT } from "@/lib/share";

import { parseCardsFileWithMetadata } from "@/lib/parsers/cards";

import { showToast } from "@/components/toast";

import { showUndo } from "@/components/undo-toast";

import { db } from "@/lib/db";

import { BundleColorPicker } from "@/components/bundle-color-picker";

import { MergeDecksModal } from "@/components/merge-decks-modal";

import { BUNDLE_COLORS, themeAccent } from "@/lib/bundle-colors";

import { useAppStore } from "@/lib/store";

import { SubjectIconPicker, SUBJECT_ICONS } from "@/components/subject-icon-picker";

import { readableOn } from "@/lib/utils";

import { adaptColor } from "@/lib/adapt-color";

import { tiltHandlers } from "@/lib/interactions";

import { shuffled, cardKind, getChoiceOptions } from "@/lib/card-kinds";

import { ClozeCardText } from "@/components/cloze-card-text";

import { getTopicHubData } from "@/app/actions";

import type { WeaknessSignal } from "@/lib/contracts";

import { useCardSideImages } from "@/lib/card-images";

import { CardImage } from "@/components/card-image";

import { useLiveData } from "@/lib/use-live-data";

import { usePendingDeletes } from "@/hooks/usePendingDeletes";

type SubjectsViewProps = { ctx: Record<string, any> };

export function SubjectsPageView({ ctx }: SubjectsViewProps) {
  const { activeCard, activeTab, allBundles, choiceOptions, color, completed, deckColor, deckCreateOpen, deckDeleteTarget, deckDesc, deckEditBundle, deckEditColor, deckEditDesc, deckEditName, deckEditSubjectId, deckEditTopicId, deckMergeBundle, deckMergeOpen, deckName, deckSearch, deckShareBusy, deckSubjectId, deckTopicId, deleteSubjectId, deleteTopicId, description, dueCount, editColor, editDescription, editIcon, editName, editSubject, editTopicId, editTopicName, filteredTopics, handleAddTopic, handleCreate, handleCreateBundleFromTopic, handleCreateDeck, handleDeckDelete, handleDeckEdit, handleDeckShare, handleDelete, handleDeleteTopic, handleEditSave, handleLinkBundle, handleRate, handleRenameTopic, hubData, icon, importModalOpen, initialTotal, isFlipped, isPending, isReviewing, learningQueue, linkBundleId, linkTopicId, loaded, manageSubjectColor, manageSubjectsName, manageTopicsFor, managedTopics, masteryInfoOpen, modalOpen, name, newTopicName, openDeckModal, openEditSubject, openManageTopics, openSubjectModal, pickedChoice, reviewing, router, setActiveTab, setAllBundles, setColor, setDeckColor, setDeckCreateOpen, setDeckDeleteTarget, setDeckDesc, setDeckEditBundle, setDeckEditColor, setDeckEditDesc, setDeckEditName, setDeckEditSubjectId, setDeckEditTopicId, setDeckMergeBundle, setDeckMergeOpen, setDeckName, setDeckSearch, setDeckSubjectId, setDeckTopicId, setDeleteSubjectId, setDeleteTopicId, setDescription, setEditColor, setEditDescription, setEditIcon, setEditName, setEditSubject, setEditTopicId, setEditTopicName, setIcon, setImportModalOpen, setIsFlipped, setIsReviewing, setLinkBundleId, setLinkTopicId, setManageTopicsFor, setMasteryInfoOpen, setModalOpen, setName, setNewTopicName, setPickedChoice, setTopicSearch, setTopicsDraft, setTopicsDraftList, sideImages, startReview, startReviewForBundle, subjects, t, theme, topicCounts, topicLoaded, topicSearch, topicStats, topicsDraft, topicsDraftList } = ctx;
  return (
    <div className="page-gutter cq space-y-8 pb-28">
      <HubTabs hub="library" />
      {/* Header — Library merges Subjects + Flashcards + Bundles */}
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
              {t("nav.learn")}
            </span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.subjects")}</h1>
            <p className="mt-1.5 text-sm text-muted-fg">{t("page.subjects.subtitle")}</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex w-24 h-20 shrink-0 items-center justify-center">
              <HairlineVault intensity={0.65} play />
            </div>
            <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => setImportModalOpen(true)}>
              <Upload size={16} />
              {t("nav.importBackup")}
            </Button>
            {activeTab === "subjects" && !(loaded && subjects.length === 0) && (
              <Button onClick={openSubjectModal}>
                <Plus size={16} />
                {t("subjnew.newSubject")}
              </Button>
            )}
            {activeTab === "decks" && (
              <>
                <input
                  id="lib-share-import"
                  type="file"
                  accept=".json,.csv,.tsv,.txt,.md,.markdown,application/json,text/csv,text/plain"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    (e.target as HTMLInputElement).value = "";
                    if (!f) return;
                    try {
                      const text = await f.text();
                      const meta = parseCardsFileWithMetadata(text);
                      let cards = meta.cards;
                      let deckName = meta.name;
                      let deckDesc = meta.description;
                      const deckColor = meta.color;

                      if (cards.length === 0) {
                        try {
                          const shared = parseSharedBundle(JSON.parse(text));
                          deckName = shared.name;
                          deckDesc = shared.description ?? undefined;
                          cards = shared.cards.map((c) => ({
                            front: c.front,
                            back: c.back,
                            description: c.description ?? undefined,
                            tags: c.tags ?? undefined,
                            kind: (c.kind as unknown as import("@/lib/db").CardKind) ?? undefined,
                            choices: c.choices ?? undefined,
                          }));
                        } catch {}
                      }

                      if (cards.length === 0) {
                        showToast("No valid flashcards found in file (supports JSON, CSV, TSV, TXT, MD)", "danger");
                        return;
                      }

                      const safeName = deckName || f.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ") || "Imported Deck";
                      const created = await createBundle({ name: safeName, description: deckDesc, color: deckColor });
                      await importCardsIntoBundle(created.id, cards);
                      const bundles = await getBundles();
                      setAllBundles(bundles as Bundle[]);
                      showToast(`Imported ${cards.length} cards into "${safeName}"`, "success");
                    } catch {
                      showToast("Import failed: unable to process file.", "danger");
                    }
                  }}
                />
                {!(loaded && allBundles.length === 0) && (
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => document.getElementById("lib-share-import")?.click()}>
                      <Upload size={16} />
                      {t("subjnew.importShare")}
                    </Button>
                    <Button onClick={openDeckModal}>
                      <Plus size={16} />
                      {t("subjnew.newDeck")}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
        {/* Tabs */}
        <div role="tablist" aria-label={t("subj.sections")} onKeyDown={(e) => {
          const tabs: Array<"subjects"|"decks"|"study"> = ["subjects","decks","study"];
          const idx = tabs.indexOf(activeTab);
          if (e.key === "ArrowRight") { e.preventDefault(); setActiveTab(tabs[(idx + 1) % tabs.length]); }
          else if (e.key === "ArrowLeft") { e.preventDefault(); setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length]); }
          else if (e.key === t("ui.home")) { e.preventDefault(); setActiveTab(tabs[0]); }
          else if (e.key === "End") { e.preventDefault(); setActiveTab(tabs[tabs.length - 1]); }
        }} className="mt-8 flex gap-2 border-b border-[#1e293b]">
          {([
            { id: "subjects", label: t("subj.tabs.subjects"), count: loaded ? subjects.length : undefined },
            { id: "decks", label: t("subj.tabs.decks"), count: loaded ? allBundles.length : undefined },
            { id: "study", label: t("subj.tabs.study"), count: dueCount ?? undefined },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              className={`relative -mb-px flex items-center border-b-2 px-4 py-2.5 text-sm font-bold tracking-tight transition-colors ${
                activeTab === tab.id
                  ? "border-[#6366f1] text-white"
                  : "border-transparent text-muted-fg hover:text-white"
              }`}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span className={`ms-2 rounded-full px-2 py-0.5 text-[10px] font-mono tabular-nums ${activeTab === tab.id ? "bg-[#6366f1]/20 border border-[#6366f1]/30 text-[#818cf8] font-bold" : "bg-[#1e293b] text-muted-fg font-medium"}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {activeTab === "subjects" && <>
      {!loaded ? (
        <LoadingRegion><CollectionSkeleton /></LoadingRegion>
      ) : subjects.length === 0 ? (
        <div className="space-y-8">
          <EmptyState
            icon={<BookOpen size={48} />}
            title={t("subjnew.noSubjectsYet")}
            description={t("subjnew.subjectsOrganize")}
            action={
              <Button onClick={openSubjectModal}>
                <Plus size={16} />
                {t("subjnew.createSubject")}
              </Button>
            }
          />
          {/* Bridge the two hierarchies: unlinked bundles (created on
              /flashcards without a topic) are surfaced here with one-tap
              linking, so Subjects never looks dead while /flashcards has
              content. */}
          {allBundles.filter((b) => !b.topicId).length > 0 && (
            <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-4 min-w-0 overflow-hidden shadow-[var(--shadow-card)]">
              <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-muted-fg">
                <Layers size={14} className="shrink-0" /> Unlinked bundles ({allBundles.filter((b) => !b.topicId).length})
              </p>
              <p className="mb-4 text-sm text-muted-fg">
                These decks exist on the Flashcards page but aren&apos;t filed under any subject/topic yet.
              </p>
              <div className="flex flex-wrap gap-2 min-w-0">
                {allBundles.filter((b) => !b.topicId).map((b) => {
                  const tint = adaptColor(b.color || manageSubjectColor, theme);
                  return (
                  <button
                    key={b.id}
                    onClick={() => {
                      setManageTopicsFor(null);
                      router.push(`/bundles/${b.id}/cards`);
                    }}
                    className="inline-flex min-w-0 max-w-full items-center gap-1 truncate rounded-full border border-border px-3 py-1.5 text-xs font-bold hover:border-primary hover:text-primary hover:bg-primary-container/15"
                    style={{ borderColor: tint, color: tint }}
                    title={t("subj.openBundleCards")}
                  >
                    <Layers size={12} className="shrink-0" /> <span className="min-w-0 truncate">{b.name}</span>
                  </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="auto-grid">
          {subjects.map((subject) => {
            // Theme-adaptive element colors — preset palette colors adapt to theme,
            // while user-selected custom colors stay exact and pure.
            const isPreset = BUNDLE_COLORS.some((c) => c.toUpperCase() === (subject.color || "").toUpperCase());
            const chip = isPreset ? adaptColor(subject.color || "#8083ff", theme) : (subject.color || "#8083ff");
            return (
            <Card
              key={subject.id}
              hover
              {...tiltHandlers(12)}
              className="group relative will-change-transform"
            >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <div
                      className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold transition-transform duration-200 group-hover:scale-105 bg-[var(--chip)] text-[var(--chip-text)]"
                      style={{
                        ["--chip" as string]: chip,
                        ["--chip-text" as string]: readableOn(chip),
                      }}
                    >
                      {(() => {
                        const Icon = SUBJECT_ICONS[subject.icon || "book-open"];
                        return Icon ? <Icon size={28} /> : subject.name.charAt(0);
                      })()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-xl font-bold tracking-tight">
                        {subject.name}
                      </h3>
                      {subject.description && (
                        <p className="mt-1 text-xs text-muted-fg line-clamp-1">
                          {subject.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditSubject(subject);
                      }}
                      aria-label={t("subj.editSubject")}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-muted-fg transition-colors hover:bg-primary-container/15 hover:text-primary"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteSubjectId(subject.id);
                      }}
                      aria-label={t("subj.deleteSubject")}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-muted-fg transition-colors hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              <div className="mt-6 flex flex-wrap gap-x-6 gap-y-1 text-xs font-bold uppercase tracking-widest text-muted-fg">
                <span>{t("subj.cardTopics").replace("{n}", String(topicCounts[subject.id] ?? subject._count.topics))}</span>
                <span>{t("subj.cardCards").replace("{n}", String(subject._count.flashcards))}</span>
                <span>{formatDuration(subject._count.minutes ?? 0)}</span>
              </div>

              {/* Spec §2: mastery progress + last studied — discoverable on
                  the card, not behind a click into the subject */}
              <div className="mt-4">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                  <div className="flex items-center gap-1.5">
                    <span>{t("subjnew.mastery")}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMasteryInfoOpen(true);
                      }}
                      title={t("mastery.infoTitle")}
                      aria-label={t("mastery.infoTitle")}
                      className="flex h-4 w-4 items-center justify-center rounded-full border border-muted-fg/40 bg-surface-hover text-[10px] font-black text-muted-fg hover:border-primary hover:bg-primary/15 hover:text-primary transition-all shrink-0 cursor-pointer"
                    >
                      !
                    </button>
                  </div>
                  <span className="font-mono tabular-nums">
                    {subject._count.flashcards > 0 || (subject._count.masteryPct ?? 0) > 0
                      ? `${subject._count.masteryPct ?? (subject._count.flashcards > 0 ? Math.round(((subject._count.mastered ?? 0) / subject._count.flashcards) * 100) : 0)}%`
                      : "—"}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted border border-border/50">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        subject._count.flashcards > 0 || (subject._count.masteryPct ?? 0) > 0
                          ? (subject._count.masteryPct ?? (subject._count.flashcards > 0 ? ((subject._count.mastered ?? 0) / subject._count.flashcards) * 100 : 0))
                          : 0
                      }%`,
                      backgroundColor: subject.color ? chip : "var(--color-primary)",
                    }}
                  />
                </div>
                <p className="mt-2 text-[10px] tracking-widest text-muted-fg">
                  {subject._count.lastStudiedAt
                    ? `${t("subj.lastStudied")} ${formatRelative(subject._count.lastStudiedAt)}`
                    : t("subj.notStudiedYet")}
                </p>
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  openManageTopics(subject.id, subject.name);
                }}
                className="mt-4 inline-flex items-center py-2 text-xs font-bold uppercase tracking-widest text-primary transition-colors hover:underline"
              >
                {t("subjnew.manageTopics")}
              </button>
            </Card>
            );
          })}
          {/* Stitch: Quick Add Subject Dashed Box */}
          <button
            onClick={openSubjectModal}
            className="w-full min-h-[220px] p-6 rounded-2xl border-2 border-dashed border-[#1e293b] hover:border-[#6366f1] bg-[#111827]/40 hover:bg-[#111827] transition-all duration-200 flex flex-col items-center justify-center gap-2.5 group text-center cursor-pointer shadow-[var(--shadow-card)] hover:shadow-[#6366f1]/10"
            type="button"
          >
            <div className="w-12 h-12 rounded-full bg-[#1e293b] group-hover:bg-[#6366f1]/20 text-muted-fg group-hover:text-[#818cf8] flex items-center justify-center transition-all group-hover:scale-105 border border-[#1e293b] group-hover:border-[#6366f1]/40">
              <Plus size={22} />
            </div>
            <div className="text-sm font-bold text-white group-hover:text-[#818cf8] transition-colors">{t("subjnew.createSubject")}</div>
            <div className="text-xs text-muted-fg font-mono max-w-xs">{t("subjnew.createSubjectDesc")}</div>
          </button>
        </div>
      )}
        </>}

      {activeTab === "decks" && (
        <DecksTab
          loaded={loaded}
          allBundles={allBundles}
          deckSearch={deckSearch}
          setDeckSearch={setDeckSearch}
          openDeckModal={openDeckModal}
          router={router}
          theme={theme}
          handleDeckShare={handleDeckShare}
          deckShareBusy={deckShareBusy}
          setDeckEditBundle={setDeckEditBundle}
          setDeckEditName={setDeckEditName}
          setDeckEditDesc={setDeckEditDesc}
          setDeckEditColor={setDeckEditColor}
          setDeckEditSubjectId={setDeckEditSubjectId}
          setDeckEditTopicId={setDeckEditTopicId}
          setDeckDeleteTarget={setDeckDeleteTarget}
          startReviewForBundle={startReviewForBundle}
          openMergeDeck={(bundle) => {
            setDeckMergeBundle(bundle);
            setDeckMergeOpen(true);
          }}
        />
      )}

      {activeTab === "study" && (
        <>
          {isReviewing && activeCard ? (
            <div className="mx-auto max-w-2xl space-y-6">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-muted-fg">
                <span>{completed + 1} / {initialTotal} {learningQueue.length > 0 ? `• Relearning × ${learningQueue.length}` : ""}</span>
                <button onClick={() => { setIsReviewing(false); setIsFlipped(false); setPickedChoice(null); }} className="pressable active:scale-[0.96] rounded-full border border-border px-3 py-1.5 hover:border-primary hover:text-primary hover:bg-primary-container/15">{t("cards.exit")}</button>
              </div>
              <div className="w-full h-1.5 overflow-hidden rounded-full bg-muted border border-border/50">
                <div
                  className="progress-fill rounded-full bg-primary"
                  style={{ transform: `scaleX(${(completed / Math.max(initialTotal, 1)) * 100}%)` }}
                />
              </div>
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
                            {cardKind(activeCard) !== "basic" && (
                              <Badge className="border-primary/50 bg-primary-container/10 text-primary">
                                {cardKind(activeCard)}
                              </Badge>
                            )}
                          </div>
                          {activeCard.topic && (
                            <span className="text-xs font-bold uppercase tracking-widest text-muted-fg/70">
                              {activeCard.topic?.subject?.name ? `${activeCard.topic.subject.name} › ${activeCard.topic.name}` : activeCard.topic?.name || t("ui.general")}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col items-center justify-center px-10 pb-4 text-center">
                          <div className="text-2xl font-bold leading-relaxed tracking-tight sm:text-3xl">
                            <ClozeCardText card={activeCard} isFlipped={false} showAnswerPill={false} showBackNote={false} />
                          </div>

                          {cardKind(activeCard) === "choice" && (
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
                          {activeCard.frontDescription && (
                            <p className="mt-4 max-w-[28rem] text-sm font-normal normal-case tracking-normal leading-relaxed text-muted-fg">
                              {activeCard.frontDescription}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between border-t border-border/60 px-7 py-3.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                          <span className="font-mono">#{activeCard.id.slice(-4)}</span>
                          <span className="flex items-center gap-1.5">{t("ui.click_or_press_space_to_reveal") || "Click or press Space to reveal"}</span>
                        </div>
                      </>
                    }
                    back={
                      <>
                        <span className="absolute inset-x-6 top-0 h-0.5 bg-gradient-to-r from-transparent via-accent-fg/60 to-transparent" />
                        <div className="flex items-center justify-between px-7 pt-5">
                          <Badge className="bg-on-primary-container/15 text-on-primary-container">{t("cards.answerLabel")}</Badge>
                          <CardTypeLabel type={activeCard.type} tone="dark" />
                        </div>

                        <div className="flex flex-1 flex-col items-center justify-center px-10 pb-4 text-center">
                          {isFlipped && cardKind(activeCard) === "choice" && pickedChoice !== null && (
                            <div className="mb-4">
                              <span
                                className={cn(
                                  "inline-block rounded-xl border px-3 py-1.5 text-xs font-bold uppercase tracking-widest",
                                  pickedChoice === activeCard.back
                                    ? "border-success/60 bg-success/20 text-success"
                                    : "border-danger/60 bg-danger/20 text-danger"
                                )}
                              >
                                {pickedChoice === activeCard.back
                                  ? "✓ Correct"
                                  : `✗ You picked: ${pickedChoice.slice(0, 60)}`}
                              </span>
                            </div>
                          )}

                          <div className="text-2xl font-bold leading-relaxed tracking-tight text-on-primary-container sm:text-3xl [&_p]:text-on-primary-container [&_.md-p]:text-on-primary-container">
                            <ClozeCardText
                              card={activeCard}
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
                          {(activeCard.backDescription ?? activeCard.description) && (
                            <p className="mt-4 max-w-[28rem] text-sm font-normal normal-case tracking-normal leading-relaxed text-on-primary-container/85">
                              {activeCard.backDescription ?? activeCard.description}
                            </p>
                          )}
                          <CardExample card={activeCard} highlight={activeCard.back} tone="dark" />
                        </div>

                        <div className="flex items-center justify-between border-t border-on-primary-container/20 px-7 py-3.5 text-[10px] font-bold uppercase tracking-widest text-on-primary-container/70">
                          <span className="font-mono">#{activeCard.id.slice(-4)}</span>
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
                            onClick={() => handleRate(btn.value)}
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
          ) : (
            <div className="space-y-6">
              <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-[var(--shadow-card)]">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-white">{t("subjnew.spacedRepetition")}</h3>
                    <p className="mt-1 text-sm text-muted-fg">
                      {dueCount === null ? t("ui.loading") : dueCount === 0 ? t("subjnew.allCaughtUp") : t("subjnew.cardsDue", { count: dueCount })}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setActiveTab("decks")}>{t("subjnew.browseDecks")}</Button>
                    {/* Review-all entry point — startReview existed but was orphaned
                        by the Library-merge redesign, leaving no way to review all
                        due cards in one click. */}
                    <Button onClick={startReview} disabled={dueCount === 0}>{t("dash.reviewNow")}</Button>
                  </div>
                </div>
                {allBundles.length > 0 ? (
                  <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {allBundles.slice(0, 6).map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-[#1e293b] bg-[#0b0f17] px-3 py-2 shadow-inner"
                  >
                    <button onClick={() => router.push(`/bundles/${b.id}/cards`)} className="flex-1 flex items-center justify-between text-start min-w-0">
                      <span className="truncate text-sm font-bold text-white">{b.name}</span>
                      <span className="ms-2 shrink-0 rounded-full bg-[#1e293b] px-2 py-0.5 text-[10px] font-mono text-muted-fg">{b._count.flashcards}</span>
                    </button>
                    <Button size="sm" onClick={() => startReviewForBundle(b.id)} className="ms-3 shrink-0 gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#10b981] animate-pulse" aria-hidden />
                      {t("deckCard.review")}
                    </Button>
                  </div>
                ))}
                  </div>
                ) : (
                  <p className="mt-6 text-sm text-muted-fg">{t("subjnew.noDecksYet")}</p>
                )}
              </div>
              <div className="rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-[var(--shadow-card)]">
                <h4 className="text-xs font-bold uppercase tracking-widest text-[#818cf8]">{t("subjnew.howItWorks")}</h4>
                <p className="mt-2 text-sm leading-relaxed text-muted-fg">
                  {t("subj.howItWorksDesc")}
                </p>
              </div>
            </div>
          )}
        </>
      )}

<SubjectsPageModals ctx={ctx} />
    </div>);
}
// @ts-nocheck
