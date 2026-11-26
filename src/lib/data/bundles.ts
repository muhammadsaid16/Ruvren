// ─────────────────────────────────────────────────────────────────
// bundles.ts — the bundles domain of the data layer.
// Split out of the former single src/app/actions.ts.
// ─────────────────────────────────────────────────────────────────
import { bundleCardSchema, bundleSchema, cardTagsInclude, cleanChoices, cleanDistractors, db, deleteMatching, deleteWithTombstones, extractClozeAnswers, getChoiceOptions, importBatchSchema, isCloze, toMs, topicInclude, uid, unmaskCloze, upsertTag } from "./_shared";
import type { BundleRec, CardKind, FlashcardRec } from "./_shared";
import { setCardTags } from "./flashcards";

// ─── Bundles (Flashcard Decks) ─────────────────────────────────
export async function getBundles() {
  const all = await db.bundles.orderBy("createdAt").reverse().toArray();
  return Promise.all(
    all.map(async (b) => {
      const topic = b.topicId ? await topicInclude(b.topicId) : null;
      // topicInclude returns { id, name, subject } — attach for badges
      return {
        ...b,
        topic,
        _count: { flashcards: await db.flashcards.where("bundleId").equals(b.id).count() },
      };
    })
  );
}

export async function createBundle(data: { name: string; description?: string; color?: string; topicId?: string | null; subjectId?: string | null }) {
  const parsed = bundleSchema.parse(data);
  // If topicId supplied without subjectId, denormalize from topic
  let subjectId = parsed.subjectId ?? null;
  if (parsed.topicId && !subjectId) {
    const topic = await db.topics.get(parsed.topicId);
    subjectId = topic?.subjectId ?? null;
  }
  const now = new Date();
  const bundle: BundleRec = { id: uid(), name: parsed.name, description: parsed.description ?? null, color: parsed.color, topicId: parsed.topicId ?? null, subjectId, createdAt: now, updatedAt: now };
  await db.bundles.add(bundle);
  return bundle;
}

export async function updateBundle(id: string, data: { name?: string; description?: string; color?: string; topicId?: string | null; subjectId?: string | null }) {
  const parsed = bundleSchema.partial().parse(data);
  // Keep subjectId in sync if topicId changes
  if (parsed.topicId !== undefined && parsed.subjectId === undefined) {
    if (parsed.topicId) {
      const topic = await db.topics.get(parsed.topicId);
      (parsed as Record<string, unknown>).subjectId = topic?.subjectId ?? null;
    } else {
      (parsed as Record<string, unknown>).subjectId = null;
    }
  }
  await db.bundles.update(id, { ...parsed, updatedAt: new Date() });
  if (parsed.topicId !== undefined) {
    const updatedBundle = await db.bundles.get(id);
    const cards = await db.flashcards.where("bundleId").equals(id).toArray();
    for (const c of cards) {
      await db.flashcards.update(c.id, {
        topicId: updatedBundle?.topicId ?? null,
        subjectId: updatedBundle?.subjectId ?? null,
        updatedAt: new Date(),
      });
    }
  }
  return db.bundles.get(id);
}

export async function getBundlesByTopic(topicId: string) {
  const all = await db.bundles.where("topicId").equals(topicId).toArray();
  all.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  return Promise.all(
    all.map(async (b) => ({
      ...b,
      topic: await topicInclude(b.topicId),
      _count: { flashcards: await db.flashcards.where("bundleId").equals(b.id).count() },
    }))
  );
}

export async function createBundleFromTopic(topicId: string, overrides?: { name?: string; color?: string; description?: string }) {
  const topic = await db.topics.get(topicId);
  if (!topic) throw new Error("Topic not found");
  const subject = topic.subjectId ? await db.subjects.get(topic.subjectId) : undefined;
  const name = overrides?.name?.trim() || topic.name;
  const color = overrides?.color || subject?.color || "#DFE104";
  const now = new Date();
  const bundle: BundleRec = {
    id: uid(),
    name,
    description: overrides?.description ?? null,
    color,
    topicId,
    subjectId: topic.subjectId,
    createdAt: now,
    updatedAt: now,
  };
  await db.bundles.add(bundle);
  return { ...bundle, topic: await topicInclude(topicId), _count: { flashcards: 0 } };
}

export async function linkBundleToTopic(bundleId: string, topicId: string | null) {
  const bundle = await db.bundles.get(bundleId);
  if (!bundle) throw new Error("Bundle not found");
  let subjectId: string | null = null;
  if (topicId) {
    const topic = await db.topics.get(topicId);
    if (!topic) throw new Error("Topic not found");
    subjectId = topic.subjectId;
  }
  await db.bundles.update(bundleId, { topicId, subjectId, updatedAt: new Date() });
  // Sync all cards in this bundle to the bundle's topicId and subjectId
  const cards = await db.flashcards.where("bundleId").equals(bundleId).toArray();
  for (const c of cards) {
    await db.flashcards.update(c.id, { topicId, subjectId, updatedAt: new Date() });
  }
  const updated = await db.bundles.get(bundleId);
  if (!updated) return null;
  return { ...updated, topic: updated.topicId ? await topicInclude(updated.topicId) : null, _count: { flashcards: await db.flashcards.where("bundleId").equals(bundleId).count() } };
}

export async function deleteBundle(id: string) {
  // Delete the bundle's flashcards first (and their tags/logs/images),
  // then the bundle itself — matches "DELETE & ALL ITS FLASHCARDS".
  const cardIds = (await db.flashcards.where("bundleId").equals(id).primaryKeys()) as string[];
  if (cardIds.length > 0) {
    await deleteMatching("cardTags", db.cardTags.where("cardId").anyOf(cardIds));
    await deleteMatching("reviewLogs", db.reviewLogs.where("flashcardId").anyOf(cardIds));
    await deleteMatching("cardImages", db.cardImages.where("cardId").anyOf(cardIds));
    await deleteWithTombstones("flashcards", cardIds);
  }
  const bundle = await db.bundles.get(id);
  if (bundle) await deleteWithTombstones("bundles", [id]);
  return bundle;
}

export async function getBundleCards(bundleId: string) {
  const cards = await db.flashcards.where("bundleId").equals(bundleId).toArray();
  cards.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
  return Promise.all(
    cards.map(async (c) => ({
      ...c,
      topic: await topicInclude(c.topicId),
      tags: await cardTagsInclude(c.id),
    }))
  );
}

// ─── Bundle Flashcard Creation ────────────────────────────────
export async function createBundleFlashcard(data: {
  bundleId: string;
  front: string;
  back: string;
  frontDescription?: string | null;
  backDescription?: string | null;
  description?: string | null;
  meaning?: string | null;
  example?: string | null;
  type?: string | null;
  tags?: string[];
  kind?: CardKind;
  choices?: string[];
}) {
  // If kind is cloze and back was omitted, auto-derive from cloze blanks or unmasked front
  if (data.kind === "cloze" && (!data.back || !data.back.trim()) && data.front) {
    const blanks = extractClozeAnswers(data.front);
    data.back = blanks.length > 0 ? blanks.join(", ") : unmaskCloze(data.front);
  }
  // If kind is choice and back was omitted, default to first choice
  if (data.kind === "choice" && (!data.back || !data.back.trim()) && data.choices?.length) {
    const cleaned = cleanChoices(data.choices);
    if (cleaned.length > 0) data.back = cleaned[0];
  }
  const parsed = bundleCardSchema.parse(data);
  const { tags, ...rest } = parsed;
  const kind = parsed.kind ?? "basic";
  const distractors = kind === "choice" ? cleanDistractors(parsed.choices ?? [], parsed.back) : [];
  const totalChoiceOptions = kind === "choice" ? getChoiceOptions(parsed.back, parsed.choices ?? []) : [];
  if (kind === "cloze" && !isCloze(parsed.front)) {
    throw new Error("Cloze cards need at least one {{blank}} in the question.");
  }
  if (kind === "choice" && totalChoiceOptions.length < 2) {
    throw new Error("Choice cards need at least 2 options.");
  }
  const now = new Date();
  // If bundle is topic-linked, propagate topicId/subjectId onto the card
  const bundle = await db.bundles.get(rest.bundleId);
  const topicId = bundle?.topicId ?? null;
  const subjectId = bundle?.subjectId ?? null;
  const card: FlashcardRec = {
    id: uid(),
    topicId,
    subjectId,
    bundleId: rest.bundleId,
    front: rest.front,
    back: rest.back,
    frontDescription: rest.frontDescription ?? null,
    backDescription: rest.backDescription ?? rest.description ?? null,
    description: rest.description ?? rest.backDescription ?? null,
    meaning: rest.meaning ?? null,
    example: rest.example ?? null,
    type: rest.type ?? null,
    difficulty: 1,
    kind,
    choices: kind === "choice" ? distractors : null,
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
  await db.flashcards.add(card);
  if (tags?.length) await setCardTags(card.id, tags);
  return card;
}

// ─── Import a batch of cards (parsed from CSV/Anki/JSON) ──────
export async function importCardsIntoBundle(
  bundleId: string,
  cards: { front: string; back: string; tags?: string[]; description?: string; frontDescription?: string; backDescription?: string; meaning?: string; example?: string; type?: string; kind?: CardKind; choices?: string[] }[]
) {
  const parsed = importBatchSchema.parse(
    (cards ?? []).map((c) => ({
      front: c.front,
      back: c.back,
      tags: c.tags,
      description: c.description,
      frontDescription: c.frontDescription,
      backDescription: c.backDescription ?? c.description,
      meaning: c.meaning,
      example: c.example,
      type: c.type,
    }))
  );

  const now = new Date();
  const bundle = await db.bundles.get(bundleId);
  const topicId = bundle?.topicId ?? null;
  const subjectId = bundle?.subjectId ?? null;
  const newCards: FlashcardRec[] = parsed.map((c, i) => {
    // Lenient kind restore: imports never fail the batch — an invalid
    // kind spec just becomes a basic card.
    const raw = cards[i] as { kind?: CardKind; choices?: string[] };
    let kind: CardKind = raw.kind === "cloze" || raw.kind === "choice" ? raw.kind : "basic";
    const choices = cleanChoices(raw.choices ?? []);
    if (kind === "cloze" && !isCloze(c.front)) kind = "basic";
    if (kind === "choice" && choices.length < 2) kind = "basic";
    return {
      id: uid(),
      topicId,
      subjectId,
      bundleId,
      front: c.front,
      back: c.back,
      frontDescription: c.frontDescription ?? null,
      backDescription: c.backDescription ?? c.description ?? null,
      description: c.description ?? c.backDescription ?? null,
      meaning: c.meaning ?? null,
      example: c.example ?? null,
      type: c.type ?? null,
      difficulty: 1,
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

  await db.transaction("rw", [db.flashcards, db.cardTags, db.tags], async () => {
    await db.flashcards.bulkAdd(newCards);

    // Tag links
    const links: { cardId: string; tagId: string }[] = [];
    for (let i = 0; i < parsed.length; i++) {
      for (const name of parsed[i].tags ?? []) {
        const tag = await upsertTag(name);
        links.push({ cardId: newCards[i].id, tagId: tag.id });
      }
    }
    if (links.length) await db.cardTags.bulkAdd(links);
  });

  return { count: parsed.length };
}

// ─── Edit bundle from flashcards page ────────────────────────
export async function editBundleFromFlashcards(
  id: string,
  data: { name?: string; description?: string; color?: string }
) {
  const parsed = bundleSchema.partial().parse(data);
  await db.bundles.update(id, { ...parsed, updatedAt: new Date() });
  return db.bundles.get(id);
}

// ─── Batch Card Operations ──────────────────────────────────
export async function batchDeleteCards(ids: string[]) {
  if (!ids.length) return { count: 0 };
  await deleteMatching("cardTags", db.cardTags.where("cardId").anyOf(ids));
  await deleteMatching("reviewLogs", db.reviewLogs.where("flashcardId").anyOf(ids));
  await deleteMatching("cardImages", db.cardImages.where("cardId").anyOf(ids));
  await deleteWithTombstones("flashcards", ids);
  return { count: ids.length };
}

export async function batchTagCards(ids: string[], tagNames: string[]) {
  if (!ids.length || !tagNames.length) return { count: 0 };
  const links: { cardId: string; tagId: string }[] = [];
  for (const cardId of ids) {
    for (const name of tagNames) {
      const tag = await upsertTag(name);
      links.push({ cardId, tagId: tag.id });
    }
  }
  // Skip links that already exist
  const newLinks: { cardId: string; tagId: string }[] = [];
  for (const l of links) {
    const exists = await db.cardTags.get([l.cardId, l.tagId]);
    if (!exists) newLinks.push(l);
  }
  if (newLinks.length) await db.cardTags.bulkAdd(newLinks);
  return { count: ids.length };
}

export async function batchMoveCards(ids: string[], targetBundleId: string | null) {
  if (!ids.length) return { count: 0 };
  // Cards carry their bundle's topicId/subjectId (see createBundleFlashcard),
  // so moving must propagate the target bundle's linkage — otherwise the card
  // keeps its old topic and shows up under both the old topic and the new bundle.
  const target = targetBundleId ? await db.bundles.get(targetBundleId) : null;
  for (const id of ids) {
    await db.flashcards.update(id, {
      bundleId: targetBundleId,
      ...(target ? { topicId: target.topicId, subjectId: target.subjectId } : {}),
      updatedAt: new Date(),
    });
  }
  return { count: ids.length };
}

// ─── Merge Decks ────────────────────────────────────────────
export interface MergeBundlesOptions {
  sourceBundleId: string;
  targetMode: "existing" | "new";
  targetBundleId?: string;
  secondSourceBundleId?: string;
  newBundle?: {
    name: string;
    description?: string;
    color?: string;
    topicId?: string | null;
    subjectId?: string | null;
  };
  deleteSourceAfterMerge?: boolean;
  skipDuplicates?: boolean;
  cardAction?: "move" | "copy";
}

export interface MergeBundlesResult {
  targetBundleId: string;
  targetBundleName: string;
  movedCardsCount: number;
  skippedDuplicatesCount: number;
  totalCardsInTarget: number;
  deletedSourceBundles: string[];
}

export async function mergeBundles(options: MergeBundlesOptions): Promise<MergeBundlesResult> {
  const {
    sourceBundleId,
    targetMode,
    targetBundleId,
    secondSourceBundleId,
    newBundle: newBundleData,
    deleteSourceAfterMerge = false,
    skipDuplicates = true,
    cardAction = "move",
  } = options;

  let finalTargetBundleId: string;
  let finalTargetBundleName: string;
  const sourceIdsToProcess: string[] = [];
  const sourceIdsToDelete: string[] = [];

  if (targetMode === "new") {
    if (!newBundleData || !newBundleData.name.trim()) {
      throw new Error("New deck name is required");
    }
    const deckA = await db.bundles.get(sourceBundleId);
    if (!deckA) throw new Error("Source deck not found");

    const deckBId = secondSourceBundleId || targetBundleId;
    if (!deckBId || deckBId === sourceBundleId) {
      throw new Error("Must select two distinct decks to merge");
    }
    const deckB = await db.bundles.get(deckBId);
    if (!deckB) throw new Error("Second source deck not found");

    // Create the new bundle
    const created = await createBundle({
      name: newBundleData.name.trim(),
      description: newBundleData.description?.trim() || undefined,
      color: newBundleData.color || deckA.color,
      topicId: newBundleData.topicId !== undefined ? newBundleData.topicId : deckA.topicId,
      subjectId: newBundleData.subjectId !== undefined ? newBundleData.subjectId : deckA.subjectId,
    });
    finalTargetBundleId = created.id;
    finalTargetBundleName = created.name;

    sourceIdsToProcess.push(sourceBundleId, deckBId);
    if (deleteSourceAfterMerge) {
      sourceIdsToDelete.push(sourceBundleId, deckBId);
    }
  } else {
    // targetMode === "existing"
    if (!targetBundleId || targetBundleId === sourceBundleId) {
      throw new Error("Target deck must be different from source deck");
    }
    const targetBundle = await db.bundles.get(targetBundleId);
    if (!targetBundle) throw new Error("Target deck not found");
    const sourceBundle = await db.bundles.get(sourceBundleId);
    if (!sourceBundle) throw new Error("Source deck not found");

    finalTargetBundleId = targetBundle.id;
    finalTargetBundleName = targetBundle.name;

    sourceIdsToProcess.push(sourceBundleId);
    if (deleteSourceAfterMerge) {
      sourceIdsToDelete.push(sourceBundleId);
    }
  }

  const targetBundle = await db.bundles.get(finalTargetBundleId);
  if (!targetBundle) throw new Error("Target deck not found");

  // Get existing cards in target bundle (to detect duplicates)
  const existingTargetCards = await db.flashcards.where("bundleId").equals(finalTargetBundleId).toArray();
  const seenFronts = new Set<string>(
    existingTargetCards.map((c) => c.front.trim().toLowerCase())
  );

  let movedCardsCount = 0;
  let skippedDuplicatesCount = 0;

  for (const srcId of sourceIdsToProcess) {
    const srcCards = await db.flashcards.where("bundleId").equals(srcId).toArray();
    for (const card of srcCards) {
      const normalizedFront = card.front.trim().toLowerCase();
      if (skipDuplicates && seenFronts.has(normalizedFront)) {
        skippedDuplicatesCount++;
        continue;
      }

      seenFronts.add(normalizedFront);
      if (cardAction === "copy") {
        const now = new Date();
        const newCardId = uid();
        const clonedCard: FlashcardRec = {
          ...card,
          id: newCardId,
          bundleId: finalTargetBundleId,
          topicId: targetBundle.topicId ?? null,
          subjectId: targetBundle.subjectId ?? null,
          updatedAt: now,
        };
        delete clonedCard.rev;
        delete clonedCard.lastDeviceId;
        await db.flashcards.add(clonedCard);

        const tagLinks = await db.cardTags.where("cardId").equals(card.id).toArray();
        for (const link of tagLinks) {
          await db.cardTags.add({ cardId: newCardId, tagId: link.tagId });
        }

        const images = await db.cardImages.where("cardId").equals(card.id).toArray();
        for (const img of images) {
          const clonedImg = {
            ...img,
            id: uid(),
            cardId: newCardId,
            createdAt: now,
          };
          delete clonedImg.rev;
          delete clonedImg.lastDeviceId;
          await db.cardImages.add(clonedImg);
        }
      } else {
        await db.flashcards.update(card.id, {
          bundleId: finalTargetBundleId,
          topicId: targetBundle.topicId ?? null,
          subjectId: targetBundle.subjectId ?? null,
          updatedAt: new Date(),
        });
      }
      movedCardsCount++;
    }
  }

  // If deleteSourceAfterMerge is true, delete the source bundles
  const deletedBundles: string[] = [];
  if (deleteSourceAfterMerge) {
    for (const delId of sourceIdsToDelete) {
      await deleteBundle(delId);
      deletedBundles.push(delId);
    }
  }

  const totalCardsInTarget = await db.flashcards.where("bundleId").equals(finalTargetBundleId).count();

  return {
    targetBundleId: finalTargetBundleId,
    targetBundleName: finalTargetBundleName,
    movedCardsCount,
    skippedDuplicatesCount,
    totalCardsInTarget,
    deletedSourceBundles: deletedBundles,
  };
}

