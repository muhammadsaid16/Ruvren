"use client";
import { FlashcardsView } from "./_flashcards-view";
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
type Flashcard = Awaited<ReturnType<typeof getDueFlashcards>>[number];
type ManagedFlashcard = Awaited<ReturnType<typeof getAllFlashcards>>[number];
type Bundle = Awaited<ReturnType<typeof getBundles>>[number];
type Subject = { id: string; name: string; color: string };

function FlashcardsContent() {
  const t = useT();
  const lang = useAppStore((s) => s.lang);
  const searchParams = useSearchParams();
  const router = useRouter();
  const bundleParam = searchParams.get("bundle");
  const topicParam = searchParams.get("topic");
  const modeParam = searchParams.get("mode");
  const qParam = searchParams.get("q");

  // ─── Core state ─────────────────────────────────────────────
  const [mode, setMode] = useState<"review" | "browse" | "leeches" | "stats">(() =>
    modeParam === "gallery" || modeParam === "browse" ? "browse" : "review"
  );
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [selectedBundle, setSelectedBundle] = useState(bundleParam || "");
  const allDueParam = searchParams.get("all") === "1";
  // Prefill browse search from ?q= (global TopBar search lands here)
  const [browseQuery, setBrowseQuery] = useState(qParam ?? "");
  // Derived from the URL (?all=1) — the old setAllDue was never called, which
  // froze Study All Due at its mount-time value.
  const allDue = allDueParam;
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Wall clock (src/lib/clock.ts) — a cached snapshot, so this cannot loop.
  const nowMs = useNowMs();

  // ─── Review state ───────────────────────────────────────────
  const [dueCards, setDueCards] = useState<Flashcard[]>([]);
  const [practiceMode, setPracticeMode] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [reviewing] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [totalReviewed, setTotalReviewed] = useState(0);
  const totalReviewedRef = useRef(0);
  const [learningQueue, setLearningQueue] = useState<Flashcard[]>([]);
  const [sprintMode, setSprintMode] = useState(false);
  const [sprintTimer, setSprintTimer] = useState(5);
  const sprintRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ─── Auto study-session logging ────────────────────────────
  // Accumulates reviews for the current run; logged as a StudySession
  // when the review queue is exhausted (run complete).
  const sessionRef = useRef<{ reviewed: number; correct: number; startedAt: number }>({
    reviewed: 0,
    correct: 0,
    startedAt: 0,
  });
  const sessionLoggedRef = useRef(false);

  // ─── Leech state ────────────────────────────────────────────
  const [leechCards, setLeechCards] = useState<(Flashcard & { bundle: { id: string; name: string } | null })[]>([]);
  const [leechLoaded, setLeechLoaded] = useState(false);

  // ─── Browse-all (search across all bundles) ───────────────
  const [browseCards, setBrowseCards] = useState<ManagedFlashcard[]>([]);
  const [browseLoaded, setBrowseLoaded] = useState(false);
  const [browseScope, setBrowseScope] = useState<"cards" | "bundles">("cards");
  const [browseFlipped, setBrowseFlipped] = useState<Set<string>>(new Set());
  const [browseSelected, setBrowseSelected] = useState<Set<string>>(new Set());
  const [batchTagModalOpen, setBatchTagModalOpen] = useState(false);
  const [batchTagInput, setBatchTagInput] = useState("");
  const [batchMoveModalOpen, setBatchMoveModalOpen] = useState(false);
  const [batchMoveTarget, setBatchMoveTarget] = useState("");

  const loadBrowseAll = useCallback(async () => {
    const cards = (await getAllFlashcards()) as ManagedFlashcard[];
    setBrowseCards(cards);
    setBrowseLoaded(true);
  }, []);

  const browseFilteredCards = useMemo(() => {
    const q = browseQuery.toLowerCase();
    return browseCards.filter((card: ManagedFlashcard) => {
      const matchesSearch =
        !q ||
        card.front.toLowerCase().includes(q) ||
        card.back.toLowerCase().includes(q) ||
        (card.frontDescription ?? "").toLowerCase().includes(q) ||
        (card.backDescription ?? "").toLowerCase().includes(q) ||
        (card.description ?? "").toLowerCase().includes(q);
      return matchesSearch;
    });
  }, [browseCards, browseQuery]);

  // ─── Stats state ────────────────────────────────────────────
  const [heatmap, setHeatmap] = useState<{ date: string; count: number }[]>([]);
  const [streak, setStreak] = useState(0);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [reviewsToday, setReviewsToday] = useState(0);
  const [statsLeechCount, setStatsLeechCount] = useState(0);

  // ─── Create modal ───────────────────────────────────────────
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTopicId, setSelectedTopicId] = useState("");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [frontDesc, setFrontDesc] = useState("");
  // Attach-image drafts (blob side-images, distinct from the inline
  // markdown uploads). File = will save; null = untouched.
  const [createFrontImg, setCreateFrontImg] = useState<File | null>(null);
  const [createBackImg, setCreateBackImg] = useState<File | null>(null);
  // Edit-modal image state: `undefined` = no change, null = remove, File = replace.
  const [editFrontImg, setEditFrontImg] = useState<File | null | undefined>(undefined);
  const [editBackImg, setEditBackImg] = useState<File | null | undefined>(undefined);
  const [editFrontImgState, setEditFrontImgState] = useState<CardImageRec | null>(null);
  const [editBackImgState, setEditBackImgState] = useState<CardImageRec | null>(null);
  // Review-face images for the active card, keyed by card id so the
  // async load can't race a card change.
  const [reviewImgs, setReviewImgs] = useState<{ id: string; front: CardImageRec | null; back: CardImageRec | null }>({ id: "", front: null, back: null });
  const [backDesc, setBackDesc] = useState("");
  const [kind, setKind] = useState<CardKind>("basic");
  const [choicesText, setChoicesText] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // ─── Create Bundle modal ────────────────────────────────────
  const [bundleCreateOpen, setBundleCreateOpen] = useState(false);
  const [newBundleName, setNewBundleName] = useState("");
  const [newBundleDesc, setNewBundleDesc] = useState("");
  const [newBundleColor, setNewBundleColor] = useState(() => themeAccent(typeof window !== "undefined" ? (document.documentElement.getAttribute("data-theme") as string) : "obsidian"));
  const theme = useAppStore((s: { theme: string }) => s.theme);
  const handleOpenBundleCreate = useCallback(() => {
    setNewBundleColor(themeAccent(theme));
    setBundleCreateOpen(true);
  }, [theme]);
  const [newBundleSubjectId, setNewBundleSubjectId] = useState("");
  const [newBundleTopicId, setNewBundleTopicId] = useState("");
  const [creatingBundle, setCreatingBundle] = useState(false);

  const handleCreateBundle = async () => {
    const name = newBundleName.trim();
    if (!name || creatingBundle) return;
    setCreatingBundle(true);
    try {
      const b = await createBundle({ name, description: newBundleDesc.trim() || undefined, color: newBundleColor, topicId: newBundleTopicId || null });
      setBundleCreateOpen(false);
      setNewBundleName("");
      setNewBundleDesc("");
      setNewBundleColor(themeAccent(useAppStore.getState().theme));
      setNewBundleSubjectId("");
      setNewBundleTopicId("");
      const fresh = await getBundles();
      setBundles(fresh);
      if (b?.id) setSelectedBundle(b.id);
    } catch (e) {
      console.error("Failed to create bundle", e);
      showToast(t("fc.createBundleFailed"), "danger");
    } finally {
      setCreatingBundle(false);
    }
  };

  // ─── Edit/Delete modal ──────────────────────────────────────
  const [editCard, setEditCard] = useState<ManagedFlashcard | null>(null);
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");
  const [editFrontDesc, setEditFrontDesc] = useState("");
  const [editBackDesc, setEditBackDesc] = useState("");
  const [editKind, setEditKind] = useState<CardKind>("basic");
  const [editChoicesText, setEditChoicesText] = useState("");
  const [editTags, setEditTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ManagedFlashcard | null>(null);
  const [deleting, setDeleting] = useState(false);

  // ─── Edit Bundle (from flashcards page) ────────────────────
  const [editBundleOpen, setEditBundleOpen] = useState(false);
  const [editBundleName, setEditBundleName] = useState("");
  const [editBundleDesc, setEditBundleDesc] = useState("");
  const [editBundleColor, setEditBundleColor] = useState("#8083ff");
  const [savingBundle, setSavingBundle] = useState(false);

  // ─── Offline sync ───────────────────────────────────────────
  const { online, pending, reviewCard } = useOfflineSync();

  // ─── TTS (server Edge TTS + browser fallback — works on phone + Linux) ──
  const { status: ttsStatus, speak, stop: stopTts } = useReadAloud();
  const speaking = ttsStatus === "playing" || ttsStatus === "loading";
  const ttsSupported = true;

  // ─── Confetti ───────────────────────────────────────────────
  const triggerConfetti = useCallback(() => {
    const colors = ["#8083ff", "#22C55E", "#3B82F6", "#EF4444", "#EC4899"];
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden";
    document.body.appendChild(container);
    for (let i = 0; i < 30; i++) {
      const p = document.createElement("div");
      p.style.cssText = `position:absolute;width:8px;height:8px;background:${colors[i % colors.length]};left:${Math.random() * 100}%;top:-10px;opacity:1;transition:all 2s ease-out`;
      container.appendChild(p);
      requestAnimationFrame(() => {
        p.style.top = `${100 + Math.random() * 20}%`;
        p.style.opacity = "0";
        p.style.transform = `rotate(${Math.random() * 360}deg)`;
      });
    }
    setTimeout(() => container.remove(), 2500);
  }, []);

  // ─── Data loading (realtime: bundles + subjects re-fetch on ANY change) ──
  const liveLists = useLiveData(() => Promise.all([getBundles(), getSubjects()]), [bundleParam]);
  useEffect(() => {
    if (!liveLists) return;
    const [b, s] = liveLists;
    startTransition(() => {
      setBundles(b);
      setSubjects(s);
      if (bundleParam) setSelectedBundle(bundleParam);
      setLoaded(true);
    });
    // Cache for offline
    cacheBundles(b.map((x) => ({ id: x.id, name: x.name, description: x.description, color: x.color, cardCount: x._count.flashcards, synced: true })));
  }, [liveLists, bundleParam]);

  // ─── Review queue loader — runs on mount AND whenever the bundle context
  // changes (dropdown select, ?bundle=, ?all=1). Resets run state so switching
  // bundles can no longer keep serving the previous bundle's cards while the
  // header/ADD CARD/export point at the new one.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let cards: Flashcard[] = [];
      let practiceFlag = false; // true only when serving not-yet-due cards
      if (!selectedBundle && !allDue) {
        cards = []; // bundle-overview view — nothing to serve
      } else if (allDue) {
        // Study All Due: due queue across every bundle
        cards = (await getAllDueFlashcards()) as Flashcard[];
      } else if (topicParam) {
        // Topic context (subjects → STUDY ALL): only DUE cards for that topic
        cards = filterDueCards((await getFlashcards(topicParam)) as Flashcard[]);
      } else {
        try {
          // Bundle review: serve ONLY cards whose nextReview has arrived —
          // serving every card broke SM-2 (a +30d card was shown today).
          const all: Flashcard[] = (await getBundleCards(selectedBundle)) as Flashcard[];
          const due = filterDueCards(all);
          if (due.length === 0 && all.length > 0) {
            cards = shuffled(all);
            practiceFlag = true;
          } else {
            cards = due;
          }
        } catch {
          // offline fallback
          const cached = await getCachedBundleCards(selectedBundle);
          const due = filterDueCards(cached as unknown as Flashcard[]);
          if (due.length === 0 && (cached as unknown as Flashcard[]).length > 0) {
            cards = shuffled(cached as unknown as Flashcard[]);
            practiceFlag = true;
          } else {
            cards = due;
          }
        }
        if (practiceFlag && cards.length > 0) showToast(t("fc.practiceMode"), "info");
      }
      if (cancelled) return;
      setPracticeMode(practiceFlag);
      setDueCards(cards);
      setCurrentIndex(0);
      setIsFlipped(false);
      setLearningQueue([]);
      setCompletedCount(0);
      setTotalReviewed(0);
      totalReviewedRef.current = 0;
      sessionLoggedRef.current = false;
      sessionRef.current = { reviewed: 0, correct: 0, startedAt: 0 };
      setPracticeMode(false); // set right after from practiceFlag
    })();
    return () => { cancelled = true; };
  }, [selectedBundle, allDue, topicParam, t]);

  const loadDueCards = useCallback(async () => {
    let cards: Flashcard[];
    if (allDue) {
      cards = (await getAllDueFlashcards()) as Flashcard[];
    } else if (topicParam) {
      cards = filterDueCards((await getFlashcards(topicParam)) as Flashcard[]);
    } else {
      if (selectedBundle) {
        const all = (await getBundleCards(selectedBundle)) as Flashcard[];
        const due = filterDueCards(all);
        if (due.length === 0 && all.length > 0) {
          cards = shuffled(all);
          showToast(t("fc.practiceMode"), "info");
        } else {
          cards = due;
        }
      } else {
        cards = (await getAllDueFlashcards()) as unknown as Flashcard[];
      }
    }
    setDueCards(cards);
    setCurrentIndex(0);
    setIsFlipped(false);
  }, [selectedBundle, allDue, topicParam, t]);

  const fetchMoreDue = useCallback(async () => {
    let more: Flashcard[];
    if (allDue) {
      more = (await getAllDueFlashcards()) as Flashcard[];
    } else if (topicParam) {
      more = filterDueCards((await getFlashcards(topicParam)) as Flashcard[]);
    } else {
      more = selectedBundle
        ? filterDueCards((await getBundleCards(selectedBundle)) as Flashcard[])
        : ((await getAllDueFlashcards()) as unknown as Flashcard[]);
    }
    setDueCards((prev) => [...prev, ...(more as Flashcard[]).filter((c) => !prev.some((p) => p.id === c.id))]);
  }, [selectedBundle, allDue, topicParam]);

  // Full reload of bundle list + card lists (used after import).
  const reloadCards = useCallback(async () => {
    const b = await getBundles();
    setBundles(b);
    cacheBundles(b.map((x) => ({ id: x.id, name: x.name, description: x.description, color: x.color, cardCount: x._count.flashcards, synced: true })));
    if (selectedBundle) {
      try {
        const cards = await getBundleCards(selectedBundle);
        setDueCards(filterDueCards(cards as Flashcard[]));
        cacheFlashcards(cards.map((c) => ({ id: c.id, bundleId: c.bundleId, front: c.front, back: c.back, reviewCount: c.reviewCount, nextReview: new Date(c.nextReview).getTime(), isLeech: c.isLeech, synced: true })));
      } catch {
        // keep current list on transient failure
      }
    } else {
      const cards = await getAllDueFlashcards();
      setDueCards(cards as Flashcard[]);
    }
    if (browseLoaded) await loadBrowseAll();
  }, [selectedBundle, browseLoaded, loadBrowseAll]);

  // ─── Review handlers ────────────────────────────────────────
  // Serve the main due queue first; once it's exhausted, serve the
  // same-session relearning queue (cards rated AGAIN / HARD).
  const activeCard = dueCards[currentIndex] ?? learningQueue[0] ?? null;

  // ─── Review-face images (blob side-images) ──────────────────
  // Loaded per active card; keyed by id so a card change during the
  // async load can't show stale images. Cleared on exit.
  useEffect(() => {
    if (!activeCard) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset is the guard clause of the per-card async load below
      setReviewImgs({ id: "", front: null, back: null });
      return;
    }
    if (reviewImgs.id === activeCard.id) return;
    let stale = false;
    (async () => {
      const [front, back] = await Promise.all([getCardImage(activeCard.id, "front"), getCardImage(activeCard.id, "back")]);
      if (!stale) setReviewImgs({ id: activeCard.id, front, back });
    })();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCard?.id]);

  // ─── Multiple-choice answering ──────────────────────────────
  // The tapped option flips the card; correctness is revealed on the
  // answer face. Reset on every rating (card advance happens only there).
  const [pickedChoice, setPickedChoice] = useState<string | null>(null);
  const choiceOptions = useMemo(
    () =>
      activeCard && cardKind(activeCard) === "choice"
        ? shuffled(getChoiceOptions(activeCard.back, activeCard.choices))
        : [],
    [activeCard]
  );

  const handleReview = useCallback(
    (quality: number) => {
      if (!activeCard) return;
      const targetCard = activeCard;
      const servingFromQueue = dueCards[currentIndex] == null;

      // Track run stats for auto session logging
      if (sessionRef.current.reviewed === 0) sessionRef.current.startedAt = Date.now();
      sessionRef.current.reviewed += 1;
      if (isCorrect(quality)) sessionRef.current.correct += 1;
      setTotalReviewed((t) => t + 1);
      totalReviewedRef.current += 1;
      if (
        totalReviewedRef.current === 25 ||
        totalReviewedRef.current === 50 ||
        totalReviewedRef.current === 100
      ) {
        setTimeout(() => triggerConfetti(), 0);
      }
      setCompletedCount((c) => c + 1);

      if (!isCorrect(quality) && !servingFromQueue) {
        // AGAIN / HARD on the MAIN queue: requeue for later in THIS session.
        setLearningQueue((prev) => [...prev, targetCard]);
      }

      if (!servingFromQueue) {
        // Main queue: advance; finishing it hands control to the relearn queue
        if (currentIndex < dueCards.length - 1) {
          setCurrentIndex((i) => i + 1);
        } else {
          setDueCards([]);
        }
      } else if (isCorrect(quality)) {
        // Relearn queue: remembered → clear the card
        setLearningQueue((prev) => prev.slice(1));
      } else {
        // Relearn queue: lapsed again → send it to the back
        setLearningQueue((prev) => [...prev.slice(1), prev[0]]);
      }
      setIsFlipped(false);
      setPickedChoice(null);

      // Dynamic queue replenishment (only while the main queue is live)
      if (currentIndex < dueCards.length - 5) {
        fetchMoreDue();
      }

      // Non-blocking background save for 0ms instant rating UI response
      const savePromise = practiceMode
        ? logReviewOnly(targetCard.id, quality)
        : reviewCard(targetCard.id, quality);

      savePromise.catch((err) => {
        console.warn("Flashcard review background save error:", err);
      });
    },
    [activeCard, currentIndex, dueCards, reviewCard, fetchMoreDue, triggerConfetti, practiceMode]
  );

  // ─── Speed Sprint timer ─────────────────────────────────────
  useEffect(() => {
    if (sprintMode && isFlipped && activeCard) {
      setSprintTimer(5); // eslint-disable-line react-hooks/set-state-in-effect
      sprintRef.current = setInterval(() => {
        setSprintTimer((t) => {
          if (t <= 1) {
            if (sprintRef.current) clearInterval(sprintRef.current);
            // Fire outside the state updater: React 19 StrictMode
            // double-invokes updaters, which could submit the review twice.
            setTimeout(() => handleReview(0), 0);
            return 0;
          }
          return t - 1;
        });
      }, 1000);
      return () => { if (sprintRef.current) clearInterval(sprintRef.current); };
    }
  }, [sprintMode, isFlipped, activeCard, handleReview]);

  // ─── Keyboard handler ─────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;

      // Review keys only apply in review mode — in browse/leeches/stats they
      // used to silently submit SRS ratings for an off-screen card and
      // preventDefault() Space/Enter (breaking scroll and UI shortcuts).
      if (mode !== "review") return;

      if (e.key === " " || e.key === "Space" || e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        setIsFlipped((f) => !f);
      }
      if (isFlipped) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < RATING_BUTTONS.length) {
          handleReview(RATING_BUTTONS[idx].value);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [mode, isFlipped, handleReview]);

  useEffect(() => {
    if (mode === "browse" && !browseLoaded) loadBrowseAll(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [mode, browseLoaded, loadBrowseAll]);

  // ─── Leech data ─────────────────────────────────────────────
  const loadLeeches = useCallback(async () => {
    const cards = await getLeechCards(selectedBundle || undefined);
    setLeechCards(cards);
    setLeechLoaded(true);
  }, [selectedBundle]);

  useEffect(() => {
    if (mode === "leeches" && !leechLoaded) loadLeeches(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [mode, leechLoaded, loadLeeches]);

  // ─── Stats data ─────────────────────────────────────────────
  const loadStats = useCallback(async () => {
    const [h, s, logs, leeches] = await Promise.all([
      getHeatmapData(),
      getStreak(),
      getAllReviewLogs(),
      // Fresh leech count from DB — leechCards state is only populated when the
      // LEECHES tab is visited, so it always showed 0 on a direct stats visit.
      getLeechCards(),
    ]);
    setHeatmap(h);
    setStreak(s);
    // Reviews TODAY from the review log, not the current-run counter
    // (totalReviewed resets on reload and is per-run, not per-day).
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    setReviewsToday(logs.filter((r) => new Date(r.reviewedAt).getTime() >= startOfDay.getTime()).length);
    setStatsLeechCount(leeches.length);
    setStatsLoaded(true);
  }, []);

  useEffect(() => {
    if (mode === "stats" && !statsLoaded) loadStats(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [mode, statsLoaded, loadStats]);

  // ─── Create/Save handlers ──────────────────────────────────
  const handleCreate = async () => {
    const trimmedFront = front.trim();
    if (!trimmedFront) return;
    const rawChoices = choicesText.split("\n").map((c) => c.trim()).filter(Boolean);
    const finalBack = back.trim() || (kind === "cloze" ? (extractClozeAnswers(trimmedFront).join(", ") || unmaskCloze(trimmedFront)) : (kind === "choice" ? rawChoices[0] : ""));
    if (!finalBack) return;
    if (!selectedBundle && !selectedTopicId) {
      setCreateError(t("fc.selectTopicFirst"));
      return;
    }
    setCreateError("");
    setCreating(true);
    const choices = kind === "choice" ? ensureChoiceAnswer(rawChoices, finalBack) : undefined;
    try {
      const created = selectedBundle
        ? await createBundleFlashcard({ bundleId: selectedBundle, front: trimmedFront, back: finalBack, frontDescription: frontDesc.trim() || undefined, backDescription: backDesc.trim() || undefined, kind, choices })
        : selectedTopicId
          ? await createFlashcard({ topicId: selectedTopicId, front: trimmedFront, back: finalBack, frontDescription: frontDesc.trim() || undefined, backDescription: backDesc.trim() || undefined, kind, choices })
          : null;
      if (created) {
        if (createFrontImg) await setCardImage(created.id, "front", createFrontImg, createFrontImg.name);
        if (createBackImg) await setCardImage(created.id, "back", createBackImg, createBackImg.name);
      }
      setModalOpen(false);
      setFront("");
      setBack("");
      setFrontDesc("");
      setBackDesc("");
      setKind("basic");
      setChoicesText("");
      setSelectedTopicId("");
      setCreateFrontImg(null);
      setCreateBackImg(null);
      await loadDueCards();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message.slice(0, 140) : t("fc.createCardFailed"));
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
    const choices = editKind === "choice" ? ensureChoiceAnswer(rawChoices, finalBack) : undefined;
    try {
      await updateFlashcard(editCard.id, {
        front: trimmedFront,
        back: finalBack,
        frontDescription: editFrontDesc.trim() || null,
        backDescription: editBackDesc.trim() || null,
        description: editBackDesc.trim() || null,
        tags: editTags,
        kind: editKind,
        choices,
      });
      // Image side-changes: undefined = untouched, null = remove, File = replace.
      if (editFrontImg !== undefined) {
        if (editFrontImg === null) await removeCardImage(editCard.id, "front");
        else await setCardImage(editCard.id, "front", editFrontImg, editFrontImg.name);
      }
      if (editBackImg !== undefined) {
        if (editBackImg === null) await removeCardImage(editCard.id, "back");
        else await setCardImage(editCard.id, "back", editBackImg, editBackImg.name);
      }
      setEditCard(null);
      // Refresh browse list so the edited card shows new text immediately
      if (browseLoaded) await loadBrowseAll();
    } catch (err) {
      setEditError(err instanceof Error ? err.message.slice(0, 140) : t("fc.saveCardFailed"));
    } finally {
      setSaving(false);
    }
  };

  // Edit fields are prefilled at the EDIT click site (event handler),
  // never in an effect.

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const snapshot = deleteTarget;
    setDeleting(true);
    try {
      // Snapshot everything needed for a faithful undo BEFORE deletion
      const [cardSnapshot, tagLinks, imageSnap] = await Promise.all([
        getFlashcardSnapshot(snapshot.id),
        getCardTagLinks(snapshot.id),
        snapshotCardImages(snapshot.id),
      ]);
      await deleteFlashcard(snapshot.id);
      await deleteCardImages(snapshot.id); // cascade: images die with the card
      setDeleteTarget(null);
      await loadDueCards();
      if (browseLoaded) await loadBrowseAll();
      showUndo({
        message: t("fc.cardDeleted"),
        undo: async () => {
          // Restore the exact card (same id, SM-2 state, tags, links) —
          // recreating it fresh would silently reset its scheduling.
          if (cardSnapshot) await restoreFlashcard(cardSnapshot, tagLinks);
          if (imageSnap.length) await restoreCardImages(imageSnap);
          await loadDueCards();
        },
      });
    } finally {
      setDeleting(false);
    }
  };

  // ─── Batch operations ─────────────────────────────────────
  const allBrowseSelected = browseFilteredCards.length > 0 && browseFilteredCards.every((c) => browseSelected.has(c.id));
  const toggleBrowseSelectAll = () => {
    if (allBrowseSelected) {
      setBrowseSelected(new Set());
    } else {
      setBrowseSelected(new Set(browseFilteredCards.map((c) => c.id)));
    }
  };
  const toggleBrowseSelect = (id: string) => {
    setBrowseSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const handleBatchDelete = async () => {
    const ids = Array.from(browseSelected);
    if (!ids.length) return;
    await batchDeleteCards(ids);
    setBrowseSelected(new Set());
    await loadBrowseAll();
  };
  const handleBatchTag = async () => {
    const ids = Array.from(browseSelected);
    const tags = batchTagInput.split(",").map((t) => t.trim()).filter(Boolean);
    if (!ids.length || !tags.length) return;
    await batchTagCards(ids, tags);
    setBatchTagModalOpen(false);
    setBatchTagInput("");
    setBrowseSelected(new Set());
    await loadBrowseAll();
  };
  const handleBatchMove = async () => {
    const ids = Array.from(browseSelected);
    if (!ids.length) return;
    await batchMoveCards(ids, batchMoveTarget || null);
    setBatchMoveModalOpen(false);
    setBatchMoveTarget("");
    setBrowseSelected(new Set());
    await loadBrowseAll();
  };

  const totalDue = dueCards.length + learningQueue.length;

  // ─── Auto-log study session when the review run is finished ──
  // Fires once when the run completes: the SESSION COMPLETE screen is
  // shown (totalDue === 0 && completedCount > 0). Stats were accumulated
  // in sessionRef during the run.
  useEffect(() => {
    if (
      !sessionLoggedRef.current &&
      sessionRef.current.reviewed > 0 &&
      totalDue === 0 &&
      completedCount > 0
    ) {
      sessionLoggedRef.current = true;
      const mins = Math.max(1, Math.round((Date.now() - sessionRef.current.startedAt) / 60000));
      const acc = sessionRef.current.reviewed
        ? Math.round((sessionRef.current.correct / sessionRef.current.reviewed) * 100)
        : 0;
      createStudySession({
        title: t("fc.sessionRunTitle").replace("{n}", String(sessionRef.current.reviewed)),
        durationMin: mins,
        notes: t("fc.sessionAccuracy").replace("{n}", String(acc)),
        completed: true,
        startedAt: new Date(sessionRef.current.startedAt),
      }).catch((e) => console.error(t("ui.session_log_failed"), e));
    }
  }, [totalDue, completedCount, t]);

  return <FlashcardsView ctx={{
    activeCard,
    allBrowseSelected,
    allDueParam,
    back,
    backDesc,
    batchMoveModalOpen,
    batchMoveTarget,
    batchTagInput,
    batchTagModalOpen,
    browseFilteredCards,
    browseFlipped,
    browseLoaded,
    browseQuery,
    browseScope,
    browseSelected,
    bundleCreateOpen,
    bundles,
    choiceOptions,
    choicesText,
    completedCount,
    createBackImg,
    createError,
    createFrontImg,
    creating,
    creatingBundle,
    deleteTarget,
    deleting,
    editBack,
    editBackDesc,
    editBackImg,
    editBackImgState,
    editBundleColor,
    editBundleDesc,
    editBundleName,
    editBundleOpen,
    editCard,
    editChoicesText,
    editError,
    editFront,
    editFrontDesc,
    editFrontImg,
    editFrontImgState,
    editKind,
    editTags,
    front,
    frontDesc,
    handleBatchDelete,
    handleBatchMove,
    handleBatchTag,
    handleCreate,
    handleCreateBundle,
    handleDelete,
    handleEditSave,
    handleOpenBundleCreate,
    handleReview,
    heatmap,
    isFlipped,
    kind,
    lang,
    learningQueue,
    leechCards,
    leechLoaded,
    loadDueCards,
    loaded,
    modalOpen,
    mode,
    newBundleColor,
    newBundleDesc,
    newBundleName,
    newBundleSubjectId,
    newBundleTopicId,
    nowMs,
    online,
    pending,
    pickedChoice,
    reloadCards,
    reviewImgs,
    reviewing,
    reviewsToday,
    router,
    saving,
    savingBundle,
    selectedBundle,
    selectedTopicId,
    sessionLoggedRef,
    sessionRef,
    setBack,
    setBackDesc,
    setBatchMoveModalOpen,
    setBatchMoveTarget,
    setBatchTagInput,
    setBatchTagModalOpen,
    setBrowseFlipped,
    setBrowseQuery,
    setBrowseScope,
    setBundleCreateOpen,
    setBundles,
    setChoicesText,
    setCompletedCount,
    setCreateBackImg,
    setCreateFrontImg,
    setDeleteTarget,
    setEditBack,
    setEditBackDesc,
    setEditBackImg,
    setEditBackImgState,
    setEditBundleColor,
    setEditBundleDesc,
    setEditBundleName,
    setEditBundleOpen,
    setEditCard,
    setEditChoicesText,
    setEditError,
    setEditFront,
    setEditFrontDesc,
    setEditFrontImg,
    setEditFrontImgState,
    setEditKind,
    setEditTags,
    setFront,
    setFrontDesc,
    setIsFlipped,
    setKind,
    setLeechCards,
    setLeechLoaded,
    setModalOpen,
    setMode,
    setNewBundleColor,
    setNewBundleDesc,
    setNewBundleName,
    setNewBundleSubjectId,
    setNewBundleTopicId,
    setPickedChoice,
    setSavingBundle,
    setSelectedBundle,
    setSelectedTopicId,
    setSprintMode,
    setStatsLoaded,
    setSubjects,
    setTotalReviewed,
    speak,
    speaking,
    sprintMode,
    sprintTimer,
    statsLeechCount,
    stopTts,
    streak,
    subjects,
    t,
    toggleBrowseSelect,
    toggleBrowseSelectAll,
    topicParam,
    totalDue,
    totalReviewed,
    totalReviewedRef,
    ttsSupported,
  }} />;
}

function FlashcardsSuspenseFallback() {
  return (
    <div className="page-gutter cq space-y-6">
      <div className="rounded-2xl border border-border bg-surface p-5 md:p-6 shadow-sm">
        <Skeleton className="h-4 w-28 rounded-full mb-3" />
        <Skeleton className="h-8 w-44 mb-2" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-3 h-8 w-16" />
            <Skeleton className="mt-1 h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex min-h-[190px] flex-col justify-between rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-4 rounded" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <div className="my-3 space-y-2">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-3/5" />
            </div>
            <div className="flex items-center justify-between border-t border-border pt-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-7 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function FlashcardsPage() {
  return (
    <Suspense fallback={<FlashcardsSuspenseFallback />}>
      <FlashcardsContent />
    </Suspense>
  );
}
