"use client";

import React from "react";
import { Layers, Upload, Plus, Search, Link2, Pencil, Trash2, GitMerge } from "lucide-react";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import { readableOn } from "@/lib/utils";
import { adaptColor } from "@/lib/adapt-color";
import { tiltHandlers } from "@/lib/interactions";
import { useT } from "@/lib/i18n";
import type { getBundles } from "@/app/actions";

type Bundle = Awaited<ReturnType<typeof getBundles>>[number];

export interface DecksTabProps {
  loaded: boolean;
  allBundles: Bundle[];
  deckSearch: string;
  setDeckSearch: (search: string) => void;
  openDeckModal: () => void;
  router: { push: (url: string) => void };
  theme: string;
  handleDeckShare: (bundle: Bundle) => void;
  deckShareBusy: string | null;
  setDeckEditBundle: (bundle: Bundle) => void;
  setDeckEditName: (name: string) => void;
  setDeckEditDesc: (desc: string) => void;
  setDeckEditColor: (color: string) => void;
  setDeckEditSubjectId: (id: string) => void;
  setDeckEditTopicId: (id: string) => void;
  setDeckDeleteTarget: (bundle: Bundle) => void;
  startReviewForBundle: (bundleId: string) => void;
  openMergeDeck?: (bundle: Bundle) => void;
}

export function DecksTab({
  loaded,
  allBundles,
  deckSearch,
  setDeckSearch,
  openDeckModal,
  router,
  theme,
  handleDeckShare,
  deckShareBusy,
  setDeckEditBundle,
  setDeckEditName,
  setDeckEditDesc,
  setDeckEditColor,
  setDeckEditSubjectId,
  setDeckEditTopicId,
  setDeckDeleteTarget,
  startReviewForBundle,
  openMergeDeck,
}: DecksTabProps) {
  const t = useT();
  if (!loaded) {
    return (
      <div className="auto-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <Skeleton className="h-12 w-12 mb-4" />
            <Skeleton className="h-5 w-32 mb-2" />
            <Skeleton className="h-3 w-48" />
          </div>
        ))}
      </div>
    );
  }

  if (allBundles.length === 0) {
    return (
      <EmptyState
        icon={<Layers size={48} />}
        title={t("subjnew.noDecksYet")}
        description="Decks are flashcard collections. Create one standalone or from a topic."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => document.getElementById("lib-share-import")?.click()}>
              <Upload size={16} />
              {t("subjnew.importShare")}
            </Button>
            <Button onClick={openDeckModal}>
              <Plus size={16} />
              {t("subjnew.createDeck")}
            </Button>
          </div>
        }
      />
    );
  }

  return (
    <>
      {allBundles.length > 3 && (
        <div className="mb-4 flex items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-fg" aria-hidden />
            <input
              value={deckSearch}
              onChange={(e) => setDeckSearch(e.target.value)}
              placeholder={t("subjnew.searchDecks")}
              aria-label={t("subjnew.searchDecks")}
              className="w-full rounded-xl border border-[#1e293b] bg-[#0b0f17] py-2 ps-9 pe-3 text-sm text-fg placeholder:text-muted-fg/60 focus:outline-none focus:border-[#6366f1]"
            />
          </div>
          {deckSearch && (
            <span className="text-xs text-muted-fg">
              {allBundles.filter((b) => {
                const q = deckSearch.toLowerCase();
                return (
                  b.name.toLowerCase().includes(q) ||
                  (b.description ?? "").toLowerCase().includes(q) ||
                  (b.topic?.subject?.name ?? "").toLowerCase().includes(q) ||
                  (b.topic?.name ?? "").toLowerCase().includes(q)
                );
              }).length}{" "}
              of {allBundles.length}
            </span>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3">
        {allBundles
          .filter((bundle) => {
            if (!deckSearch.trim()) return true;
            const q = deckSearch.toLowerCase();
            return (
              bundle.name.toLowerCase().includes(q) ||
              (bundle.description ?? "").toLowerCase().includes(q) ||
              ((bundle.topic?.subject?.name ?? "").toLowerCase().includes(q)) ||
              ((bundle.topic?.name ?? "").toLowerCase().includes(q))
            );
          })
          .map((bundle) => {
            const tint = adaptColor(bundle.color || "#8083ff", theme);
            return (
              <div
                key={bundle.id}
                {...tiltHandlers(5)}
                className="group relative flex h-64 w-full flex-col justify-between overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] p-6 shadow-lg transition-all duration-200 hover:-translate-y-1 hover:border-[#6366f1]/50 will-change-transform"
                style={{ backgroundImage: `radial-gradient(140% 120% at 0% 0%, ${tint}14, transparent 55%)` }}
              >
                <div
                  onClick={() => router.push(`/bundles/${bundle.id}/cards`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      router.push(`/bundles/${bundle.id}/cards`);
                    }
                  }}
                  className="flex flex-1 flex-col justify-between text-start w-full cursor-pointer"
                >
                  <div className="flex items-start justify-between w-full">
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-lg font-black transition-transform duration-200 group-hover:scale-110"
                      style={{ backgroundColor: tint, color: readableOn(tint) }}
                    >
                      {bundle.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="rounded-full bg-bg-raised px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                        {bundle._count.flashcards === 1
                          ? t("deckCard.oneCard")
                          : t("deckCard.nCards").replace("{n}", String(bundle._count.flashcards))}
                      </span>
                      <div className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-md:opacity-100">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeckShare(bundle);
                          }}
                          aria-label={t("common.copyLink")}
                          title={t("share.copyLinkDesc")}
                          disabled={deckShareBusy === bundle.id}
                          className="rounded-full p-1.5 text-muted-fg transition-colors hover:bg-primary-container/15 hover:text-primary disabled:opacity-50"
                        >
                          <Link2 size={13} />
                        </button>
                        {openMergeDeck && allBundles.length >= 2 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openMergeDeck(bundle);
                            }}
                            aria-label={t("bundles.mergeDecks")}
                            title={t("bundles.mergeDecks")}
                            className="rounded-full p-1.5 text-muted-fg transition-colors hover:bg-primary-container/15 hover:text-primary"
                          >
                            <GitMerge size={13} />
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeckEditBundle(bundle);
                            setDeckEditName(bundle.name);
                            setDeckEditDesc(bundle.description || "");
                            setDeckEditColor(bundle.color || "#8083ff");
                            setDeckEditSubjectId(bundle.subjectId || "");
                            setDeckEditTopicId(bundle.topicId || "");
                          }}
                          aria-label={t("subj.editDeck")}
                          className="rounded-full p-1.5 text-muted-fg transition-colors hover:bg-primary-container/15 hover:text-primary"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeckDeleteTarget(bundle);
                          }}
                          aria-label={t("subj.deleteDeck")}
                          title={t("subj.deleteDeck")}
                          className="rounded-full p-1.5 text-muted-fg transition-colors hover:bg-danger/10 hover:text-danger"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="mt-auto">
                    <h3 className="truncate text-lg font-bold tracking-tight">{bundle.name}</h3>
                    {bundle.description && <p className="mt-1 line-clamp-2 text-xs text-muted-fg">{bundle.description}</p>}
                    {bundle.topic && (
                      <p className="mt-2 text-[10px] font-bold uppercase tracking-widest text-muted-fg">
                        {bundle.topic.subject?.name ? `${bundle.topic.subject.name} › ` : ""}
                        {bundle.topic.name}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => router.push(`/bundles/${bundle.id}/cards`)}
                    className="flex-1"
                  >
                    {t("deckCard.open")}
                  </Button>
                  <Button size="sm" onClick={() => startReviewForBundle(bundle.id)} className="flex-1 gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-on-primary-container animate-pulse" aria-hidden />
                    {t("deckCard.review")}
                  </Button>
                </div>
              </div>
            );
          })}
      </div>
    </>
  );
}
