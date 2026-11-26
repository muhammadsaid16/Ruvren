// @ts-nocheck
"use client";
import { useState, useEffect, useCallback, useRef, useMemo, Suspense, startTransition } from "react";

import { useT } from "@/lib/i18n";

import { useNowMs } from "@/lib/clock";

import { Brain, Plus, Pencil, Layers, BarChart3, AlertTriangle, Download, Upload, Wifi, WifiOff, Search, X } from "lucide-react";

import { useSearchParams, useRouter } from "next/navigation";

import type { CardImageRec } from "@/lib/db";

import { Button, Modal, Input, Skeleton } from "@/components/ui";

import { showUndo } from "@/components/undo-toast";

import { showToast } from "@/components/toast";

import { sanitizeFilename } from "@/lib/utils";

import { HairlineRiffle } from "@/components/hairline-figure";

import {
  getDueFlashcards,
  getSubjects,
  getFlashcards,
  getAllFlashcards,
  getAllDueFlashcards,
  createFlashcard,
  updateFlashcard,
  deleteFlashcard,
  getBundles,
  getBundleCards,
  getLeechCards,
  unLeechCard,
  getHeatmapData,
  getStreak,
  logReviewOnly,
  getAllReviewLogs,
  createBundleFlashcard,
  createBundle,
  exportBundle,
  importBundleCards,
  editBundleFromFlashcards,
  createStudySession,
  batchDeleteCards,
  batchTagCards,
  batchMoveCards,
  restoreFlashcard,
  getFlashcardSnapshot, getCardTagLinks,
} from "@/app/actions";

import { ReviewMode } from "./_review-mode";

import { BrowseMode, LeechesMode, StatsMode } from "./_browse-leech-stats";

import { SubjectTopicSelect } from "@/components/subject-topic-select";

import { SubjectTopicMenu } from "@/components/subject-topic-menu";

import { cn } from "@/lib/utils";

import { filterDueCards } from "@/lib/review-queue";

import {
  cardKind,
  ensureChoiceAnswer,
  extractClozeAnswers,
  getChoiceOptions,
  isCloze,
  maskCloze,
  shuffled,
  unmaskCloze,
  type CardKind,
} from "@/lib/card-kinds";

import { parseCardsFile } from "@/lib/parsers/cards";

import { cacheBundles, cacheFlashcards, getCachedBundleCards } from "@/lib/db";

import { useOfflineSync } from "@/hooks/useOfflineSync";

import { useReadAloud } from "@/hooks/use-read-aloud";

import { BundleColorPicker } from "@/components/bundle-color-picker";

import { themeAccent } from "@/lib/bundle-colors";

import { useAppStore } from "@/lib/store";

import { TagInput } from "@/components/tag-input";

import { AiImportButton } from "@/components/ai-import-button";

import { AiGenerateButton } from "@/components/ai-generate-button";

import { CardKindFields } from "@/components/card-kind-fields";

import { RATING_BUTTONS, isCorrect } from "@/lib/card-status";

import {
  getCardImage,
  setCardImage,
  removeCardImage,
  deleteCardImages,
  snapshotCardImages,
  restoreCardImages,
  useCardImageUrl,
} from "@/lib/card-images";

import { CardImagePicker } from "@/components/card-image";

import { useLiveData } from "@/lib/use-live-data";

function EditImageStrip({ rec, onRemove }: { rec: CardImageRec; onRemove: () => void }) {
  const url = useCardImageUrl(rec);
  if (!url) return null;
  return (
    <span className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" className="h-8 w-8 rounded object-cover" />
      <span className="max-w-[10rem] truncate normal-case">{rec.name}</span>
      <button type="button" aria-label="Remove saved image" onClick={onRemove} className="text-muted-fg hover:text-danger">
        <X size={12} />
      </button>
    </span>
  );
}

type FlashcardsViewProps = { ctx: Record<string, any> };

export function FlashcardsView({ ctx }: FlashcardsViewProps) {
  const { activeCard, allBrowseSelected, allDueParam, back, backDesc, batchMoveModalOpen, batchMoveTarget, batchTagInput, batchTagModalOpen, browseFilteredCards, browseFlipped, browseLoaded, browseQuery, browseScope, browseSelected, bundleCreateOpen, bundles, choiceOptions, choicesText, completedCount, createBackImg, createError, createFrontImg, creating, creatingBundle, deleteTarget, deleting, editBack, editBackDesc, editBackImg, editBackImgState, editBundleColor, editBundleDesc, editBundleName, editBundleOpen, editCard, editChoicesText, editError, editFront, editFrontDesc, editFrontImg, editFrontImgState, editKind, editTags, front, frontDesc, handleBatchDelete, handleBatchMove, handleBatchTag, handleCreate, handleCreateBundle, handleDelete, handleEditSave, handleOpenBundleCreate, handleReview, heatmap, isFlipped, kind, lang, learningQueue, leechCards, leechLoaded, loadDueCards, loaded, modalOpen, mode, newBundleColor, newBundleDesc, newBundleName, newBundleSubjectId, newBundleTopicId, nowMs, online, pending, pickedChoice, reloadCards, reviewImgs, reviewing, reviewsToday, router, saving, savingBundle, selectedBundle, selectedTopicId, sessionLoggedRef, sessionRef, setBack, setBackDesc, setBatchMoveModalOpen, setBatchMoveTarget, setBatchTagInput, setBatchTagModalOpen, setBrowseFlipped, setBrowseQuery, setBrowseScope, setBundleCreateOpen, setBundles, setChoicesText, setCompletedCount, setCreateBackImg, setCreateFrontImg, setDeleteTarget, setEditBack, setEditBackDesc, setEditBackImg, setEditBackImgState, setEditBundleColor, setEditBundleDesc, setEditBundleName, setEditBundleOpen, setEditCard, setEditChoicesText, setEditError, setEditFront, setEditFrontDesc, setEditFrontImg, setEditFrontImgState, setEditKind, setEditTags, setFront, setFrontDesc, setIsFlipped, setKind, setLeechCards, setLeechLoaded, setModalOpen, setMode, setNewBundleColor, setNewBundleDesc, setNewBundleName, setNewBundleSubjectId, setNewBundleTopicId, setPickedChoice, setSavingBundle, setSelectedBundle, setSelectedTopicId, setSprintMode, setStatsLoaded, setSubjects, setTotalReviewed, speak, speaking, sprintMode, sprintTimer, statsLeechCount, stopTts, streak, subjects, t, toggleBrowseSelect, toggleBrowseSelectAll, topicParam, totalDue, totalReviewed, totalReviewedRef, ttsSupported } = ctx;
  return  (
    <div className="page-gutter cq">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#1e293b] bg-[#111827] p-5 md:p-6 shadow-lg">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6366f1]/30 bg-[#6366f1]/10 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#818cf8]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#6366f1]" />
            {t("nav.learn")} {"//"} FLASHCARDS
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white md:text-3xl lg:text-[34px] lg:leading-tight">{t("page.flashcards")}</h1>
          <p className="mt-1.5 text-sm text-muted-fg">{t("page.flashcards.subtitle")}</p>
        </div>
        <div className="w-32 sm:w-44 h-20 sm:h-24 shrink-0 flex items-center justify-center">
          <HairlineRiffle intensity={0.65} play />
        </div>
      </div>

      {/* Toolbar */}
      <div className="mb-8 space-y-4 border-b border-[#1e293b] pb-4">
        {/* Row 1 — Primary: bundle context + main action */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedBundle}
            onChange={(e) => {
              setSelectedBundle(e.target.value);
              setLeechLoaded(false);
              setStatsLoaded(false);
            }}
            aria-label={t("fc.selectBundleToStudy")}
            className="flex h-10 items-center gap-2 rounded-xl border border-[#1e293b] bg-[#111827] px-3 text-xs font-bold uppercase tracking-tight text-white focus:outline-none focus:border-[#6366f1]"
          >
            <option value="" className="bg-bg text-fg">{t("fc.allBundles")}</option>
            {bundles.map((b) => (
              <option key={b.id} value={b.id} className="bg-bg text-fg">{b.name} ({b._count.flashcards})</option>
            ))}
          </select>
          {selectedBundle && (
            <Button onClick={() => setModalOpen(true)}>
              <Plus size={16} />
              {t("fc.addCard")}
            </Button>
          )}
          {selectedBundle && (() => {
            const b = bundles.find((x) => x.id === selectedBundle);
            return b ? (
              <AiImportButton
                bundleId={b.id}
                bundleName={b.name}
                onImported={reloadCards}
              />
            ) : null;
          })()}
          <AiGenerateButton
            bundles={bundles}
            defaultBundleId={selectedBundle || undefined}
            onCreated={reloadCards}
          />
          <button
            onClick={() => router.push("/subjects")}
            className="ms-auto py-2 text-xs font-bold uppercase tracking-widest text-muted-fg hover:text-primary"
          >
            {t("fc.manageBundles")}
          </button>
        </div>

        {/* Row 2 — Secondary: edit/import/export + mode tabs + status */}
        <div className="flex flex-wrap items-center gap-4">
          {selectedBundle && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => {
                  const b = bundles.find((x) => x.id === selectedBundle);
                  if (!b) return;
                  setEditBundleName(b.name);
                  setEditBundleDesc(b.description ?? "");
                  setEditBundleColor(b.color || "#8083ff");
                  setEditBundleOpen(true);
                }}
                className="text-xs font-bold uppercase tracking-widest text-muted-fg hover:text-primary"
                title={t("fc.editBundle")}
              >
                <Pencil size={14} className="inline" /> {t("common.edit")}
              </button>
              <button
                onClick={async () => {
                  try {
                    const json = await exportBundle(selectedBundle);
                    const blob = new Blob([json], { type: "application/json" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    const rawName = bundles.find((x) => x.id === selectedBundle)?.name ?? "bundle";
                    const safeName = sanitizeFilename(rawName, "bundle");
                    a.href = url;
                    a.download = `${safeName}.json`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  } catch (e) {
                    console.error("Export failed", e);
                    showToast(t("fc.exportFailed"), "danger");
                  }
                }}
                className="text-xs font-bold uppercase tracking-widest text-muted-fg hover:text-primary"
                title={t("fc.exportBundleJson")}
              >
                <Download size={14} className="inline" /> {t("notes.export")}
              </button>
              <button
                onClick={() => document.getElementById("import-file")?.click()}
                className="text-xs font-bold uppercase tracking-widest text-muted-fg hover:text-primary"
                title={t("fc.importCardsFile")}
              >
                <Upload size={14} className="inline" /> {t("fc.import")}
              </button>
              <input
                id="import-file"
                type="file"
                accept=".json,.csv,.tsv,.txt,.md,.markdown,application/json,text/csv,text/plain"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const cards = parseCardsFile(text);
                    if (!cards.length) {
                      showToast(
                        lang === "ar"
                          ? "لم يتم العثور على بطاقات صالحة في الملف (يدعم JSON و CSV و TSV و TXT و Markdown)"
                          : "No valid flashcards found in file (supports JSON, CSV, TSV, TXT, and Markdown)",
                        "warning"
                      );
                      return;
                    }
                    const res = await importBundleCards(selectedBundle, cards);
                    if (res.count === 0) {
                      showToast(
                        lang === "ar" ? "لم يتم استيراد أي بطاقات جديدة" : "No cards were imported",
                        "warning"
                      );
                      return;
                    }
                    showToast(t("fc.importedNCards").replace("{n}", String(res.count)), "success");
                    await reloadCards();
                  } catch (err) {
                    console.error("Import failed", err);
                    showToast(t("fc.importFailed"), "danger");
                  }
                  e.target.value = "";
                }}
              />
            </div>
          )}

          <div
            className={cn(
              "ms-auto flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-widest",
              online ? "border-success/30 bg-success/10 text-success" : "border-danger/30 bg-danger/10 text-danger"
            )}
          >
            {online ? <Wifi size={11} className={pending > 0 ? "animate-pulse" : ""} /> : <WifiOff size={11} />}
            {online ? (pending > 0 ? t("fc.syncing").replace("{n}", String(pending)) : t("fc.online")) : t("fc.offlineQueued").replace("{n}", String(pending))}
          </div>

          {/* Mode tabs — sliding accent underline */}
          <div className="flex gap-1 overflow-x-auto rounded-xl border border-[#1e293b] bg-[#111827] p-1 shadow-lg">
            {(["review", "browse", "leeches", "stats"] as const).map((m) => (
              <button
                key={m}
                onClick={() => { setMode(m); setIsFlipped(false); }}
                className={cn(
                  "relative shrink-0 rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors",
                  mode === m ? "bg-[#6366f1] text-white shadow-md shadow-[#6366f1]/25" : "text-muted-fg hover:text-white"
                )}
              >
                <span className="relative z-10 flex items-center gap-1.5">
                  {m === "review" && <Brain size={14} className="inline" />}
                  {m === "browse" && <Search size={14} className="inline" />}
                  {m === "leeches" && <AlertTriangle size={14} className="inline" />}
                  {m === "stats" && <BarChart3 size={14} className="inline" />}
                  {t(`fc.tab.${m}`)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ═══════════════ REVIEW MODE ═══════════════ */}
      {/* ═══════════════ MODE ROUTER (spec §3 refactor) ═══════════════ */}
      {mode === "review" && (
        <ReviewMode
          selectedBundle={selectedBundle}
          allDue={allDueParam}
          topicParam={topicParam}
          bundles={bundles}
          loaded={loaded}
          totalDue={totalDue}
          completedCount={completedCount}
          totalReviewed={totalReviewed}
          learningQueueLength={learningQueue.length}
          activeCard={activeCard}
          isFlipped={isFlipped}
          pickedChoice={pickedChoice}
          sprintMode={sprintMode}
          sprintTimer={sprintTimer}
          reviewing={reviewing}
          nowMs={nowMs}
          ttsSupported={ttsSupported}
          speaking={speaking}
          cardKindOf={cardKind}
          maskCloze={maskCloze}
          choiceOptions={choiceOptions}
          cardImageFront={reviewImgs.id === activeCard?.id ? reviewImgs.front : null}
          cardImageBack={reviewImgs.id === activeCard?.id ? reviewImgs.back : null}
          onSelectBundle={(id) => setSelectedBundle(id)}
          onOpenCreate={() => setModalOpen(true)}
          onOpenBundleCreate={handleOpenBundleCreate}
          onFlip={() => setIsFlipped((f) => !f)}
          onFlipTo={(v) => setIsFlipped(v)}
          onPickChoice={(opt) => {
            setPickedChoice(opt);
            setIsFlipped(true);
          }}
          onRate={handleReview}
          onToggleSprint={() => setSprintMode((s) => !s)}
          onStudyAgain={() => {
            setCompletedCount(0);
            setTotalReviewed(0);
            totalReviewedRef.current = 0;
            // Allow the next run to auto-log its own study session —
            // this ref previously stayed true forever, so only the
            // first run per page load was ever logged.
            sessionLoggedRef.current = false;
            sessionRef.current = { reviewed: 0, correct: 0, startedAt: 0 };
            loadDueCards();
          }}
          onBackToBundles={() => setSelectedBundle("")}
          onSpeak={speak}
          onStopTts={stopTts}
        />
      )}

      {mode === "browse" && (
        <BrowseMode
          browseScope={browseScope}
          onScopeChange={setBrowseScope}
          browseQuery={browseQuery}
          onQueryChange={setBrowseQuery}
          browseLoaded={browseLoaded}
          browseFilteredCards={browseFilteredCards}
          bundles={bundles}
          browseSelected={browseSelected}
          browseFlipped={browseFlipped}
          allBrowseSelected={allBrowseSelected}
          nowMs={nowMs}
          onSelectToggle={toggleBrowseSelect}
          onSelectAllToggle={toggleBrowseSelectAll}
          onFlipToggle={(id) =>
            setBrowseFlipped((prev) => {
              const n = new Set(prev);
              if (n.has(id)) n.delete(id);
              else n.add(id);
              return n;
            })
          }
          onOpenBundle={(id) => router.push(`/bundles/${id}/cards`)}
          onEditCard={(card) => {
            setEditCard(card);
            setEditFront(card.front);
            setEditBack(card.back);
            setEditFrontDesc(card.frontDescription ?? "");
            setEditBackDesc(card.backDescription ?? card.description ?? "");
            setEditTags(card.tags?.map((t) => t.tag.name) ?? []);
            setEditKind(cardKind(card));
            setEditChoicesText((card.choices ?? []).join("\n"));
            setEditError("");
            // Image drafts: undefined = untouched until the user acts.
            setEditFrontImg(undefined);
            setEditBackImg(undefined);
            (async () => {
              const [f, b] = await Promise.all([getCardImage(card.id, "front"), getCardImage(card.id, "back")]);
              setEditFrontImgState(f);
              setEditBackImgState(b);
            })();
          }}
          onDeleteCard={(card) => setDeleteTarget(card)}
          onBatchDelete={handleBatchDelete}
          onBatchTag={() => setBatchTagModalOpen(true)}
          onBatchMove={() => setBatchMoveModalOpen(true)}
          cardKindOf={cardKind}
        />
      )}

      {mode === "leeches" && (
        <LeechesMode
          leechLoaded={leechLoaded}
          leechCards={leechCards}
          onUnleech={async (id) => {
            await unLeechCard(id);
            setLeechCards((prev) => prev.filter((c) => c.id !== id));
          }}
        />
      )}

      {mode === "stats" && (
        <StatsMode
          streak={streak}
          reviewsToday={reviewsToday}
          leechCount={statsLeechCount}
          heatmap={heatmap}
        />
      )}

      {/* ═══════════════ CREATE MODAL ═══════════════ */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t("fc.newFlashcard")}>
        <div className="space-y-6">
          {!selectedBundle && (
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("notes.topic")}</label>
              <SubjectTopicSelect subjects={subjects} value={selectedTopicId} onChange={setSelectedTopicId} onSubjectsChange={setSubjects} />
            </div>
          )}
          {selectedBundle && (
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/50 bg-primary-container/5 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-primary">
              <Layers size={12} />
              <span>{t("fc.bundle")}</span>
              <span className="h-3 w-px bg-primary-container/40" />
              <span>{bundles.find((b) => b.id === selectedBundle)?.name}</span>
            </div>
          )}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.frontQuestion")}</label>
              <CardImagePicker file={createFrontImg} onFile={setCreateFrontImg} label={t("fc.image")} />
            </div>
            <Input placeholder={t("fc.frontExample")} value={front} onChange={(e) => setFront(e.target.value)}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") handleCreate(); }}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.backAnswer")}</label>
              <CardImagePicker file={createBackImg} onFile={setCreateBackImg} label={t("fc.image")} />
            </div>
            <Input placeholder={t("fc.backExample")} value={back} onChange={(e) => setBack(e.target.value)}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") handleCreate(); }}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.frontDesc")}</label>
            <Input placeholder={t("fc.hintQuestion")} value={frontDesc} onChange={(e) => setFrontDesc(e.target.value)}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") handleCreate(); }}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.backDesc")}</label>
            <Input placeholder={t("fc.hintAnswer")} value={backDesc} onChange={(e) => setBackDesc(e.target.value)}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") handleCreate(); }}
            />
          </div>
          <CardKindFields
            kind={kind}
            onKindChange={setKind}
            choicesText={choicesText}
            onChoicesTextChange={setChoicesText}
            correctAnswer={back}
            onCorrectAnswerChange={setBack}
          />
          <p className="text-[10px] text-muted-fg uppercase tracking-widest">{t("fc.cmdEnterToSave")}</p>
          {createError && <p className="text-[10px] font-bold uppercase tracking-widest text-danger">{createError}</p>}
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>{t("common.cancel")}</Button>
            <Button
              onClick={handleCreate}
              disabled={
                creating ||
                !front.trim() ||
                (kind === "basic" && !back.trim()) ||
                (kind === "cloze" && !isCloze(front)) ||
                (kind === "choice" && getChoiceOptions(back, choicesText.split("\n")).length < 2)
              }
            >
              {creating ? t("fc.creating") : t("common.create")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ═══════════════ EDIT MODAL ═══════════════ */}
      <Modal open={!!editCard} onClose={() => setEditCard(null)} title={t("fc.editFlashcard")}>
        {editCard && (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.frontQuestion")}</label>
                <CardImagePicker file={editFrontImg ?? null} onFile={setEditFrontImg} label={t("fc.image")} />
              </div>
              {editFrontImgState && !editFrontImg && <EditImageStrip rec={editFrontImgState} onRemove={() => setEditFrontImg(null)} />}
              <Input value={editFront} onChange={(e) => setEditFront(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.backAnswer")}</label>
                <CardImagePicker file={editBackImg ?? null} onFile={setEditBackImg} label={t("fc.image")} />
              </div>
              <Input value={editBack} onChange={(e) => setEditBack(e.target.value)} />
              {editBackImgState && !editBackImg && <EditImageStrip rec={editBackImgState} onRemove={() => setEditBackImg(null)} />}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.frontDesc")}</label>
              <Input placeholder={t("fc.hintQuestion")} value={editFrontDesc} onChange={(e) => setEditFrontDesc(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.backDesc")}</label>
              <Input placeholder={t("fc.hintAnswer")} value={editBackDesc} onChange={(e) => setEditBackDesc(e.target.value)} />
            </div>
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
                {saving ? t("fc.saving") : t("common.save")}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ═══════════════ DELETE MODAL ═══════════════ */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title={t("fc.deleteFlashcard")}>
        {deleteTarget && (
          <div className="space-y-6">
            <p className="text-sm text-muted-fg">{t("fc.deleteConfirm")}</p>
            <div className="rounded-2xl border border-border bg-muted/20 p-4">
              <p className="text-sm font-bold tracking-tight">{deleteTarget.front}</p>
              <p className="mt-1 text-xs text-muted-fg">{deleteTarget.back}</p>
            </div>
            <div className="flex justify-end gap-4 pt-2">
              <Button variant="ghost" onClick={() => setDeleteTarget(null)}>{t("common.cancel")}</Button>
              <Button variant="danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? t("fc.deleting") : t("common.delete")}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ═══════════════ EDIT BUNDLE MODAL ═══════════════ */}
      <Modal open={editBundleOpen} onClose={() => setEditBundleOpen(false)} title={t("fc.editBundle")}>
        <div className="space-y-6">
          <Input
            label={t("fc.name")}
            value={editBundleName}
            onChange={(e) => setEditBundleName(e.target.value)}
          />
          <Input
            label={t("fc.descriptionOptional")}
            value={editBundleDesc}
            onChange={(e) => setEditBundleDesc(e.target.value)}
          />
          <BundleColorPicker value={editBundleColor} onChange={setEditBundleColor} />
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setEditBundleOpen(false)}>{t("common.cancel")}</Button>
            <Button
              onClick={async () => {
                if (!selectedBundle || !editBundleName.trim()) return;
                setSavingBundle(true);
                try {
                  await editBundleFromFlashcards(selectedBundle, {
                    name: editBundleName.trim(),
                    description: editBundleDesc.trim() || undefined,
                    color: editBundleColor,
                  });
                  setBundles((prev) => prev.map((b) => b.id === selectedBundle ? { ...b, name: editBundleName.trim(), description: editBundleDesc.trim() || undefined, color: editBundleColor } : b) as typeof prev);
                  setEditBundleOpen(false);
                } catch (e) {
                  console.error(t("ui.failed_to_edit_bundle"), e);
                } finally {
                  setSavingBundle(false);
                }
              }}
              disabled={savingBundle}
            >
              {savingBundle ? t("fc.saving") : t("common.save")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ═══════════════ CREATE BUNDLE MODAL ═══════════════ */}
      <Modal open={bundleCreateOpen} onClose={() => setBundleCreateOpen(false)} title={t("fc.newBundle")}>
        <div className="space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.name")}</label>
            <Input
              autoFocus
              placeholder={t("fc.bundleNameExample")}
              value={newBundleName}
              onChange={(e) => setNewBundleName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleCreateBundle(); }}
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.descriptionOptional")}</label>
            <Input
              placeholder={t("fc.deckContentsExample")}
              value={newBundleDesc}
              onChange={(e) => setNewBundleDesc(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.color")}</label>
            <BundleColorPicker value={newBundleColor} onChange={setNewBundleColor} />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.subjectTopicOptional")}</label>
            <SubjectTopicMenu
              subjects={subjects}
              subjectId={newBundleSubjectId}
              topicId={newBundleTopicId}
              onSubjectChange={setNewBundleSubjectId}
              onTopicChange={setNewBundleTopicId}
              subjectOptional
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={() => setBundleCreateOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={handleCreateBundle} disabled={!newBundleName.trim() || creatingBundle}>
              <Plus size={16} />
              {creatingBundle ? t("fc.creating") : t("fc.createBundle")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ═══════════════ BATCH TAG MODAL ═══════════════ */}
      <Modal open={batchTagModalOpen} onClose={() => setBatchTagModalOpen(false)} title={t("fc.batchTagTitle")}>
        <div className="space-y-6">
          <p className="text-sm text-muted-fg">{t("fc.batchTagHint").replace("{n}", String(browseSelected.size))}</p>
          <Input
            label={t("fc.tagsCommaSeparated")}
            placeholder={t("fc.tagsExample")}
            value={batchTagInput}
            onChange={(e) => setBatchTagInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleBatchTag(); }}
          />
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setBatchTagModalOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={handleBatchTag} disabled={!batchTagInput.trim()}>{t("fc.applyTags")}</Button>
          </div>
        </div>
      </Modal>

      {/* ═══════════════ BATCH MOVE MODAL ═══════════════ */}
      <Modal open={batchMoveModalOpen} onClose={() => setBatchMoveModalOpen(false)} title={t("fc.batchMoveTitle")}>
        <div className="space-y-6">
          <p className="text-sm text-muted-fg">{t("fc.batchMoveHint").replace("{n}", String(browseSelected.size))}</p>
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("fc.targetBundle")}</label>
            <select
              value={batchMoveTarget}
              onChange={(e) => setBatchMoveTarget(e.target.value)}
              className="h-10 w-full rounded-xl border border-border bg-bg px-3 text-sm text-fg focus:outline-none"
            >
              <option value="" className="bg-bg text-fg">{t("fc.noBundleUnassigned")}</option>
              {bundles.map((b) => (
                <option key={b.id} value={b.id} className="bg-bg text-fg">{b.name}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setBatchMoveModalOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={handleBatchMove}>{t("fc.moveCards")}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
