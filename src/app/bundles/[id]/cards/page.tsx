"use client";
import { BundleCardsView } from "./_bundle-cards-view";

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

/** Accent for decks saved before colours were theme-derived. This used to be a
 *  hardcoded violet (#8083ff) that ignored the active theme entirely. */
function currentThemeAccent(): string {
  const active = typeof window !== "undefined" ? document.documentElement.getAttribute("data-theme") : null;
  return themeAccent(active);
}

export default function BundleCardsPage() {
  const t = useT();
  const params = useParams<{ id: string }>();
  const bundleId = params.id;
  const router = useRouter();

  const [bundleName, setBundleName] = useState<string>("");
  const [bundleColor, setBundleColor] = useState<string>(() => currentThemeAccent());
  const theme = useAppStore((s) => s.theme);
  const [bundleTopicLabel, setBundleTopicLabel] = useState<string | null>(null);
  const [allBundles, setAllBundles] = useState<BundleRec[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [cards, setCards] = useState<Card[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterTag, setFilterTag] = useState("all");
  const [flippedIds, setFlippedIds] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [frontDesc, setFrontDesc] = useState("");
  const [backDesc, setBackDesc] = useState("");
  const [createKind, setCreateKind] = useState<CardKind>("basic");
  const [createChoicesText, setCreateChoicesText] = useState("");
  const [createTags, setCreateTags] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Edit/Delete
  const [editCard, setEditCard] = useState<Card | null>(null);
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");
  const [editFrontDesc, setEditFrontDesc] = useState("");
  const [editBackDesc, setEditBackDesc] = useState("");
  const [editKind, setEditKind] = useState<CardKind>("basic");
  const [editChoicesText, setEditChoicesText] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Card | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Card images. Until now the picker existed only on the retired /flashcards
  // route, so the live deck editor could show a card's pictures but never add
  // or replace one. Drafts are Files; edit uses undefined = untouched,
  // null = remove the stored image, File = replace it.
  const [createFrontImg, setCreateFrontImg] = useState<File | null>(null);
  const [createBackImg, setCreateBackImg] = useState<File | null>(null);
  const [editFrontImg, setEditFrontImg] = useState<File | null | undefined>(undefined);
  const [editBackImg, setEditBackImg] = useState<File | null | undefined>(undefined);
  const editSideImages = useCardSideImages(editCard?.id ?? null);

  // Import
  const [importing, setImporting] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [reviewQueue, setReviewQueue] = useState<Card[]>([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [learningQueue, setLearningQueue] = useState<Card[]>([]);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  // Review-face images for the active review card (Study OS side-images).
  const peekActive = (reviewQueue[reviewIndex] as Card | undefined) ?? (learningQueue[0] as Card | undefined) ?? null;
  const sideImages = useCardSideImages(peekActive?.id ?? null);
  const [pickedChoice, setPickedChoice] = useState<string | null>(null);

  const choiceOptions = useMemo(() => {
    if (!peekActive || cardKind(peekActive) !== "choice") return [];
    return shuffled(getChoiceOptions(peekActive.back, peekActive.choices));
  }, [peekActive]);

  const load = useCallback(async () => {
    const [bundleCards, bundles] = await Promise.all([
      getBundleCards(bundleId),
      getBundles(),
    ]);
    setCards(bundleCards as unknown as Card[]);
    setAllBundles(bundles);
    const b = bundles.find((x) => x.id === bundleId);
    if (b) {
      setBundleName(b.name);
      setBundleColor(b.color || currentThemeAccent());
      const t = (b as unknown as { topic?: { name: string; subject?: { name: string } | null } | null }).topic;
      if (t) setBundleTopicLabel(`${t.subject?.name ? `${t.subject.name} › ` : ""}${t.name}`);
      else setBundleTopicLabel(null);
    }
    setLoaded(true);
  }, [bundleId]);

  // Realtime: deck + cards re-fetch on ANY table change (rename, edit,
  // import, review, another tab…).
  const live = useLiveData(async () => {
    const [bundleCards, bundles] = await Promise.all([
      getBundleCards(bundleId),
      getBundles(),
    ]);
    return { bundleCards, bundles };
  }, [bundleId]);
  useEffect(() => {
    if (!live) return;
    const { bundleCards, bundles } = live;
    startTransition(() => {
      setCards(bundleCards as unknown as Card[]);
      setAllBundles(bundles);
      const b = bundles.find((x) => x.id === bundleId);
      if (b) {
        setBundleName(b.name);
        setBundleColor(b.color || currentThemeAccent());
        const t = (b as unknown as { topic?: { name: string; subject?: { name: string } | null } | null }).topic;
        if (t) setBundleTopicLabel(`${t.subject?.name ? `${t.subject.name} › ` : ""}${t.name}`);
        else setBundleTopicLabel(null);
      }
      setLoaded(true);
    });
  }, [live, bundleId]);

  // Distinct tag names across this bundle's cards
  const allTags = useMemo(() => {
    const set = new Set<string>();
    cards.forEach((c) => c.tags.forEach((t) => set.add(t.tag.name)));
    return Array.from(set).sort();
  }, [cards]);

  const filteredCards = useMemo(() => {
    return cards.filter((card) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        card.front.toLowerCase().includes(q) ||
        card.back.toLowerCase().includes(q) ||
        (card.frontDescription ?? "").toLowerCase().includes(q) ||
        (card.backDescription ?? "").toLowerCase().includes(q) ||
        (card.description ?? "").toLowerCase().includes(q);
      const matchesTag =
        filterTag === "all" || card.tags.some((t) => t.tag.name === filterTag);
      return matchesSearch && matchesTag;
    });
  }, [cards, searchQuery, filterTag]);

  const toggleFlip = (id: string) => {
    setFlippedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreate = async () => {
    const trimmedFront = front.trim();
    if (!trimmedFront) return;
    const rawChoices = createChoicesText.split("\n").map((c) => c.trim()).filter(Boolean);
    const finalBack = back.trim() || (createKind === "cloze" ? (extractClozeAnswers(trimmedFront).join(", ") || unmaskCloze(trimmedFront)) : (createKind === "choice" ? rawChoices[0] : ""));
    if (!finalBack) return;
    setCreateError("");
    setCreating(true);
    try {
      const created = await createBundleFlashcard({
        bundleId,
        front: trimmedFront,
        back: finalBack,
        frontDescription: frontDesc.trim() || undefined,
        backDescription: backDesc.trim() || undefined,
        tags: createTags.length ? createTags : undefined,
        kind: createKind,
        choices: createKind === "choice" ? ensureChoiceAnswer(rawChoices, finalBack) : undefined,
      });
      // Images land after the card exists (blobs are keyed by card id).
      if (createFrontImg) await setCardImage(created.id, "front", createFrontImg, createFrontImg.name);
      if (createBackImg) await setCardImage(created.id, "back", createBackImg, createBackImg.name);
      setCreateFrontImg(null);
      setCreateBackImg(null);
      setCreateOpen(false);
      setFront("");
      setBack("");
      setFrontDesc(""); setBackDesc("");
      setCreateKind("basic");
      setCreateChoicesText("");
      setCreateTags([]);
      setLoaded(false);
      await load();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message.slice(0, 140) : t("ui.could_not_create_card"));
    } finally {
      setCreating(false);
    }
  };

  const handleEditSave = async () => {
    if (!editCard) return;
    const trimmedFront = editFront.trim();
    if (!trimmedFront) return;
    const rawChoices = editChoicesText.split("\n").map((c) => c.trim()).filter(Boolean);
    const finalBack = editBack.trim() || (editKind === "cloze" ? (extractClozeAnswers(trimmedFront).join(", ") || unmaskCloze(trimmedFront)) : (editKind === "choice" ? rawChoices[0] : ""));
    if (!finalBack) return;
    setEditError("");
    setSaving(true);
    try {
      await updateFlashcard(editCard.id, {
        front: trimmedFront,
        back: finalBack,
        frontDescription: editFrontDesc.trim() || null,
        backDescription: editBackDesc.trim() || null,
        tags: editTags,
        kind: editKind,
        choices: editKind === "choice" ? ensureChoiceAnswer(rawChoices, finalBack) : undefined,
      });
      if (editFrontImg === null) await removeCardImage(editCard.id, "front");
      else if (editFrontImg) await setCardImage(editCard.id, "front", editFrontImg, editFrontImg.name);
      if (editBackImg === null) await removeCardImage(editCard.id, "back");
      else if (editBackImg) await setCardImage(editCard.id, "back", editBackImg, editBackImg.name);
      setEditFrontImg(undefined);
      setEditBackImg(undefined);
      setEditCard(null);
      setLoaded(false);
      await load();
    } catch (err) {
      setEditError(err instanceof Error ? err.message.slice(0, 140) : t("ui.could_not_save_card"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteFlashcard(deleteTarget.id);
      setDeleteTarget(null);
      setLoaded(false);
      await load();
    } finally {
      setDeleting(false);
    }
  };

  const handleImport = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = parseCardsFile(text);
      if (!parsed.length) {
        showToast("No valid flashcards found (supports JSON, CSV, TSV, TXT, and Markdown)", "warning");
        return;
      }
      const res = await importCardsIntoBundle(bundleId, parsed);
      showToast(t("toast.importedNCards").replace("{n}", String(res.count)), "success");
      setLoaded(false);
      await load();
    } catch (e) {
      console.error(e);
      showToast(t("fc.importFailed"), "danger");
    } finally {
      setImporting(false);
    }
  };

  const startReview = async () => {
    try {
      const allDue = await getAllDueFlashcards();
      const list = (Array.isArray(allDue) ? allDue : []).filter((c: { bundleId?: string | null }) => c.bundleId === bundleId) as unknown as Card[];
      if (list.length > 0) {
        setReviewQueue(list);
        setReviewIndex(0);
        setLearningQueue([]);
        setIsFlipped(false);
        setIsReviewing(true);
        return;
      }
      // No due cards — practice fallback: show all bundle cards shuffled
      const allCards = (await getBundleCards(bundleId)) as unknown as Card[];
      if (!allCards || allCards.length === 0) { showToast("No cards in this deck", "info"); return; }
      setReviewQueue(shuffled(allCards));
      setReviewIndex(0);
      setLearningQueue([]);
      setIsFlipped(false);
      setIsReviewing(true);
      showToast(t("fc.practiceMode"), "info");
    } catch { showToast("Failed to load cards", "danger"); }
  };

  // Wrapped so the keyboard-shortcut effect below does not re-subscribe (and
  // re-run) on every render of the review screen.
  const handleRate = useCallback(async (quality: number) => {
    const activeCard: Card | null = (reviewQueue[reviewIndex] as Card | undefined) ?? (learningQueue[0] as Card | undefined) ?? null;
    const servingFromLearningQueue = reviewQueue[reviewIndex] == null;
    if (reviewing || !activeCard) return;
    setReviewing(true);
    try {
      await reviewFlashcardWithLog(activeCard.id, quality);
      if (!isCorrect(quality) && !servingFromLearningQueue) {
        setLearningQueue((prev) => [...prev, activeCard as Card]);
      }
      const action = nextAfterRating({
        servingFromLearningQueue,
        correct: isCorrect(quality),
        reviewIndex,
        reviewQueueLength: reviewQueue.length,
        learningQueueLength: learningQueue.length,
      });
      if (action.kind === "advance") {
        setReviewIndex(action.reviewIndex);
      } else if (action.kind === "relearn-done") {
        setLearningQueue((prev) => {
          const next = prev.slice(1);
          if (next.length === 0) {
            setIsReviewing(false);
            showToast(t("toast.reviewedNCards").replace("{n}", String(reviewQueue.length + prev.length)), "success");
            setLoaded(false);
            load();
          }
          return next;
        });
      } else if (action.kind === "requeue") {
        setLearningQueue((prev) => [...prev.slice(1), prev[0]]);
      } else if (action.kind === "handoff") {
        // Main queue exhausted with a relearn pass pending — serve that next.
        setReviewQueue([]);
        setReviewIndex(0);
      } else {
        // finish — last card, correct, nothing left to relearn
        setReviewQueue([]);
        setReviewIndex(0);
        setIsReviewing(false);
        setLearningQueue([]);
        showToast(t("toast.reviewedNCards").replace("{n}", String(reviewQueue.length)), "success");
        setLoaded(false);
        await load();
      }
      setIsFlipped(false);
      setPickedChoice(null);
    } catch (e) {
      console.error("review failed", e);
      showToast("Failed to save rating", "danger");
    } finally { setReviewing(false); }
  }, [reviewing, reviewQueue, reviewIndex, learningQueue, t, load]);

  // Anki-style Speed Keybinds for flashcard review
  useEffect(() => {
    if (!isReviewing) return;

    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;

      if (e.key === " " || e.key === "Space" || e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        setIsFlipped((f) => !f);
      } else if (isFlipped && !reviewing) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < RATING_BUTTONS.length) {
          e.preventDefault();
          setPickedChoice(null);
          handleRate(RATING_BUTTONS[idx].value);
        }
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isReviewing, isFlipped, reviewing, handleRate]);

  const exportAsCsv = async () => {
    setExportMenuOpen(false);
    try {
      const all = await getBundleCards(bundleId);
      const header = ["front","back","frontDescription","backDescription","kind","choices","tags"];
      const rows = (all as unknown as Card[]).map((c) => {
        const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        return [
          esc(c.front),
          esc(c.back),
          esc(c.frontDescription ?? ""),
          esc(c.backDescription ?? c.description ?? ""),
          esc(c.kind ?? "basic"),
          esc((c.choices ?? []).join("|")),
          esc((c.tags ?? []).map((t) => t.tag?.name ?? "").join(",")),
        ].join(",");
      });
      const csv = [header.join(","), ...rows].join("\n");
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = sanitizeFilename(bundleName || "bundle", "bundle");
      a.href = url; a.download = `${safeName}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { console.error("Export CSV failed", e); showToast("Export failed", "danger"); }
  };

  const exportAsJson = async () => {
    setExportMenuOpen(false);
    try {
      const json = await exportBundle(bundleId);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = sanitizeFilename(bundleName || "bundle", "bundle");
      a.href = url; a.download = `${safeName}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { console.error("Export failed", e); showToast(t("fc.exportFailed"), "danger"); }
  };

  return <BundleCardsView ctx={{
    allBundles,
    allTags,
    back,
    backDesc,
    bundleColor,
    bundleId,
    bundleName,
    bundleTopicLabel,
    cards,
    choiceOptions,
    copied,
    createBackImg,
    createChoicesText,
    createError,
    createFrontImg,
    createKind,
    createOpen,
    createTags,
    creating,
    deleteTarget,
    deleting,
    editBack,
    editBackDesc,
    editBackImg,
    editCard,
    editChoicesText,
    editError,
    editFront,
    editFrontDesc,
    editFrontImg,
    editKind,
    editSideImages,
    editTags,
    exportAsCsv,
    exportAsJson,
    exportMenuOpen,
    filterTag,
    filteredCards,
    flippedIds,
    front,
    frontDesc,
    handleCreate,
    handleDelete,
    handleEditSave,
    handleImport,
    handleRate,
    importing,
    isFlipped,
    isReviewing,
    learningQueue,
    load,
    loaded,
    mergeOpen,
    pickedChoice,
    reviewIndex,
    reviewQueue,
    reviewing,
    router,
    saving,
    searchQuery,
    selectedIds,
    setBack,
    setBackDesc,
    setCopied,
    setCreateBackImg,
    setCreateChoicesText,
    setCreateFrontImg,
    setCreateKind,
    setCreateOpen,
    setCreateTags,
    setDeleteTarget,
    setEditBack,
    setEditBackDesc,
    setEditBackImg,
    setEditCard,
    setEditChoicesText,
    setEditFront,
    setEditFrontDesc,
    setEditFrontImg,
    setEditKind,
    setEditTags,
    setExportMenuOpen,
    setFilterTag,
    setFront,
    setFrontDesc,
    setIsFlipped,
    setIsReviewing,
    setMergeOpen,
    setPickedChoice,
    setSearchQuery,
    setSelectedIds,
    sideImages,
    startReview,
    t,
    theme,
    toggleFlip,
  }} />;
}
