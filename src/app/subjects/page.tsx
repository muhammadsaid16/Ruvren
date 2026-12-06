"use client";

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
  getDueCount,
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

// Per-topic hub row (live counts + weakness from getTopicHubData).
interface TopicHubRow {
  topicId: string;
  subjectName: string | null;
  sessions: number;
  tasks: number;
  due: number;
  weakness: WeaknessSignal | null;
}
import { useCardSideImages } from "@/lib/card-images";
import { CardImage } from "@/components/card-image";
import { useLiveData } from "@/lib/use-live-data";
import { usePendingDeletes } from "@/hooks/usePendingDeletes";
import { SubjectsPageView } from "./_subjects-view";

type Subject = Awaited<ReturnType<typeof getSubjects>>[number];
type Bundle = Awaited<ReturnType<typeof getBundles>>[number];
type DueCard = Awaited<ReturnType<typeof getAllDueFlashcards>>[number];

export default function SubjectsPage() {
  const t = useT();
  const router = useRouter();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [masteryInfoOpen, setMasteryInfoOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(() => themeAccent(typeof window !== "undefined" ? (document.documentElement.getAttribute("data-theme") as string) : "obsidian"));
  const [icon, setIcon] = useState("book-open");
  const [topicsDraft, setTopicsDraft] = useState("");
  const [topicsDraftList, setTopicsDraftList] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();

  // Subject edit state
  const [editSubject, setEditSubject] = useState<Subject | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editColor, setEditColor] = useState("#8083ff");
  const [editIcon, setEditIcon] = useState("book-open");

  // Topic management modal state
  const [manageTopicsFor, setManageTopicsFor] = useState<string | null>(null);
  const [hubData, setHubData] = useState<Record<string, TopicHubRow>>({});
  const [manageSubjectsName, setManageSubjectsName] = useState("");
  const [manageSubjectColor, setManageSubjectColor] = useState("#8083ff");
  const [managedTopics, setManagedTopics] = useState<{ id: string; name: string; description: string | null }[]>([]);
  const [topicLoaded, setTopicLoaded] = useState(false);
  const [newTopicName, setNewTopicName] = useState("");
  const [editTopicId, setEditTopicId] = useState<string | null>(null);
  const [editTopicName, setEditTopicName] = useState("");
  const [deleteTopicId, setDeleteTopicId] = useState<string | null>(null);
  const [deleteSubjectId, setDeleteSubjectId] = useState<string | null>(null);
  const [topicSearch, setTopicSearch] = useState("");

  // Per-topic stats: notes / cards / linked bundles
  const [topicStats, setTopicStats] = useState<Record<string, { notes: number; cards: number; bundles: Bundle[] }>>({});
  const [allBundles, setAllBundles] = useState<Bundle[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [linkTopicId, setLinkTopicId] = useState<string | null>(null);
  const [deckSearch, setDeckSearch] = useState("");
  const [linkBundleId, setLinkBundleId] = useState("");

  const [topicCounts, setTopicCounts] = useState<Record<string, number>>({});
  // Deep links: ?tab= (tab), ?subjectId=/?topicId= (open a topic's manager).
  // Read through useSearchParams, not window.location: during a client-side
  // transition location.search still holds the *previous* URL while the page
  // mounts, so dashboard links like "Study due cards" landed on the wrong tab.
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const subjectParam = searchParams.get("subjectId");
  const topicParam = searchParams.get("topicId");
  const newParam = searchParams.get("new");
  const urlTab = tabParam === "study" || tabParam === "decks" ? (tabParam as "decks" | "study") : null;
  const [activeTab, setActiveTab] = useState<"subjects" | "decks" | "study">(urlTab ?? "subjects");
  const [seenUrlTab, setSeenUrlTab] = useState(urlTab);
  if (urlTab !== seenUrlTab) {
    // Adjust during render (React's derived-state pattern) so a later
    // ?tab= navigation in the same session still switches tabs.
    setSeenUrlTab(urlTab);
    if (urlTab) setActiveTab(urlTab);
  }
  const initialIdsRef = useRef(false);
  const completedThisRun = useRef(0);
  const practiceRef = useRef(false);

  // Decks tab state (merged from /bundles)
  const [deckCreateOpen, setDeckCreateOpen] = useState(false);
  // Deck card actions (edit / delete / share) — same capability as the deck page
  const [deckEditBundle, setDeckEditBundle] = useState<Bundle | null>(null);
  const [deckEditName, setDeckEditName] = useState("");
  const [deckEditDesc, setDeckEditDesc] = useState("");
  const [deckEditColor, setDeckEditColor] = useState("#8083ff");
  const [deckEditSubjectId, setDeckEditSubjectId] = useState("");
  const [deckEditTopicId, setDeckEditTopicId] = useState("");
  const [deckDeleteTarget, setDeckDeleteTarget] = useState<Bundle | null>(null);
  const [deckMergeBundle, setDeckMergeBundle] = useState<Bundle | null>(null);
  const [deckMergeOpen, setDeckMergeOpen] = useState(false);
  const [deckShareBusy, setDeckShareBusy] = useState<string | null>(null);
  const theme = useAppStore((s: { theme: string }) => s.theme);
  const [deckName, setDeckName] = useState("");
  const [deckDesc, setDeckDesc] = useState("");
  const [deckColor, setDeckColor] = useState(() => themeAccent(typeof window !== "undefined" ? (document.documentElement.getAttribute("data-theme") as string) : "obsidian"));

  const openSubjectModal = useCallback(() => {
    setColor(themeAccent(theme));
    setModalOpen(true);
  }, [theme]);

  const openDeckModal = useCallback(() => {
    setDeckColor(themeAccent(theme));
    setDeckCreateOpen(true);
  }, [theme]);

  const [deckSubjectId, setDeckSubjectId] = useState("");
  const [deckTopicId, setDeckTopicId] = useState("");
  const [dueCount, setDueCount] = useState<number | null>(null);
  const [reviewQueue, setReviewQueue] = useState<DueCard[]>([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [learningQueue, setLearningQueue] = useState<DueCard[]>([]);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  // Keep deckTopicId in sync via SubjectTopicMenu denormalization (handled in action)


  const refreshTopicStats = async (subjectId: string, topicIds: string[]) => {
    const [bundles] = await Promise.all([getBundles()]);
    setAllBundles(bundles as Bundle[]);
    const stats: Record<string, { notes: number; cards: number; bundles: Bundle[] }> = {};
    for (const tid of topicIds) {
      const [notes, cards, linked] = await Promise.all([
        db.notes.where("topicId").equals(tid).count(),
        db.flashcards.where("topicId").equals(tid).count(),
        getBundlesByTopic(tid),
      ]);
      stats[tid] = { notes, cards, bundles: linked as Bundle[] };
    }
    setTopicStats(stats);
    // Study OS hub data: sessions/tasks/due/weakness per topic.
    getTopicHubData(topicIds).then((rows) => {
      const map: Record<string, TopicHubRow> = {};
      for (const r of rows) map[r.topicId] = r;
      setHubData(map);
    });
  };

  const openManageTopics = async (subjectId: string, subjectName: string) => {
    const subj = subjects.find((s) => s.id === subjectId);
    setManageTopicsFor(subjectId);
    setManageSubjectsName(subjectName);
    setManageSubjectColor(subj?.color || "#8083ff");
    setTopicLoaded(false);
    setNewTopicName("");
    setEditTopicId(null);
    setTopicSearch("");
    setLinkTopicId(null);
    const t = await getTopics(subjectId);
    setManagedTopics(t.map((x) => ({ id: x.id, name: x.name, description: x.description ?? null })));
    setTopicLoaded(true);
    await refreshTopicStats(subjectId, t.map((x) => x.id));
  };

  const handleAddTopic = () => {
    const t = newTopicName.trim();
    if (!t || !manageTopicsFor) return;
    startTransition(async () => {
      await createTopic({ subjectId: manageTopicsFor, name: t });
      const t2 = await getTopics(manageTopicsFor);
      setManagedTopics(t2.map((x) => ({ id: x.id, name: x.name, description: x.description ?? null })));
      setNewTopicName("");
      setTopicCounts((prev) => ({
        ...prev,
        [manageTopicsFor]: (prev[manageTopicsFor] ?? 0) + 1,
      }));
      await refreshTopicStats(manageTopicsFor, t2.map((x) => x.id));
    });
  };

  const handleRenameTopic = (id: string) => {
    const t = editTopicName.trim();
    if (!t) return;
    startTransition(async () => {
      await updateTopic(id, { name: t });
      setManagedTopics((prev) => prev.map((x) => (x.id === id ? { ...x, name: t } : x)));
      setEditTopicId(null);
      setEditTopicName("");
    });
  };

  const handleDeleteTopic = (id: string) => {
    if (!manageTopicsFor) return;
    startTransition(async () => {
      await deleteTopic(id);
      const t2 = await getTopics(manageTopicsFor);
      setManagedTopics(t2.map((x) => ({ id: x.id, name: x.name, description: x.description ?? null })));
      setTopicCounts((prev) => ({
        ...prev,
        [manageTopicsFor]: Math.max(0, (prev[manageTopicsFor] ?? 1) - 1),
      }));
      setDeleteTopicId(null);
      await refreshTopicStats(manageTopicsFor, t2.map((x) => x.id));
    });
  };

  const handleCreateBundleFromTopic = (topicId: string) => {
    if (!manageTopicsFor) return;
    startTransition(async () => {
      const b = await createBundleFromTopic(topicId);
      await refreshTopicStats(manageTopicsFor, managedTopics.map((x) => x.id));
      // quick nav hint: stay here but allow jump
      setTopicStats((prev) => ({
        ...prev,
        [topicId]: { ...prev[topicId], bundles: [...(prev[topicId]?.bundles ?? []), b as Bundle] },
      }));
    });
  };

  const handleLinkBundle = () => {
    if (!linkTopicId || !linkBundleId) return;
    startTransition(async () => {
      await linkBundleToTopic(linkBundleId, linkTopicId);
      setLinkTopicId(null);
      setLinkBundleId("");
      if (manageTopicsFor) await refreshTopicStats(manageTopicsFor, managedTopics.map((x) => x.id));
    });
  };

  const handleCreateDeck = () => {
    if (!deckName.trim()) return;
    startTransition(async () => {
      try {
        await createBundle({ name: deckName.trim(), description: deckDesc.trim() || undefined, color: deckColor, topicId: deckTopicId || null });
        setDeckCreateOpen(false);
        setDeckName("");
        setDeckDesc("");
        setDeckColor(themeAccent(useAppStore.getState().theme));
        setDeckSubjectId("");
        setDeckTopicId("");
        const bundles = await getBundles();
        setAllBundles(bundles as Bundle[]);
      } catch (e) {
        console.error("Failed to create deck", e);
        showToast("Failed to create deck", "danger");
      }
    });
  };

  // Load due count lazily for Study tab
  const loadDueCount = useCallback(async () => {
    try {
      setDueCount(await getDueCount());
    } catch { setDueCount(0); }
  }, []);

  const startReview = async () => {
    completedThisRun.current = 0;
    practiceRef.current = false;
    try {
      const due = await getAllDueFlashcards();
      const list = Array.isArray(due) ? due : [];
      if (list.length > 0) {
        setReviewQueue(list);
        setReviewIndex(0);
        setLearningQueue([]);
        setIsFlipped(false);
        setIsReviewing(true);
        setActiveTab("study");
        return;
      }
      const allCards = await db.flashcards.toArray();
      if (allCards.length === 0) { showToast("No cards due", "info"); return; }
      practiceRef.current = true; // none due — serving all: practice
      setReviewQueue(shuffled(allCards as unknown as DueCard[]));
      setReviewIndex(0);
      setLearningQueue([]);
      setIsFlipped(false);
      setIsReviewing(true);
      setActiveTab("study");
      showToast(t("fc.practiceMode"), "info");
    } catch { showToast("Failed to load cards", "danger"); }
  };

  const startReviewForBundle = async (bundleId: string) => {
    completedThisRun.current = 0;
    practiceRef.current = false;
    try {
      const due = await getAllDueFlashcards();
      const all = Array.isArray(due) ? due : [];
      const list = all.filter((c) => c.bundleId === bundleId);
      if (list.length > 0) {
        practiceRef.current = false;
        setReviewQueue(list);
        setReviewIndex(0);
        setLearningQueue([]);
        setIsFlipped(false);
        setIsReviewing(true);
        setActiveTab("study");
        return;
      }
      const allCards = await getBundleCards(bundleId);
      if (!allCards || allCards.length === 0) { showToast("No cards in this deck", "info"); return; }
      practiceRef.current = true; // none due — serving all: practice
      setReviewQueue(shuffled(allCards as unknown as DueCard[]));
      setReviewIndex(0);
      setLearningQueue([]);
      setIsFlipped(false);
      setIsReviewing(true);
      setActiveTab("study");
      showToast(t("fc.practiceMode"), "info");
    } catch { showToast("Failed to load cards", "danger"); }
  };

  /**
   * Targeted practice over an explicit card set — the exam results screen's
   * "practise these cards" path (?ids=…). Always served as practice: a real
   * exam already applied its lapse when the answer was graded (Contract 5),
   * so re-rating the same card must record evidence without moving the
   * schedule a second time.
   */
  const startReviewForCards = useCallback(async (ids: string[]) => {
    completedThisRun.current = 0;
    try {
      const cards = await getFlashcardsByIds(ids);
      if (cards.length === 0) { showToast("No cards to practise", "info"); return; }
      practiceRef.current = true;
      startTransition(() => {
        setReviewQueue(shuffled(cards as unknown as DueCard[]));
        setReviewIndex(0);
        setLearningQueue([]);
        setIsFlipped(false);
        setIsReviewing(true);
        setActiveTab("study");
      });
      showToast(t("fc.practiceMode"), "info");
    } catch { showToast("Failed to load cards", "danger"); }
  }, [t]);

  // Deep link: ?ids=a,b,c — practise exactly this set (exam mistakes). Runs
  // once on mount, like the ?tab handler above.
  useEffect(() => {
    if (initialIdsRef.current) return;
    initialIdsRef.current = true;
    const raw = new URLSearchParams(window.location.search).get("ids");
    if (!raw) return;
    const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];
    if (ids.length > 0) {
      startTransition(() => {
        void startReviewForCards(ids);
      });
    }
  }, [startReviewForCards]);

  // Total cards actually rated this run (main + relearning) — reviewQueue is
  // cleared at the learning handoff, so computing the total from it afterwards
  // undercounted (showed only the relearning cards).
  // Practice run: queues built from ALL cards when none are due. Ratings in
  // this mode must not mutate SM-2 scheduling.

  // The card on screen. Declared before handleRate so the rating handler can
  // close over it directly instead of going through a ref mirror — a ref
  // assigned during render is itself a React Compiler error.
  const activeCard = reviewQueue[reviewIndex] ?? learningQueue[0] ?? null;
  const activeCardId = activeCard?.id ?? "";
  const [pickedChoiceState, setPickedChoiceState] = useState<{ cardId: string; choice: string | null }>({
    cardId: "",
    choice: null,
  });
  const pickedChoice = pickedChoiceState.cardId === activeCardId ? pickedChoiceState.choice : null;
  const setPickedChoice = useCallback(
    (choice: string | null) => setPickedChoiceState({ cardId: activeCardId, choice }),
    [activeCardId]
  );

  const choiceOptions = useMemo(() => {
    if (!activeCard || cardKind(activeCard) !== "choice") return [];
    return shuffled(getChoiceOptions(activeCard.back, activeCard.choices));
  }, [activeCard]);

  // Latency capture: when this card was first shown, so the review log records
  // how long the answer actually took, read at click time by handleRate below.
  // Seeded with 0, not Date.now(): reading the clock during render is a purity
  // violation (it would make the server and client values disagree), and the
  // effect overwrites it before anything can read it.
  const cardShownAtRef = useRef<number>(0);
  useEffect(() => {
    cardShownAtRef.current = Date.now();
  }, [activeCard?.id]);

  // Wrapped so the keyboard-shortcut effect below does not re-subscribe on every
  // render.
  const handleRate = useCallback(async (quality: number) => {
    const servingFromLearningQueue = reviewQueue[reviewIndex] == null;
    if (reviewing || !activeCard) return;
    setReviewing(true);
    try {
      if (practiceRef.current) {
        // Practice: log activity, never advance real schedules.
        await logReviewOnly(activeCard.id, quality, cardShownAtRef.current);
      } else {
        await reviewFlashcardWithLog(activeCard.id, quality, undefined, cardShownAtRef.current);
      }
      completedThisRun.current += 1;
      if (!isCorrect(quality) && !servingFromLearningQueue) {
        setLearningQueue((prev) => [...prev, activeCard]);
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
        // Answered correctly in the relearn queue — drop it.
        setLearningQueue((prev) => {
          const next = prev.slice(1);
          if (next.length === 0) {
            setIsReviewing(false);
            practiceRef.current = false;
            showToast(t("toast.reviewedNCurrent").replace("{n}", String(completedThisRun.current)), "success");
            loadDueCount();
            getBundles().then((bundles) => setAllBundles(bundles as Bundle[]));
          }
          return next;
        });
      } else if (action.kind === "requeue") {
        // Wrong again in the relearn queue — send it to the back.
        setLearningQueue((prev) => [...prev.slice(1), prev[0]]);
      } else if (action.kind === "handoff") {
        // Main queue exhausted with a relearn pass pending — serve that next.
        setReviewQueue([]);
        setReviewIndex(0);
      } else {
        // finish — last main card, correct, nothing left to relearn
        setReviewQueue([]);
        setReviewIndex(0);
        setIsReviewing(false);
        setLearningQueue([]);
        practiceRef.current = false;
        showToast(t("toast.reviewedNCurrent").replace("{n}", String(completedThisRun.current)), "success");
        loadDueCount();
        const bundles = await getBundles();
        setAllBundles(bundles as Bundle[]);
      }
      setIsFlipped(false);
    } catch (e) {
      console.error("review failed", e);
      showToast("Failed to save rating", "danger");
    } finally { setReviewing(false); }
  }, [reviewing, reviewQueue, reviewIndex, learningQueue, activeCard, t, loadDueCount]);

  const remainingMain = reviewQueue.length > 0 ? reviewQueue.length - reviewIndex : 0;
  const totalDue = remainingMain + learningQueue.length;
  const completed = reviewQueue.length > 0 ? reviewIndex : 0;
  const sideImages = useCardSideImages(activeCard?.id ?? null);
  const initialTotal = totalDue + completed;

  // Realtime: subjects + bundles + due badge re-fetch on ANY table change.
  const live = useLiveData(() => Promise.all([getSubjects(), getBundles(), getDueCount()]), []);
  // Pending deck deletes survive refresh
  const { pending: deckPendingRef, persistPending: persistDeckPending } = usePendingDeletes("openstudy:pendingDeckDeletes");
  useEffect(() => {
    if (deckPendingRef.size === 0) return;
    const ids = [...deckPendingRef];
    const tm = setTimeout(async () => {
      let failed = 0;
      for (const id of ids) {
        try {
          await deleteBundle(id);
        } catch (err) {
          // The optimistic UI already hid the deck, so swallowing this would
          // read as a successful delete until the next refresh brought it back.
          failed++;
          console.error("[decks] Could not delete deck", id, err);
        }
        deckPendingRef.delete(id);
      }
      persistDeckPending(deckPendingRef);
      if (failed) showToast("Failed to delete deck — it will reappear on refresh", "danger");
    }, 600);
    return () => clearTimeout(tm);
  }, [deckPendingRef, persistDeckPending]);
  useEffect(() => {
    if (!live) return;
    const [s, b, dueTotal] = live;
    startTransition(() => {
      setSubjects(s);
      setTopicCounts(Object.fromEntries(s.map((x) => [x.id, x._count.topics])));
      setAllBundles((b as Bundle[]).filter((x) => !deckPendingRef.has(x.id)));
      setDueCount(typeof dueTotal === "number" ? dueTotal : 0);
      setLoaded(true);
    });
  }, [live, deckPendingRef]);

  // Deep link from the command palette: /subjects?subjectId=…[&topicId=…]
  // opens that subject's topic manager, filtered to the topic when one is given.
  // Keyed by the params (not a one-shot boolean): the page stays mounted across
  // same-route navigations, and a second deep link must still open its topic.
  const deepLinkApplied = useRef<string | null>(null);
  useEffect(() => {
    if (subjects.length === 0) return;
    const key = `${subjectParam ?? ""}|${topicParam ?? ""}`;
    if (deepLinkApplied.current === key) return;
    deepLinkApplied.current = key;
    if (!subjectParam && !topicParam) return;
    void (async () => {
      // The topic alone is enough: resolve the subject that owns it.
      let subj = subjectParam ? subjects.find((s) => s.id === subjectParam) : undefined;
      let topicName: string | null = null;
      if (topicParam) {
        const tp = await db.topics.get(topicParam);
        if (tp) {
          topicName = tp.name;
          if (!subj) subj = subjects.find((s) => s.id === tp.subjectId);
        }
      }
      if (!subj) {
        deepLinkApplied.current = null; // unknown/unloaded id — retry on next pass
        return;
      }
      setActiveTab("subjects");
      await openManageTopics(subj.id, subj.name);
      if (topicName) setTopicSearch(topicName);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects, subjectParam, topicParam]);

  // Onboarding deep link: /subjects?new=subject (the hero's primary CTA)
  // opens the create-subject modal straight away. Keyed by the param so a
  // later in-session navigation carrying it again re-opens the modal, while
  // repeated effect passes with the same URL do not.
  const newSubjectApplied = useRef<string | null>(null);
  useEffect(() => {
    if (newSubjectApplied.current === newParam) return;
    newSubjectApplied.current = newParam;
    if (newParam !== "subject") return;
    // Opened across an async boundary like the subjectId/topicId link above:
    // setState stays out of the synchronous effect body.
    void (async () => {
      await Promise.resolve();
      openSubjectModal();
    })();
  }, [newParam, openSubjectModal]);

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        openSubjectModal();
      }
      if (e.key === "Escape") {
        setModalOpen(false);
        setEditSubject(null);
        setManageTopicsFor(null);
        setDeleteTopicId(null);
        setDeleteSubjectId(null);
        setLinkTopicId(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [openSubjectModal]);

  // Anki-style Speed Keybinds for flashcard review
  useEffect(() => {
    if (activeTab !== "study" || !isReviewing) return;

    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;

      if (e.key === " " || e.key === "Space" || e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        setIsFlipped((f) => !f);
        setPickedChoice(null);
      } else if (isFlipped && !reviewing) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < RATING_BUTTONS.length) {
          e.preventDefault();
          handleRate(RATING_BUTTONS[idx].value);
        }
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeTab, isReviewing, isFlipped, reviewing, handleRate, setPickedChoice]);

  const handleCreate = () => {
    if (!name.trim()) return;
    const topicsToCreate = topicsDraftList.length ? topicsDraftList : topicsDraft.split("\n").map(s=>s.trim()).filter(Boolean);
    startTransition(async () => {
      const subject = await createSubject({
        name: name.trim(),
        description: description.trim() || undefined,
        color,
        icon,
      });
      for (const tn of topicsToCreate) { try { await createTopic({ subjectId: subject.id, name: tn }); } catch {} }
      setSubjects((prev) => [
        {
          ...subject,
          _count: {
            topics: 0,
            flashcards: 0,
            studySessions: 0,
            minutes: 0,
            lastStudiedAt: null,
            mastered: 0,
            masteryPct: 0,
          },
        },
        ...prev,
      ]);
      setModalOpen(false);
      setName("");
      setDescription("");
      setIcon("book-open");
      setTopicsDraft("");
      setTopicsDraftList([]);
      // refresh counts
      getSubjects().then(s=>{ setSubjects(s as unknown as Subject[]); setTopicCounts(Object.fromEntries((s as unknown as Subject[]).map(x=>[x.id, x._count.topics]))); });
    });
  };

  const handleDelete = () => {
    if (!deleteSubjectId) return;
    const id = deleteSubjectId;
    startTransition(async () => {
      await deleteSubject(id);
      setSubjects((prev) => prev.filter((s) => s.id !== id));
      setDeleteSubjectId(null);
    });
  };

  const openEditSubject = (subject: Subject) => {
    setEditSubject(subject);
    setEditName(subject.name);
    setEditDescription(subject.description ?? "");
    setEditColor(subject.color || "#8083ff");
    setEditIcon(subject.icon || "book-open");
  };

  const handleEditSave = () => {
    if (!editSubject || !editName.trim()) return;
    startTransition(async () => {
      const desc = editDescription.trim();
      await updateSubject(editSubject.id, { name: editName.trim(), description: desc, color: editColor, icon: editIcon });
      setSubjects((prev) =>
        prev.map((s) =>
          s.id === editSubject.id
            ? { ...s, name: editName.trim(), description: desc || null, color: editColor, icon: editIcon }
            : s
        )
      );
      setEditSubject(null);
    });
  };

  const filteredTopics = managedTopics.filter((t) =>
    !topicSearch.trim() ? true : t.name.toLowerCase().includes(topicSearch.toLowerCase())
  );

  // ─── Deck card actions ────────────────────────────────────────
  const handleDeckEdit = async () => {
    if (!deckEditBundle || !deckEditName.trim()) return;
    try {
      await updateBundle(deckEditBundle.id, {
        name: deckEditName.trim(),
        description: deckEditDesc.trim() || undefined,
        color: deckEditColor,
        topicId: deckEditTopicId || null,
        subjectId: deckEditSubjectId || null,
      });
      setDeckEditBundle(null);
      const fresh = await getBundles();
      setAllBundles(fresh as Bundle[]);
      showToast("Deck updated", "success");
    } catch (e) {
      console.error("Failed to edit deck:", e);
      showToast("Failed to edit deck", "danger");
    }
  };

  const handleDeckDelete = async () => {
    if (!deckDeleteTarget) return;
    const snapshot = deckDeleteTarget;
    setDeckDeleteTarget(null);
    deckPendingRef.add(snapshot.id);
    persistDeckPending(deckPendingRef);
    setAllBundles((prev) => prev.filter((b) => b.id !== snapshot.id));
    showUndo({
      message: `Deck "${snapshot.name}" deleted`,
      duration: 5000,
      undo: async () => {
        deckPendingRef.delete(snapshot.id);
        persistDeckPending(deckPendingRef);
        const fresh = await getBundles();
        setAllBundles((fresh as Bundle[]).filter((b) => !deckPendingRef.has(b.id)));
      },
      onCommit: async () => {
        try {
          await deleteBundle(snapshot.id);
        } catch (e) {
          console.error("Failed to delete deck:", e);
        } finally {
          deckPendingRef.delete(snapshot.id);
          persistDeckPending(deckPendingRef);
        }
      },
    });
  };

  const handleDeckShare = async (bundle: Bundle) => {
    if (deckShareBusy) return;
    setDeckShareBusy(bundle.id);
    try {
      const json = await exportBundle(bundle.id);
      const data = JSON.parse(json) as { name: string; description?: string | null; cards: { front: string; back: string; description?: string | null; tags?: string[]; kind?: string; choices?: string[] }[] };
      if (!data.cards.length) {
        showToast(`"${bundle.name}" has no cards yet — add cards before sharing.`, "warning");
        return;
      }
      const payload = { name: data.name, ...(data.description ? { description: data.description } : {}), cards: data.cards.map((c) => ({ front: c.front, back: c.back, ...(c.description ? { description: c.description } : {}), ...(c.kind && c.kind !== "basic" ? { kind: c.kind as "cloze" | "choice" } : {}), ...(c.choices?.length ? { choices: c.choices } : {}), ...(c.tags?.length ? { tags: c.tags } : {}) })) };
      const hash = encodeShare(payload as Parameters<typeof encodeShare>[0]);
      if (hash.length > SHARE_URL_LIMIT) {
        const blob = new Blob([JSON.stringify({ app: "studymax-share", version: 1, ...payload }, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".studymax-bundle.json";
        a.click();
        URL.revokeObjectURL(a.href);
        showToast("Deck too big for a link — downloaded file instead. Send the file.", "warning");
      } else {
        const url = `${window.location.origin}/share#${hash}`;
        await navigator.clipboard.writeText(url).catch(() => {
          const ta = document.createElement("textarea");
          ta.value = url;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        });
        showToast("Share link copied — works on any device", "success");
      }
    } catch {
      showToast("Could not build share link", "danger");
    } finally {
      setDeckShareBusy(null);
    }
  };

  return (
    <SubjectsPageView ctx={{
      activeCard,
      activeTab,
      allBundles,
      choiceOptions,
      color,
      completed,
      deckColor,
      deckCreateOpen,
      deckDeleteTarget,
      deckDesc,
      deckEditBundle,
      deckEditColor,
      deckEditDesc,
      deckEditName,
      deckEditSubjectId,
      deckEditTopicId,
      deckMergeBundle,
      deckMergeOpen,
      deckName,
      deckSearch,
      deckShareBusy,
      deckSubjectId,
      deckTopicId,
      deleteSubjectId,
      deleteTopicId,
      description,
      dueCount,
      editColor,
      editDescription,
      editIcon,
      editName,
      editSubject,
      editTopicId,
      editTopicName,
      filteredTopics,
      handleAddTopic,
      handleCreate,
      handleCreateBundleFromTopic,
      handleCreateDeck,
      handleDeckDelete,
      handleDeckEdit,
      handleDeckShare,
      handleDelete,
      handleDeleteTopic,
      handleEditSave,
      handleLinkBundle,
      handleRate,
      handleRenameTopic,
      hubData,
      icon,
      importModalOpen,
      initialTotal,
      isFlipped,
      isPending,
      isReviewing,
      learningQueue,
      linkBundleId,
      linkTopicId,
      loaded,
      manageSubjectColor,
      manageSubjectsName,
      manageTopicsFor,
      managedTopics,
      masteryInfoOpen,
      modalOpen,
      name,
      newTopicName,
      openDeckModal,
      openEditSubject,
      openManageTopics,
      openSubjectModal,
      pickedChoice,
      reviewing,
      router,
      setActiveTab,
      setAllBundles,
      setColor,
      setDeckColor,
      setDeckCreateOpen,
      setDeckDeleteTarget,
      setDeckDesc,
      setDeckEditBundle,
      setDeckEditColor,
      setDeckEditDesc,
      setDeckEditName,
      setDeckEditSubjectId,
      setDeckEditTopicId,
      setDeckMergeBundle,
      setDeckMergeOpen,
      setDeckName,
      setDeckSearch,
      setDeckSubjectId,
      setDeckTopicId,
      setDeleteSubjectId,
      setDeleteTopicId,
      setDescription,
      setEditColor,
      setEditDescription,
      setEditIcon,
      setEditName,
      setEditSubject,
      setEditTopicId,
      setEditTopicName,
      setIcon,
      setImportModalOpen,
      setIsFlipped,
      setIsReviewing,
      setLinkBundleId,
      setLinkTopicId,
      setManageTopicsFor,
      setMasteryInfoOpen,
      setModalOpen,
      setName,
      setNewTopicName,
      setPickedChoice,
      setTopicSearch,
      setTopicsDraft,
      setTopicsDraftList,
      sideImages,
      startReview,
      startReviewForBundle,
      subjects,
      t,
      theme,
      topicCounts,
      topicLoaded,
      topicSearch,
      topicStats,
      topicsDraft,
      topicsDraftList,
    }} />
  );
}
