// @ts-nocheck
"use client";
// The modal view is extracted from the stateful page; its callback types are
// inferred by the page's model and are intentionally kept out of this file.
// @ts-nocheck



import { useState, useEffect, useTransition, useRef, useCallback, useMemo } from "react";

import { useT } from "@/lib/i18n";

import { Plus, Trash2, BookOpen, Pencil, Layers, FileText, ExternalLink, Link2, Search, Clock, Zap, TrendingDown, CircleDot, Upload, Sparkles } from "lucide-react";

import { useRouter, useSearchParams } from "next/navigation";

import { Card, Button, Modal, Input, EmptyState, Skeleton, Badge } from "@/components/ui";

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

export function SubjectsPageModals({ ctx }: SubjectsViewProps) {
  const { activeCard, activeTab, allBundles, choiceOptions, color, completed, deckColor, deckCreateOpen, deckDeleteTarget, deckDesc, deckEditBundle, deckEditColor, deckEditDesc, deckEditName, deckEditSubjectId, deckEditTopicId, deckMergeBundle, deckMergeOpen, deckName, deckSearch, deckShareBusy, deckSubjectId, deckTopicId, deleteSubjectId, deleteTopicId, description, dueCount, editColor, editDescription, editIcon, editName, editSubject, editTopicId, editTopicName, filteredTopics, handleAddTopic, handleCreate, handleCreateBundleFromTopic, handleCreateDeck, handleDeckDelete, handleDeckEdit, handleDeckShare, handleDelete, handleDeleteTopic, handleEditSave, handleLinkBundle, handleRate, handleRenameTopic, hubData, icon, importModalOpen, initialTotal, isFlipped, isPending, isReviewing, learningQueue, linkBundleId, linkTopicId, loaded, manageSubjectColor, manageSubjectsName, manageTopicsFor, managedTopics, masteryInfoOpen, modalOpen, name, newTopicName, openDeckModal, openEditSubject, openManageTopics, openSubjectModal, pickedChoice, reviewing, router, setActiveTab, setAllBundles, setColor, setDeckColor, setDeckCreateOpen, setDeckDeleteTarget, setDeckDesc, setDeckEditBundle, setDeckEditColor, setDeckEditDesc, setDeckEditName, setDeckEditSubjectId, setDeckEditTopicId, setDeckMergeBundle, setDeckMergeOpen, setDeckName, setDeckSearch, setDeckSubjectId, setDeckTopicId, setDeleteSubjectId, setDeleteTopicId, setDescription, setEditColor, setEditDescription, setEditIcon, setEditName, setEditSubject, setEditTopicId, setEditTopicName, setIcon, setImportModalOpen, setIsFlipped, setIsReviewing, setLinkBundleId, setLinkTopicId, setManageTopicsFor, setMasteryInfoOpen, setModalOpen, setName, setNewTopicName, setPickedChoice, setTopicSearch, setTopicsDraft, setTopicsDraftList, sideImages, startReview, startReviewForBundle, subjects, t, theme, topicCounts, topicLoaded, topicSearch, topicStats, topicsDraft, topicsDraftList } = ctx;
  return (
    <>
      {/* Delete Subject Confirmation
 (replaces native confirm()) */}
      <Modal
        open={!!deleteSubjectId}
        onClose={() => setDeleteSubjectId(null)}
        title={t("subj.deleteSubject")}
      >
        <div className="space-y-6">
          <p className="text-sm text-muted-fg">
            Delete this subject and all of its topics, notes, and cards? This cannot be undone.
          </p>
          <div className="flex justify-end gap-4 pt-2">
            <Button variant="ghost" onClick={() => setDeleteSubjectId(null)}>{t("common.cancel")}</Button>
            <Button variant="danger" onClick={handleDelete}>{t("common.delete")}</Button>
          </div>
        </div>
      </Modal>

      {/* Topic Management Modal — now USABLE */}
      <Modal
        open={!!manageTopicsFor}
        onClose={() => setManageTopicsFor(null)}
        title={`Topics · ${manageSubjectsName}`}
      >
        <div className="space-y-4">
          {/* Add */}
          <div className="flex gap-2">
            <Input
              placeholder={t("subjnew.newTopicName")}
              value={newTopicName}
              onChange={(e) => setNewTopicName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddTopic();
                if (e.key === "Escape") {
                  setNewTopicName("");
                }
              }}
            />
            <Button size="sm" onClick={handleAddTopic} disabled={!newTopicName.trim()}>
              Add
            </Button>
          </div>

          {/* Search topics — also shown when a deep link pre-filled the filter,
              so a filtered list is never an unexplainable one. */}
          {(managedTopics.length > 3 || topicSearch) && (
            <div className="relative">
              <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-fg" />
              <input
                placeholder={t("subjnew.searchTopics")}
                value={topicSearch}
                onChange={(e) => setTopicSearch(e.target.value)}
                className="h-10 w-full rounded-xl border border-[#1e293b] bg-[#0b0f17] ps-8 pe-3 text-sm font-medium tracking-tight text-white placeholder:text-muted-fg/60 focus:outline-none focus:border-[#6366f1]"
              />
            </div>
          )}

          {/* List */}
          {!topicLoaded ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : managedTopics.length === 0 ? (
            <EmptyState
              icon={<BookOpen size={40} />}
              title={t("subj.noTopicsYet")}
              description={t("subj.addFirstTopicDesc")}
            />
          ) : filteredTopics.length === 0 ? (
            <EmptyState icon={<Search size={40} />} title={t("common.noMatch")} description={t("common.tryDifferent")} />
          ) : (
            <div className="max-h-[58vh] space-y-3 overflow-y-auto pe-1">
              {filteredTopics.map((topic) => {
                const stats = topicStats[topic.id];
                const bundles = stats?.bundles ?? [];
                const unlinkedBundles = allBundles.filter((b) => !b.topicId);
                return (
                <div
                  key={topic.id}
                  className="rounded-2xl border border-[#1e293b] bg-[#111827] p-4 shadow-lg"
                >
                  <div className="flex items-start justify-between gap-3">
                    {editTopicId === topic.id ? (
                      <Input
                        autoFocus
                        value={editTopicName}
                        onChange={(e) => setEditTopicName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRenameTopic(topic.id);
                          if (e.key === "Escape") {
                            setEditTopicId(null);
                            setEditTopicName("");
                          }
                        }}
                      />
                    ) : (
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold tracking-tight">
                          {topic.name}
                        </span>
                        {stats && (
                          <span className="mt-1 flex flex-wrap gap-2 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                            <span className="inline-flex items-center gap-1"><FileText size={10} /> {stats.notes} notes</span>
                            <span className="inline-flex items-center gap-1"><Layers size={10} /> {stats.cards === 1 ? t("deckCard.oneCard") : t("deckCard.nCards").replace("{n}", String(stats.cards))}</span>
                            <span className="inline-flex items-center gap-1"><BookOpen size={10} /> {bundles.length} bundles</span>
                            {hubData[topic.id] && hubData[topic.id].sessions > 0 && (
                              <span className="inline-flex items-center gap-1"><Clock size={10} /> {hubData[topic.id].sessions} {t("hub.sessions")}</span>
                            )}
                            {hubData[topic.id]?.due > 0 && (
                              <span className="inline-flex items-center gap-1 text-primary"><Zap size={10} /> {hubData[topic.id].due} {t("topbar.due")}</span>
                            )}
                            {hubData[topic.id]?.weakness && (
                              <span className={hubData[topic.id].weakness!.trend === "worsening" ? "inline-flex items-center gap-1 text-danger" : "inline-flex items-center gap-1 text-tertiary"}>
                                <TrendingDown size={10} /> {t("hub.weak_score").replace("{n}", String(hubData[topic.id].weakness!.score))}
                              </span>
                            )}
                          </span>
                        )}
                        {bundles.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {bundles.map((b) => {
                              const tint = adaptColor(b.color || manageSubjectColor, theme);
                              return (
                                <button
                                key={b.id}
                                onClick={() => {
                                  setManageTopicsFor(null);
                                  router.push(`/bundles/${b.id}/cards`);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest hover:border-primary hover:text-primary hover:bg-primary-container/15"
                                style={{ borderColor: tint, color: tint }}
                                title={t("subj.manageBundleCards")}
                              >
                                <Layers size={10} /> {b.name}
                              </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex shrink-0 gap-1">
                      {editTopicId === topic.id ? (
                        <Button size="sm" onClick={() => handleRenameTopic(topic.id)}>{t("ui.save_1")}</Button>
                      ) : (
                        <button
                          onClick={() => {
                            setEditTopicId(topic.id);
                            setEditTopicName(topic.name);
                          }}
                          aria-label={t("subj.editTopic")}
                          className="p-2 text-muted-fg transition-colors hover:bg-primary-container hover:text-on-primary-container"
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      <button
                        onClick={() => setDeleteTopicId(topic.id)}
                        aria-label={t("subj.deleteTopicBtn")}
                        className="p-2 text-muted-fg transition-colors hover:bg-danger hover:text-on-color"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Actions bar — the usable part */}
                  {editTopicId !== topic.id && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-3">
                      <button
                        onClick={() => {
                          setManageTopicsFor(null);
                          router.push(`/notes?topic=${topic.id}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg hover:border-primary hover:text-primary hover:bg-primary-container/15"
                      >
                        <FileText size={12} />{t("ui.notes")}</button>
                      {bundles.length > 0 ? (
                        <button
                          onClick={() => {
                            setManageTopicsFor(null);
                            router.push(`/bundles/${bundles[0].id}/cards`);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-container px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-on-primary-container hover:opacity-90"
                        >
                          <Layers size={12} /> Cards ({bundles[0]._count.flashcards}) <ExternalLink size={10} />
                        </button>
                      ) : (
                        <button
                          onClick={() => handleCreateBundleFromTopic(topic.id)}
                          disabled={isPending}
                          className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary-container px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-on-primary-container hover:opacity-90 disabled:opacity-50"
                        >
                          <Plus size={12} />{t("fc.newBundle")}</button>
                      )}
                      {hubData[topic.id]?.tasks > 0 && (
                        <button
                          onClick={() => router.push("/plan")}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg hover:border-primary hover:text-primary hover:bg-primary-container/15"
                        >
                          <CircleDot size={12} /> {hubData[topic.id].tasks} {t("hub.tasks")}
                        </button>
                      )}
                      <button
                        onClick={() => setLinkTopicId(linkTopicId === topic.id ? null : topic.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg hover:border-primary hover:text-primary hover:bg-primary-container/15"
                      >
                        <Link2 size={12} />{t("ui.link")}</button>
                      {bundles.length > 1 && (
                        <button
                          onClick={() => {
                            setManageTopicsFor(null);
                            router.push(`/bundles/${bundles[0].id}/cards`);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-fg hover:border-primary hover:text-primary hover:bg-primary-container/15"
                          title={t("subjnew.studyAll")}
                        >
                          {t("subjnew.studyAll")}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Link picker inline */}
                  {linkTopicId === topic.id && (
                    <div className="mt-3 flex gap-2 border-t border-dashed border-border pt-3">
                      <select
                        value={linkBundleId}
                        onChange={(e) => setLinkBundleId(e.target.value)}
                        className="h-9 flex-1 rounded-xl border border-border bg-bg px-2 text-xs focus:outline-none"
                      >
                        <option value="">{t("subjnew.selectBundle")}</option>
                        {unlinkedBundles.map((b) => (
                          <option key={b.id} value={b.id}>{b.name} ({b._count.flashcards === 1 ? t("deckCard.oneCard") : t("deckCard.nCards").replace("{n}", String(b._count.flashcards))})</option>
                        ))}
                      </select>
                      <Button size="sm" disabled={!linkBundleId} onClick={handleLinkBundle}>{t("subjnew.link")}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setLinkTopicId(null)}>{t("common.cancel")}</Button>
                    </div>
                  )}
                </div>
              )})}
            </div>
          )}
          <p className="text-center text-[10px] uppercase tracking-widest text-muted-fg">
            Tip — each topic can have its own bundle. Cards in that bundle stay linked to the topic.
          </p>
        </div>
      </Modal>

      {/* Delete Topic Confirmation */}
      <Modal
        open={!!deleteTopicId}
        onClose={() => setDeleteTopicId(null)}
        title={t("modal.deleteTopic")}
      >
        {deleteTopicId && (
          <div className="space-y-6">
            <p className="text-sm text-muted-fg">
              Delete this topic? Its flashcards and notes will be moved to no topic or removed. Linked bundles will be unlinked (not deleted). This cannot be undone.
            </p>
            <div className="flex justify-end gap-4 pt-2">
              <Button variant="ghost" onClick={() => setDeleteTopicId(null)}>{t("common.cancel")}</Button>
              <Button variant="danger" onClick={() => handleDeleteTopic(deleteTopicId)}>{t("common.delete")}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Modal — now with inline topics (one per line) */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={t("modal.newSubject")}>
        <div className="space-y-6">
          <Input
            label={t("subjnew.subjectName")}
            placeholder={t("subjnew.exampleSubject")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            label={t("subjnew.descriptionOptional")}
            placeholder={t("subjnew.briefDescription")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <BundleColorPicker value={color} onChange={setColor} />
          <SubjectIconPicker value={icon} onChange={setIcon} />
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">{t("subjnew.topicsOptional")}</label>
            <div className="flex gap-2">
              <Input placeholder="e.g. General" value={topicsDraft} onChange={(e)=>setTopicsDraft(e.target.value)} onKeyDown={(e)=>{ if(e.key==="Enter"){ e.preventDefault(); const v=topicsDraft.trim(); if(!v) return; const cur=(topicsDraftList||[]); if(!cur.includes(v)) setTopicsDraftList([...cur, v]); setTopicsDraft(""); }}} className="flex-1" />
              <Button variant="secondary" onClick={()=>{ const v=topicsDraft.trim(); if(!v) return; if(!topicsDraftList.includes(v)) setTopicsDraftList([...topicsDraftList, v]); setTopicsDraft(""); }}>{t("subjnew.add")}</Button>
            </div>
            {topicsDraftList.length>0 && <div className="flex flex-wrap gap-1.5">{topicsDraftList.map(n=><span key={n} className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{n}<button onClick={()=>setTopicsDraftList(topicsDraftList.filter(x=>x!==n))} className="text-primary/60 hover:text-primary">×</button></span>)}</div>}
            <p className="text-[10px] text-muted-fg">{t("subjnew.addGeneralHint")}</p>
          </div>
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={handleCreate} disabled={isPending || !name.trim()}>
              {isPending ? "Creating..." : t("common.create")}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Deck Create Modal (Library → Decks) */}
      <Modal open={deckCreateOpen} onClose={() => setDeckCreateOpen(false)} title={t("modal.newDeck")}>
        <div className="space-y-6">
          <Input label={t("subjnew.deckName")} placeholder={t("subjnew.exampleDeck")} value={deckName} onChange={(e) => setDeckName(e.target.value)} />
          <Input label={t("subjnew.descriptionOptional")} placeholder={t("subjnew.briefDescription")} value={deckDesc} onChange={(e) => setDeckDesc(e.target.value)} />
          <BundleColorPicker value={deckColor} onChange={setDeckColor} />
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">Subject & topic (optional)</label>
            <SubjectTopicMenu subjects={subjects.map(s => ({ id: s.id, name: s.name, color: s.color }))} subjectId={deckSubjectId} topicId={deckTopicId} onSubjectChange={setDeckSubjectId} onTopicChange={setDeckTopicId} subjectOptional />
          </div>
          <div className="flex justify-end gap-4 pt-4">
            <Button variant="ghost" onClick={() => setDeckCreateOpen(false)}>{t("common.cancel")}</Button>
            <Button onClick={handleCreateDeck} disabled={!deckName.trim()}>{deckName.trim() ? t("common.create") : t("common.create")}</Button>
          </div>
        </div>
      </Modal>

      {/* Edit Subject Modal */}
      <Modal open={!!editSubject} onClose={() => setEditSubject(null)} title={t("subj.editSubject")}>
        {editSubject && (
          <div className="space-y-6">
            <Input
              label={t("subjnew.subjectName")}
              placeholder={t("subjnew.exampleSubject")}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
            <Input
              label={t("subjnew.descriptionOptional")}
              placeholder={t("subjnew.briefDescription")}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
            />
            <BundleColorPicker value={editColor} onChange={setEditColor} />
            <SubjectIconPicker value={editIcon} onChange={setEditIcon} />
            <div className="flex justify-end gap-4 pt-4">
              <Button variant="ghost" onClick={() => setEditSubject(null)}>{t("common.cancel")}</Button>
              <Button onClick={handleEditSave} disabled={isPending || !editName.trim()}>
                {isPending ? "Saving..." : t("ui.save")}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Deck edit modal (Library deck cards) */}
      <Modal open={!!deckEditBundle} onClose={() => setDeckEditBundle(null)} title={t("subj.editDeck")}>
        {deckEditBundle && (
          <div className="space-y-6">
            <Input label={t("subjnew.deckName")} value={deckEditName} onChange={(e) => setDeckEditName(e.target.value)} />
            <Input label={t("subjnew.descriptionOptional")} placeholder={t("subjnew.briefDescription")} value={deckEditDesc} onChange={(e) => setDeckEditDesc(e.target.value)} />
            <BundleColorPicker value={deckEditColor} onChange={setDeckEditColor} />
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase tracking-widest text-muted-fg">Subject & topic (optional)</label>
              <SubjectTopicMenu
                subjects={subjects.map(s => ({ id: s.id, name: s.name, color: s.color }))}
                subjectId={deckEditSubjectId}
                topicId={deckEditTopicId}
                onSubjectChange={setDeckEditSubjectId}
                onTopicChange={setDeckEditTopicId}
                subjectOptional
              />
            </div>
            <div className="flex justify-end gap-4 pt-4">
              <Button variant="ghost" onClick={() => setDeckEditBundle(null)}>{t("common.cancel")}</Button>
              <Button onClick={handleDeckEdit} disabled={!deckEditName.trim()}>{t("common.save")}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Deck delete confirmation (Library deck cards) */}
      <Modal open={!!deckDeleteTarget} onClose={() => setDeckDeleteTarget(null)} title={t("subj.deleteDeck")}>
        {deckDeleteTarget && (
          <div className="space-y-6">
            <p className="text-sm text-muted-fg">
              Delete &quot;{deckDeleteTarget.name}&quot; and all its {deckDeleteTarget._count.flashcards} cards? You get a 5-second undo.
            </p>
            <div className="flex justify-end gap-4 pt-2">
              <Button variant="ghost" onClick={() => setDeckDeleteTarget(null)}>{t("common.cancel")}</Button>
              <Button variant="danger" onClick={handleDeckDelete}>{t("common.delete")}</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Deck merge modal */}
      <MergeDecksModal
        open={deckMergeOpen}
        onClose={() => {
          setDeckMergeOpen(false);
          setDeckMergeBundle(null);
        }}
        initialDeckId={deckMergeBundle?.id}
        bundles={allBundles}
        onMerged={async () => {
          const fresh = await getBundles();
          setAllBundles(fresh);
        }}
      />

      {/* How Mastery Works Info Modal */}
      <Modal open={masteryInfoOpen} onClose={() => setMasteryInfoOpen(false)} title={t("mastery.infoTitle")}>
        <div className="space-y-5">
          <div className="rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/10 via-purple-500/10 to-primary/10 p-4 text-start">
            <div className="flex items-center gap-2 text-primary font-bold text-sm">
              <Sparkles size={18} className="shrink-0" />
              <span>{t("mastery.infoTitle")}</span>
            </div>
            <p className="mt-1.5 text-xs text-muted-fg leading-relaxed">
              {t("mastery.infoSubtitle")}
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 font-bold text-xs border border-emerald-500/30">
                🚀
              </div>
              <div>
                <h4 className="text-xs font-bold text-fg">{t("mastery.pillar1Title")}</h4>
                <p className="mt-1 text-[11px] text-muted-fg leading-relaxed">
                  {t("mastery.pillar1Desc")}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400 font-bold text-xs border border-blue-500/30">
                🧠
              </div>
              <div>
                <h4 className="text-xs font-bold text-fg">{t("mastery.pillar2Title")}</h4>
                <p className="mt-1 text-[11px] text-muted-fg leading-relaxed">
                  {t("mastery.pillar2Desc")}
                </p>
                <div className="mt-2 inline-flex items-center gap-1 rounded-lg bg-bg px-2.5 py-1 font-mono text-[10px] font-bold text-primary border border-border">
                  1st (35%) → 2nd (55%) → 3rd (80%) → Full (100%)
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 font-bold text-xs border border-amber-500/30">
                📝
              </div>
              <div>
                <h4 className="text-xs font-bold text-fg">{t("mastery.pillar3Title")}</h4>
                <p className="mt-1 text-[11px] text-muted-fg leading-relaxed">
                  {t("mastery.pillar3Desc")}
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button onClick={() => setMasteryInfoOpen(false)}>{t("mastery.gotIt")}</Button>
          </div>
        </div>
      </Modal>

      {importModalOpen && (
        <UniversalImportModal
          bundles={allBundles.map((b) => ({ id: b.id, name: b.name }))}
          onClose={() => setImportModalOpen(false)}
        />
      )}
    </>
  );
}
// @ts-nocheck
