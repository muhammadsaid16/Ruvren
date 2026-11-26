// ─────────────────────────────────────────────────────────────────
// transfer.ts — the transfer domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────

// ─── Import / Export ──────────────────────────────────────────
export type ExportBundle = {
  name: string;
  description?: string | null;
  color?: string;
  cards: {
    front: string;
    back: string;
    description?: string | null;
    frontDescription?: string | null;
    backDescription?: string | null;
    meaning?: string | null;
    example?: string | null;
    type?: string | null;
    kind?: string | null;
    choices?: string[] | null;
  }[];
};

export async function exportBundle(bundleId: string) {
  const bundle = await db.bundles.get(bundleId);
  if (!bundle) throw new Error("Bundle not found");
  const cards = await db.flashcards.where("bundleId").equals(bundleId).toArray();
  const payload: ExportBundle = {
    name: bundle.name,
    description: bundle.description,
    color: bundle.color,
    cards: cards.map((c) => ({
      front: c.front,
      back: c.back,
      // Omit when absent so exports of description-less cards stay byte-identical.
      ...(c.frontDescription ? { frontDescription: c.frontDescription } : {}),
      ...(c.backDescription ? { backDescription: c.backDescription } : {}),
      ...(c.description ? { description: c.description } : {}),
      ...(c.meaning ? { meaning: c.meaning } : {}),
      ...(c.example ? { example: c.example } : {}),
      ...(c.type ? { type: c.type } : {}),
      // Omit basic kind so old exports/imports stay byte-identical.
      ...(cardKind(c) !== "basic" ? { kind: cardKind(c) } : {}),
      ...(cardKind(c) === "choice" && c.choices?.length ? { choices: c.choices } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export async function importBundleCards(
  bundleId: string,
  cards: {
    front?: string;
    back?: string;
    question?: string;
    answer?: string;
    description?: string;
    desc?: string;
    frontDescription?: string;
    backDescription?: string;
    front_description?: string;
    back_description?: string;
    meaning?: string;
    example?: string;
    type?: string;
    tags?: string[];
    kind?: unknown;
    choices?: string[];
  }[]
) {
  if (!Array.isArray(cards) || cards.length === 0) return { count: 0 };
  // Accept both {front,back} (app export) and {question,answer} (external JSON).
  const normalized = cards
    .map((c) => {
      const k = String(c.kind ?? "").toLowerCase();
      return {
        front: String(c.front ?? c.question ?? "").trim(),
        back: String(c.back ?? c.answer ?? "").trim(),
        description: String(c.description ?? c.desc ?? "").trim() || undefined,
        frontDescription: String(c.frontDescription ?? c.front_description ?? "").trim() || undefined,
        backDescription: String(c.backDescription ?? c.back_description ?? c.description ?? c.desc ?? "").trim() || undefined,
        meaning: String(c.meaning ?? "").trim() || undefined,
        example: String(c.example ?? "").trim() || undefined,
        type: String(c.type ?? "").trim() || undefined,
        tags: Array.isArray(c.tags)
          ? c.tags.map((t) => String(t).trim()).filter(Boolean)
          : undefined,
        kind: k === "cloze" ? ("cloze" as const) : k === "choice" ? ("choice" as const) : undefined,
        choices: Array.isArray(c.choices) ? c.choices.map((x) => String(x)) : undefined,
      };
    })
    .filter((c) => c.front && c.back);
  if (normalized.length === 0) return { count: 0 };
  return importCardsIntoBundle(bundleId, normalized);
}

// ─── Markdown export ─────────────────────────────────────────
export async function exportBundleMarkdown(bundleId: string): Promise<string> {
  const bundle = await db.bundles.get(bundleId);
  if (!bundle) throw new Error("Bundle not found");
  const cards = await db.flashcards.where("bundleId").equals(bundleId).toArray();
  cards.sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
  const lines: string[] = [];
  lines.push(`# ${bundle.name}`);
  if (bundle.description) lines.push(`\n> ${bundle.description}`);
  lines.push(`\n_Study source exported from Ruvren. ${cards.length} cards._\n`);
  if (cards.length === 0) {
    lines.push("_No flashcards in this bundle yet._");
  } else {
    cards.forEach((c, i) => {
      lines.push(`## ${i + 1}. ${c.front}`);
      if (c.frontDescription) lines.push(`\n> ${c.frontDescription.replace(/\s*\n+\s*/g, " ")}`);
      if (c.description && !c.backDescription) lines.push(`\n> ${c.description.replace(/\s*\n+\s*/g, " ")}`);
      lines.push(`\n${c.back}\n`);
      if (c.backDescription && c.backDescription !== c.description) lines.push(`\n> ${c.backDescription.replace(/\s*\n+\s*/g, " ")}\n`);
    });
  }
  return lines.join("\n");
}

// ─── Full Data Export / Import ───────────────────────────────
// v2: cards carry full SM-2 scheduling (easeFactor/intervalDays/nextReview/
// reviewCount/isLeech) and the export includes reviewLogs — a v1 backup of a
// spaced-repetition app silently reset every card's schedule and wiped
// streaks/heatmaps/accuracy on restore.
export type FullExport = {
  version: 2;
  exportedAt: string;
  subjects: {
    name: string;
    description?: string | null;
    color: string;
    icon: string;
    topics: {
      name: string;
      description?: string | null;
      order: number;
      notes: { title: string; content: string; isPinned: boolean; tags: string[] }[];
      flashcards: ExportedCard[];
    }[];
  }[];
  bundles: {
    name: string;
    description?: string | null;
    color: string;
    /** v2: re-link the bundle to its topic on import (matched by name). */
    topicName?: string | null;
    subjectName?: string | null;
    flashcards: ExportedCard[];
  }[];
  sessions: {
    title: string;
    durationMin: number;
    notes?: string | null;
    completed: boolean;
    startedAt: string;
    /** v2.1: re-link the session to its subject/topic on import (matched by name). */
    subjectName?: string | null;
    topicName?: string | null;
    endedAt?: string | null;
  }[];
  goals?: {
    title: string;
    description?: string | null;
    horizon: GoalHorizon;
    status: GoalStatus;
    order: number;
    dueDate?: string | null;
    repeat?: GoalRepeat | null;
    /** v2.1: re-link the goal to its subject on import (matched by name). */
    subjectName?: string | null;
    subjectNames?: string[];
    topicName?: string | null;
    color?: string | null;
    completedAt?: string | null;
    milestones: { title: string; done: boolean; order: number }[];
  }[];
  /** v2: raw review logs so streak/heatmap/accuracy survive a restore. */
  reviewLogs?: { flashcardId?: string; cardIndex?: number; reviewedAt: string; quality: number }[];
};

/** Scheduling snapshot attached to every exported card (v2). */
type ExportedCard = {
  front: string;
  back: string;
  difficulty?: number;
  tags: string[];
  description?: string | null;
  // v2 scheduling (omitted by v1 backups → import treats them as absent)
  easeFactor?: number;
  intervalDays?: number;
  nextReview?: string;
  lastReview?: string | null;
  reviewCount?: number;
  consecutiveAgain?: number;
  isLeech?: boolean;
  // v2.2 card kinds (omitted for basic cards → import treats them as basic)
  kind?: CardKind;
  choices?: string[];
};

export async function exportAllData(): Promise<string> {
  const [subjects, bundles, sessions, goals, reviewLogs] = await Promise.all([
    db.subjects.toArray(),
    db.bundles.toArray(),
    db.studySessions.orderBy("startedAt").toArray(),
    db.goals.toArray(),
    db.reviewLogs.toArray(),
  ]);

  // Per-card scheduling snapshot (v2)
  const schedOf = async (c: FlashcardRec): Promise<ExportedCard> => ({
    front: c.front,
    back: c.back,
    difficulty: c.difficulty,
    tags: (await cardTagsInclude(c.id)).map((ct) => ct.tag.name),
    description: c.description ?? null,
    easeFactor: c.easeFactor,
    intervalDays: c.intervalDays,
    nextReview: new Date(c.nextReview).toISOString(),
    lastReview: c.lastReview ? new Date(c.lastReview).toISOString() : null,
    reviewCount: c.reviewCount,
    consecutiveAgain: c.consecutiveAgain,
    isLeech: c.isLeech,
    ...(cardKind(c) !== "basic" ? { kind: cardKind(c) } : {}),
    ...(cardKind(c) === "choice" && c.choices?.length ? { choices: c.choices } : {}),
  });

  // Subject/topic lookup for session attribution (v2.1)
  const subjectsById = new Map(subjects.map((s) => [s.id, s]));
  const topicsById = new Map((await db.topics.toArray()).map((t) => [t.id, t]));
  const sessionEntries: FullExport["sessions"] = sessions.map((s) => ({
    title: s.title,
    durationMin: s.durationMin,
    notes: s.notes,
    completed: s.completed,
    startedAt: new Date(s.startedAt).toISOString(),
    subjectName: s.subjectId ? (subjectsById.get(s.subjectId)?.name ?? null) : null,
    topicName: s.topicId ? (topicsById.get(s.topicId)?.name ?? null) : null,
    endedAt: s.endedAt ? new Date(s.endedAt).toISOString() : null,
  }));

  // Card traversal order (v2.1): topic cards (bundle-owned excluded, matching
  // the subject loop below) then bundle cards. Review logs carry the card's
  // index in this order so import can re-attach them to the re-created cards.
  const cardOrder = new Map<string, number>();
  for (const s of subjects) {
    const topics = await db.topics.where("subjectId").equals(s.id).sortBy("order");
    for (const t of topics) {
      const cards = await db.flashcards.where("topicId").equals(t.id).toArray();
      for (const c of cards) {
        if (c.bundleId) continue;
        if (!cardOrder.has(c.id)) cardOrder.set(c.id, cardOrder.size);
      }
    }
  }
  for (const b of bundles) {
    const cards = await db.flashcards.where("bundleId").equals(b.id).toArray();
    for (const c of cards) {
      if (!cardOrder.has(c.id)) cardOrder.set(c.id, cardOrder.size);
    }
  }
  const orderedLogs = [...reviewLogs].sort((a, b) => {
    const ia = cardOrder.has(a.flashcardId) ? cardOrder.get(a.flashcardId)! : Infinity;
    const ib = cardOrder.has(b.flashcardId) ? cardOrder.get(b.flashcardId)! : Infinity;
    if (ia !== ib) return ia - ib;
    return new Date(a.reviewedAt).getTime() - new Date(b.reviewedAt).getTime();
  });

  const exportData: FullExport = {
    version: 2,
    exportedAt: new Date().toISOString(),
    subjects: [],
    bundles: [],
    sessions: sessionEntries,
    goals: [],
    reviewLogs: orderedLogs.map((r) => ({
      flashcardId: r.flashcardId,
      cardIndex: cardOrder.has(r.flashcardId) ? cardOrder.get(r.flashcardId)! : -1,
      reviewedAt: new Date(r.reviewedAt).toISOString(),
      quality: r.quality,
    })),
  };

  for (const s of subjects) {
    const topics = await db.topics.where("subjectId").equals(s.id).sortBy("order");
    const topicEntries = [];
    for (const t of topics) {
      const notes = await db.notes.where("topicId").equals(t.id).toArray();
      const noteEntries = [];
      for (const n of notes) {
        const tags = (await noteTagsInclude(n.id)).map((nt) => nt.tag.name);
        noteEntries.push({ title: n.title, content: n.content, isPinned: n.isPinned, tags });
      }
      const cards = await db.flashcards.where("topicId").equals(t.id).toArray();
      const cardEntries: ExportedCard[] = [];
      for (const c of cards) {
        // Cards owned by a bundle are exported WITH their bundle below —
        // exporting them here too duplicated them on import.
        if (c.bundleId) continue;
        cardEntries.push(await schedOf(c));
      }
      topicEntries.push({
        name: t.name,
        description: t.description,
        order: t.order,
        notes: noteEntries,
        flashcards: cardEntries,
      });
    }
    exportData.subjects.push({
      name: s.name,
      description: s.description,
      color: s.color,
      icon: s.icon,
      topics: topicEntries,
    });
  }

  for (const b of bundles) {
    const cards = await db.flashcards.where("bundleId").equals(b.id).toArray();
    const cardEntries: ExportedCard[] = [];
    for (const c of cards) {
      cardEntries.push(await schedOf(c));
    }
    // Topic context for re-linking on import (v2)
    const bTopic = b.topicId ? await db.topics.get(b.topicId) : undefined;
    const bSubject = bTopic?.subjectId ? await db.subjects.get(bTopic.subjectId) : undefined;
    exportData.bundles.push({
      name: b.name,
      description: b.description,
      color: b.color,
      topicName: bTopic?.name ?? null,
      subjectName: bSubject?.name ?? null,
      flashcards: cardEntries,
    });
  }

  for (const g of goals) {
    const ms = await db.milestones.where("goalId").equals(g.id).sortBy("order");
    const gSubjectIds = g.subjectIds && g.subjectIds.length > 0
      ? g.subjectIds
      : (g.subjectId ? [g.subjectId] : []);
    const subjectNames = gSubjectIds.map((sid) => subjectsById.get(sid)?.name).filter((n): n is string => Boolean(n));

    exportData.goals!.push({
      title: g.title,
      description: g.description,
      horizon: g.horizon,
      status: g.status,
      order: g.order,
      dueDate: g.dueDate ? new Date(g.dueDate).toISOString() : null,
      repeat: g.repeat ?? null,
      subjectName: subjectNames[0] ?? null,
      subjectNames,
      topicName: g.topicId ? (topicsById.get(g.topicId)?.name ?? null) : null,
      color: g.color,
      completedAt: g.completedAt ? new Date(g.completedAt).toISOString() : null,
      milestones: ms.map((m) => ({ title: m.title, done: m.done, order: m.order })),
    });
  }

  return JSON.stringify(exportData, null, 2);
}

export async function importAllData(json: string): Promise<{ imported: string }> {
  const data = JSON.parse(json) as FullExport;
  if (!data.version || !data.subjects) throw new Error("Invalid backup file");
  // v1 (scheduling-free) and v2 (full SM-2 + review logs) are both accepted;
  // anything newer is rejected — importing a future v3 with v2 rules would
  // silently drop fields the user expects to survive.
  if (data.version > 2) {
    throw new Error(
      `Backup version ${data.version} is newer than this app supports (v2). Update the app first.`
    );
  }

  let imported = "";

  // Card ids in export traversal order (subjects' topics, then bundles) —
  // review logs carry cardIndex into this order for re-attachment below.
  const importedCardIds: string[] = [];

  // NOTE: not wrapped in db.transaction() — the import path re-enters the
  // same IndexedDB tables through many small awaited helpers and Dexie
  // disallows awaiting non-Dexie promises inside a transaction. A mid-import
  // failure therefore leaves a partial import; the caller surfaces the error
  // and can delete duplicates manually (each import re-runs with fresh ids).
  // Import subjects → topics → notes + flashcards
  for (const s of data.subjects) {
    const subject = await createSubject({
      name: s.name,
      description: s.description ?? undefined,
      color: s.color,
      icon: s.icon,
    });
    imported += `subject "${s.name}" `;
    for (const t of s.topics) {
      const topic = await createTopic({
        subjectId: subject.id,
        name: t.name,
        description: t.description ?? undefined,
        order: t.order,
      });
      for (const n of t.notes) {
        await createNote({
          topicId: topic.id,
          title: n.title,
          content: n.content,
          isPinned: n.isPinned,
          tags: n.tags,
        });
      }
      for (const c of t.flashcards) {
        const card = await createFlashcard({
          topicId: topic.id,
          subjectId: subject.id,
          front: c.front,
          back: c.back,
          // AGAIN reviews store difficulty 0, which createFlashcard rejects
          // (min 1) — clamp so reviewed cards survive a round-trip.
          difficulty:
            c.difficulty !== undefined
              ? Math.min(5, Math.max(1, c.difficulty))
              : undefined,
          description: c.description ?? undefined,
          // v2.2 kinds — validated inside createFlashcard for topic cards;
          // invalid specs throw here (full-backup path is strict, unlike
          // the lenient bundle-batch path).
          kind: c.kind,
          choices: c.choices,
        });
        if (c.tags.length) await setCardTags(card.id, c.tags);
        // v2: restore SM-2 scheduling (v1 backups have no scheduling fields —
        // those cards legitimately import as new).
        if (data.version >= 2) {
          await db.flashcards.update(card.id, {
            ...(c.easeFactor !== undefined ? { easeFactor: c.easeFactor } : {}),
            ...(c.intervalDays !== undefined ? { intervalDays: c.intervalDays } : {}),
            ...(c.nextReview ? { nextReview: new Date(c.nextReview) } : {}),
            ...(c.lastReview ? { lastReview: new Date(c.lastReview) } : {}),
            ...(c.reviewCount !== undefined ? { reviewCount: c.reviewCount } : {}),
            ...(c.consecutiveAgain !== undefined ? { consecutiveAgain: c.consecutiveAgain } : {}),
            ...(c.isLeech !== undefined ? { isLeech: c.isLeech } : {}),
          });
        }
        importedCardIds.push(card.id);
      }
    }
  }

  // Import bundles → flashcards. v2 restores the topic link (matched by
  // subject+topic name) so topic-owned bundles come back topic-owned.
  for (const b of data.bundles) {
    let topicId: string | null = null;
    let subjectId: string | null = null;
    if (b.topicName) {
      // No `name` index on topics (subjects and tags have one), so this scans.
      // `where("name")` threw a SchemaError here and aborted the restore of
      // any backup containing topic-owned bundles.
      const topics = (await db.topics.toArray()).filter((t) => t.name === b.topicName);
      let match: TopicRec | undefined;
      if (b.subjectName) {
        const subj = await db.subjects.where("name").equals(b.subjectName).first();
        if (subj) match = topics.find((t) => t.subjectId === subj.id);
      }
      // fallback: most recently created topic with that name
      if (!match) match = topics[topics.length - 1];
      if (match) {
        topicId = match.id;
        subjectId = match.subjectId;
      }
    }
    const bundle = await createBundle({
      name: b.name,
      description: b.description ?? undefined,
      color: b.color,
      topicId,
      subjectId,
    });
    imported += `bundle "${b.name}" `;
    for (const c of b.flashcards) {
      const card = await createBundleFlashcard({
        bundleId: bundle.id,
        front: c.front,
        back: c.back,
        description: c.description ?? undefined,
        kind: c.kind,
        choices: c.choices,
      });
      if (c.tags.length) await setCardTags(card.id, c.tags);
      if (data.version >= 2) {
        await db.flashcards.update(card.id, {
          ...(c.easeFactor !== undefined ? { easeFactor: c.easeFactor } : {}),
          ...(c.intervalDays !== undefined ? { intervalDays: c.intervalDays } : {}),
          ...(c.nextReview ? { nextReview: new Date(c.nextReview) } : {}),
          ...(c.lastReview ? { lastReview: new Date(c.lastReview) } : {}),
          ...(c.reviewCount !== undefined ? { reviewCount: c.reviewCount } : {}),
          ...(c.consecutiveAgain !== undefined ? { consecutiveAgain: c.consecutiveAgain } : {}),
          ...(c.isLeech !== undefined ? { isLeech: c.isLeech } : {}),
          updatedAt: new Date(),
        });
      }
      importedCardIds.push(card.id);
    }
  }

  // Import sessions (v2.1 re-links subject/topic by name; ids are fresh)
  for (const s of data.sessions) {
    let subjectId: string | null = null;
    let topicId: string | null = null;
    if (s.subjectName) {
      const subj = await db.subjects.where("name").equals(s.subjectName).first();
      if (subj) {
        subjectId = subj.id;
        if (s.topicName) {
          const topic = await db.topics.where("subjectId").equals(subj.id).filter((t) => t.name === s.topicName).first();
          if (topic) topicId = topic.id;
        }
      }
    }
    const startedAt = new Date(s.startedAt);
    await db.studySessions.add({
      id: uid(),
      subjectId,
      topicId,
      title: s.title,
      durationMin: s.durationMin,
      notes: s.notes ?? null,
      completed: s.completed,
      startedAt,
      // Derive a missing endedAt from start + duration — stamping `now` would
      // teleport every historical session's end to import time and distort
      // any duration/end-based chart.
      endedAt: s.endedAt ? new Date(s.endedAt) : new Date(startedAt.getTime() + s.durationMin * 60_000),
    });
  }
  imported += `${data.sessions.length} sessions`;

  // Import goals → milestones (optional field — old backups still work)
  if (data.goals) {
    for (const g of data.goals) {
      const subjectNames = g.subjectNames && g.subjectNames.length > 0
        ? g.subjectNames
        : (g.subjectName ? [g.subjectName] : []);
      const goalSubjectIds: string[] = [];
      for (const sName of subjectNames) {
        const subj = await db.subjects.where("name").equals(sName).first();
        if (subj && !goalSubjectIds.includes(subj.id)) goalSubjectIds.push(subj.id);
      }
      let goalTopicId: string | null = null;
      if (g.topicName && goalSubjectIds.length > 0) {
        const tp = await db.topics.where("subjectId").anyOf(goalSubjectIds).and((t) => t.name === g.topicName).first();
        if (tp) goalTopicId = tp.id;
      }
      const goal = await createGoal({
        title: g.title,
        description: g.description ?? undefined,
        horizon: g.horizon,
        dueDate: g.dueDate ? new Date(g.dueDate) : null,
        repeat: g.repeat ?? null,
        subjectId: goalSubjectIds[0] ?? null,
        subjectIds: goalSubjectIds,
        topicId: goalTopicId,
        color: g.color ?? null,
      });
      if (g.status === "done" && g.repeat) {
        // Bypass moveGoal's repeat-reschedule branch — a restore must land
        // in Done, not bounce back to the backlog with a new due date.
        await db.goals.update(goal.id, {
          status: "done",
          order: g.order,
          completedAt: g.completedAt ? new Date(g.completedAt) : new Date(),
          updatedAt: new Date(),
        });
      } else {
        await moveGoal(goal.id, g.status, g.order);
        if (g.status === "done" && g.completedAt) {
          await db.goals.update(goal.id, { completedAt: new Date(g.completedAt) });
        }
      }
      for (const m of g.milestones ?? []) {
        const ms = await createMilestone(goal.id, m.title);
        if (m.done) await toggleMilestone(ms.id, true);
      }
    }
    imported += ` ${data.goals.length} goals`;
  }

  // v2: restore review logs. Card ids are fresh (import re-creates everything),
  // so logs are re-attached to the imported cards by cardIndex — the export's
  // cards (subjects' then bundles') walk the same order as importedCardIds
  // above. Logs without a usable index (v1/v2.0 files, or cards not in this
  // file) are still imported as unattached history rows so streak/heatmap
  // counts survive.
  if (data.reviewLogs?.length) {
    const logs: ReviewLogRec[] = data.reviewLogs.map((r) => ({
      id: uid(),
      flashcardId:
        r.cardIndex !== undefined && r.cardIndex >= 0 && r.cardIndex < importedCardIds.length
          ? importedCardIds[r.cardIndex]
          : "imported",
      quality: r.quality,
      reviewedAt: new Date(r.reviewedAt),
    }));
    await db.reviewLogs.bulkAdd(logs);
    imported += ` ${logs.length} review logs`;
  }

  return { imported };
}

// ─── Bulk import (NotebookLM / any LLM → flashcards) ─────────────
import { cardKind, cardTagsInclude, cleanChoices, db, isCloze, noteTagsInclude, toMs, uid } from "./_shared";
import type { CardKind, FlashcardRec, GoalHorizon, GoalRepeat, GoalStatus, ReviewLogRec, TopicRec } from "./_shared";
import { createBundle, createBundleFlashcard, importCardsIntoBundle } from "./bundles";
import { createFlashcard, setCardTags } from "./flashcards";
import { createGoal, createMilestone, moveGoal, toggleMilestone } from "./goals";
import { createNote } from "./notes";
import { createSubject } from "./subjects";
import { createTopic } from "./topics";
import { parseAiCardsInput, AiCardInput } from "@/lib/ai-import";

export async function bulkCreateFlashcards(
  bundleId: string,
  cardsJson: string
): Promise<{ ok: boolean; created: number; error?: string }> {
  let parsed: AiCardInput[];
  try {
    parsed = parseAiCardsInput(cardsJson);
  } catch (e) {
    const code = e instanceof Error ? e.message : "UNKNOWN";
    return {
      ok: false,
      created: 0,
      error:
        code === "EMPTY_INPUT" ? "Paste some JSON first." :
        code === "INVALID_JSON" ? "That isn't valid JSON. Strip any markdown fences and try again." :
        code === "SHAPE_MISMATCH" ? "JSON shape is wrong — expected an array of {front, back} objects, or { cards: [...] }." :
        "Failed to parse input.",
    };
  }
  const bundle = await db.bundles.get(bundleId);
  if (!bundle) return { ok: false, created: 0, error: "Bundle not found." };

  const now = new Date();
  const rows = parsed.map((c) => {
    // Lenient kind restore (same rule as CSV/batch import): an invalid
    // kind spec becomes a basic card rather than failing the batch.
    let kind: CardKind = c.kind === "cloze" || c.kind === "choice" ? c.kind : "basic";
    const choices = cleanChoices(c.choices ?? []);
    if (kind === "cloze" && !isCloze(c.front)) kind = "basic";
    if (kind === "choice" && choices.length < 2) kind = "basic";
    return {
      id: uid(),
      topicId: null,
      subjectId: null,
      bundleId,
      front: c.front,
      back: c.back,
      frontDescription: c.frontDescription ?? null,
      backDescription: c.backDescription ?? c.description ?? null,
      description: c.description ?? c.backDescription ?? null,
      meaning: c.meaning ?? null,
      example: c.example ?? null,
      type: c.type ?? null,
      difficulty: c.difficulty ?? 1,
      kind,
      choices: kind === "choice" ? choices : null,
    easeFactor: 2.5,
    intervalDays: 0,
    nextReview: now,
    lastReview: null,
    reviewCount: 0,
    consecutiveAgain: 0,
    isLeech: false,
    createdAt: now,
    updatedAt: now,
    };
  });
  await db.flashcards.bulkAdd(rows);
  return { ok: true, created: rows.length };
}

/** Bulk import cards into a bundle, from a note's text. Verifies note + bundle exist. */
export async function bulkCreateFlashcardsFromNote(
  noteId: string,
  bundleId: string,
  cardsJson: string
): Promise<{ ok: boolean; created: number; error?: string }> {
  const note = await db.notes.get(noteId);
  if (!note) return { ok: false, created: 0, error: "Note not found." };
  return bulkCreateFlashcards(bundleId, cardsJson);
}

