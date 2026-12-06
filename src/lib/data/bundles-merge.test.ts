import { describe, it, expect, beforeEach } from "vitest";
import { db } from "@/lib/db";
import {
  createBundle,
  createBundleFlashcard,
  getBundleCards,
  mergeBundles,
} from "@/app/actions";

describe("mergeBundles", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("merges source deck into existing target deck and keeps source deck when deleteSourceAfterMerge is false", async () => {
    const deckA = await createBundle({ name: "Deck A", color: "#ff0000" });
    const deckB = await createBundle({ name: "Deck B", color: "#00ff00" });

    await createBundleFlashcard({ bundleId: deckA.id, front: "Q1", back: "A1" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "Q2", back: "A2" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "Q3", back: "A3" });

    const result = await mergeBundles({
      sourceBundleId: deckB.id,
      targetMode: "existing",
      targetBundleId: deckA.id,
      deleteSourceAfterMerge: false,
      skipDuplicates: true,
    });

    expect(result.movedCardsCount).toBe(2);
    expect(result.skippedDuplicatesCount).toBe(0);
    expect(result.totalCardsInTarget).toBe(3);
    expect(result.deletedSourceBundles).toEqual([]);

    const cardsInA = await getBundleCards(deckA.id);
    expect(cardsInA.length).toBe(3);

    // Deck B still exists and is now empty
    const deckBExists = await db.bundles.get(deckB.id);
    expect(deckBExists).toBeDefined();
    const cardsInB = await getBundleCards(deckB.id);
    expect(cardsInB.length).toBe(0);
  });

  it("merges source deck into existing target deck and deletes source deck when deleteSourceAfterMerge is true", async () => {
    const deckA = await createBundle({ name: "Deck A", color: "#ff0000" });
    const deckB = await createBundle({ name: "Deck B", color: "#00ff00" });

    await createBundleFlashcard({ bundleId: deckA.id, front: "Q1", back: "A1" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "Q2", back: "A2" });

    const result = await mergeBundles({
      sourceBundleId: deckB.id,
      targetMode: "existing",
      targetBundleId: deckA.id,
      deleteSourceAfterMerge: true,
      skipDuplicates: true,
    });

    expect(result.movedCardsCount).toBe(1);
    expect(result.totalCardsInTarget).toBe(2);
    expect(result.deletedSourceBundles).toEqual([deckB.id]);

    const deckBExists = await db.bundles.get(deckB.id);
    expect(deckBExists).toBeUndefined();

    // Check tombstone for deleted deck B
    const tombstone = await db.tombstones.where("entityId").equals(deckB.id).first();
    expect(tombstone).toBeDefined();
  });

  it("skips duplicate cards when skipDuplicates is true", async () => {
    const deckA = await createBundle({ name: "Deck A", color: "#ff0000" });
    const deckB = await createBundle({ name: "Deck B", color: "#00ff00" });

    await createBundleFlashcard({ bundleId: deckA.id, front: "Capital of France", back: "Paris" });
    await createBundleFlashcard({ bundleId: deckA.id, front: "Capital of Japan", back: "Tokyo" });

    // Deck B has 1 duplicate (case-insensitive & trimmed) and 1 new card
    await createBundleFlashcard({ bundleId: deckB.id, front: "  capital of france  ", back: "Paris" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "Capital of Germany", back: "Berlin" });

    const result = await mergeBundles({
      sourceBundleId: deckB.id,
      targetMode: "existing",
      targetBundleId: deckA.id,
      deleteSourceAfterMerge: false,
      skipDuplicates: true,
    });

    expect(result.movedCardsCount).toBe(1);
    expect(result.skippedDuplicatesCount).toBe(1);
    expect(result.totalCardsInTarget).toBe(3);

    const cardsInA = await getBundleCards(deckA.id);
    expect(cardsInA.map((c) => c.front)).toContain("Capital of Germany");

    // The skipped card remained in Deck B
    const cardsInB = await getBundleCards(deckB.id);
    expect(cardsInB.length).toBe(1);
    expect(cardsInB[0].front).toBe("  capital of france  ");
  });

  it("does not skip duplicates when skipDuplicates is false", async () => {
    const deckA = await createBundle({ name: "Deck A", color: "#ff0000" });
    const deckB = await createBundle({ name: "Deck B", color: "#00ff00" });

    await createBundleFlashcard({ bundleId: deckA.id, front: "Same Front", back: "Ans 1" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "Same Front", back: "Ans 2" });

    const result = await mergeBundles({
      sourceBundleId: deckB.id,
      targetMode: "existing",
      targetBundleId: deckA.id,
      deleteSourceAfterMerge: false,
      skipDuplicates: false,
    });

    expect(result.movedCardsCount).toBe(1);
    expect(result.skippedDuplicatesCount).toBe(0);
    expect(result.totalCardsInTarget).toBe(2);
  });

  it("merges two decks into a brand new deck (targetMode = 'new')", async () => {
    const deckA = await createBundle({ name: "History", color: "#112233" });
    const deckB = await createBundle({ name: "Geography", color: "#445566" });

    await createBundleFlashcard({ bundleId: deckA.id, front: "H1", back: "A1" });
    await createBundleFlashcard({ bundleId: deckA.id, front: "H2", back: "A2" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "G1", back: "B1" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "H1", back: "Dup" }); // duplicate

    const result = await mergeBundles({
      sourceBundleId: deckA.id,
      secondSourceBundleId: deckB.id,
      targetMode: "new",
      newBundle: {
        name: "General Studies",
        description: "Merged history and geography",
        color: "#990000",
      },
      deleteSourceAfterMerge: true,
      skipDuplicates: true,
    });

    expect(result.targetBundleName).toBe("General Studies");
    expect(result.movedCardsCount).toBe(3); // H1, H2, G1
    expect(result.skippedDuplicatesCount).toBe(1); // H1 in deckB
    expect(result.totalCardsInTarget).toBe(3);
    expect(result.deletedSourceBundles).toEqual([deckA.id, deckB.id]);

    const newDeckCards = await getBundleCards(result.targetBundleId);
    expect(newDeckCards.length).toBe(3);

    // Old decks deleted
    expect(await db.bundles.get(deckA.id)).toBeUndefined();
    expect(await db.bundles.get(deckB.id)).toBeUndefined();
  });

  it("copies cards when cardAction is 'copy', keeping original decks and cards intact", async () => {
    const deckA = await createBundle({ name: "Bio", color: "#112233" });
    const deckB = await createBundle({ name: "Chem", color: "#445566" });

    const c1 = await createBundleFlashcard({ bundleId: deckA.id, front: "B1", back: "A1", tags: ["science"] });
    await createBundleFlashcard({ bundleId: deckA.id, front: "B2", back: "A2" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "C1", back: "B1" });
    await createBundleFlashcard({ bundleId: deckB.id, front: "B1", back: "Dup" });

    const result = await mergeBundles({
      sourceBundleId: deckA.id,
      secondSourceBundleId: deckB.id,
      targetMode: "new",
      newBundle: {
        name: "Combined Science",
        color: "#778899",
      },
      deleteSourceAfterMerge: false,
      skipDuplicates: true,
      cardAction: "copy",
    });

    expect(result.movedCardsCount).toBe(3);
    expect(result.skippedDuplicatesCount).toBe(1);
    expect(result.totalCardsInTarget).toBe(3);
    expect(result.deletedSourceBundles).toEqual([]);

    const newDeckCards = await getBundleCards(result.targetBundleId);
    expect(newDeckCards.length).toBe(3);
    // Cloned card has a new ID and keeps tags
    const copiedB1 = newDeckCards.find((c) => c.front === "B1");
    expect(copiedB1).toBeDefined();
    expect(copiedB1!.id).not.toBe(c1.id);
    expect(copiedB1!.tags.map((t) => t.tag.name)).toContain("science");

    // Original decks keep all their original cards intact
    const origA = await getBundleCards(deckA.id);
    const origB = await getBundleCards(deckB.id);
    expect(origA.length).toBe(2);
    expect(origB.length).toBe(2);
  });

  it("throws an error when attempting to merge a deck into itself", async () => {
    const deckA = await createBundle({ name: "Self Deck", color: "#ff0000" });

    await expect(
      mergeBundles({
        sourceBundleId: deckA.id,
        targetMode: "existing",
        targetBundleId: deckA.id,
      })
    ).rejects.toThrow("Target deck must be different from source deck");
  });
});
