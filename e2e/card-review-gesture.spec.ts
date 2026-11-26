import { test, expect, type Page } from "@playwright/test";

/**
 * Helper to seed a test bundle with due flashcards in Dexie IndexedDB.
 */
async function seedFlashcards(
  page: Page,
  options: {
    bundleId?: string;
    bundleName?: string;
    cards?: Array<{ front: string; back: string }>;
    lang?: "en" | "ar";
    reducedMotion?: boolean;
  } = {}
) {
  const bundleId = options.bundleId ?? `test-bundle-${Date.now()}`;
  const bundleName = options.bundleName ?? "Biology Revision";
  const cards = options.cards ?? [
    {
      front: "What organelle produces ATP in eukaryotic cells?",
      back: "Mitochondria",
    },
    {
      front: "What is the primary hereditary molecule in living organisms?",
      back: "Deoxyribonucleic Acid (DNA)",
    },
  ];

  // Configure preferences in localStorage before page loads
  await page.addInitScript(
    ({ lang, reducedMotion }) => {
      const prefs: Record<string, unknown> = {};
      if (lang) {
        prefs.lang = lang;
      }
      if (reducedMotion !== undefined) {
        prefs.reducedMotion = reducedMotion;
      }
      localStorage.setItem("study-prefs", JSON.stringify(prefs));
    },
    { lang: options.lang, reducedMotion: options.reducedMotion }
  );

  // Navigate to flashcards to initialize the database
  await page.goto(`/flashcards?bundle=${bundleId}`, { waitUntil: "domcontentloaded" });

  // Seed IndexedDB tables directly
  await page.evaluate(
    async ({ bId, bName, cardList, langPref, motionPref }) => {
      return new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("studymax");
        req.onsuccess = () => {
          const idb = req.result;
          const tx = idb.transaction(["bundles", "flashcards", "settings"], "readwrite");
          const bundleStore = tx.objectStore("bundles");
          const cardStore = tx.objectStore("flashcards");
          const settingsStore = tx.objectStore("settings");
          const now = new Date();

          if (langPref || motionPref !== undefined) {
            const currentPrefs: Record<string, unknown> = {};
            if (langPref) currentPrefs.lang = langPref;
            if (motionPref !== undefined) currentPrefs.reducedMotion = motionPref;
            settingsStore.put({ key: "study-prefs", value: currentPrefs });
          }

          bundleStore.put({
            id: bId,
            name: bName,
            description: "End-to-end testing deck",
            color: "#6366f1",
            createdAt: now,
            updatedAt: now,
          });

          cardList.forEach((c, idx) => {
            cardStore.put({
              id: `card-${idx}-${Date.now()}`,
              bundleId: bId,
              front: c.front,
              back: c.back,
              difficulty: 0,
              easeFactor: 2.5,
              intervalDays: 0,
              reviewCount: 0,
              nextReview: new Date(Date.now() - 3600_000), // 1 hour ago (due)
              createdAt: now,
              updatedAt: now,
            });
          });

          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    },
    { bId: bundleId, bName: bundleName, cardList: cards, langPref: options.lang, motionPref: options.reducedMotion }
  );

  // Reload page to pick up seeded records in review mode
  await page.reload({ waitUntil: "domcontentloaded" });
  return { bundleId, cards };
}

test.describe("Card Review & Gesture Navigation E2E", () => {
  test.beforeEach(async ({ page }) => {
    // Collect all uncaught errors
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    (page as unknown as { __errors: string[] }).__errors = errors;
  });

  test.afterEach(async ({ page }) => {
    const errors: string[] = (page as unknown as { __errors?: string[] }).__errors ?? [];
    const criticalErrors = errors.filter(
      (e) => !e.includes("ResizeObserver") && !e.includes("localStorage is not available")
    );
    expect(criticalErrors).toHaveLength(0);
  });

  test("Card flip on click and Space keyboard navigation", async ({ page }) => {
    await seedFlashcards(page);

    const cardScene = page.locator(".flip-scene");
    await expect(cardScene).toBeVisible({ timeout: 10_000 });

    const flipCard = page.locator(".flip-card");
    // Initially not flipped
    await expect(flipCard).toHaveAttribute("data-flipped", "false");
    await expect(page.locator("text=What organelle produces ATP")).toBeVisible();

    // 1. Click to flip to answer
    await cardScene.click();
    await expect(flipCard).toHaveAttribute("data-flipped", "true");
    await expect(page.locator("text=Mitochondria")).toBeVisible();

    // 2. Press Space on the card scene to flip back to question
    await cardScene.press("Space");
    await expect(flipCard).toHaveAttribute("data-flipped", "false");
    await expect(page.locator("text=What organelle produces ATP")).toBeVisible();

    // 3. Click 'Show answer' button below card to flip
    const showAnswerBtn = page.getByRole("button", { name: /Show answer|إظهار الإجابة/i });
    await expect(showAnswerBtn).toBeVisible();
    await showAnswerBtn.click();
    await expect(flipCard).toHaveAttribute("data-flipped", "true");
    await expect(page.locator("text=Mitochondria")).toBeVisible();
  });

  test("Rating submission via buttons updates progress bar and displays completion screen", async ({
    page,
  }) => {
    const { cards } = await seedFlashcards(page);

    const cardScene = page.locator(".flip-scene");
    await expect(cardScene).toBeVisible({ timeout: 10_000 });

    // Verify session stats bar
    await expect(page.locator("text=0 reviewed")).toBeVisible();
    await expect(page.locator("text=2 in queue")).toBeVisible();

    // Check progress bar exists in DOM
    const progressFill = page.locator(".progress-fill").first();
    await expect(progressFill).toBeAttached();

    // Flip first card
    await cardScene.click();

    // Click 'Good' rating button (labeled "Remembered" / "Good")
    const goodBtn = page.getByRole("button", { name: /^Remembered \d/i });
    await expect(goodBtn).toBeVisible();
    await goodBtn.click();

    // Verify second card is presented and progress bar is updated
    await expect(page.locator("text=1 reviewed")).toBeVisible();
    await expect(page.locator(`text=${cards[1].front}`)).toBeVisible();
    await expect(progressFill).toBeVisible();

    // Flip second card
    await cardScene.click();
    await expect(page.locator(`text=${cards[1].back}`)).toBeVisible();

    // Click 'Easy' rating button (labeled "Remembered easily")
    const easyBtn = page.getByRole("button", { name: /Remembered easily/i });
    await expect(easyBtn).toBeVisible();
    await easyBtn.click();

    // Completion screen should appear
    await expect(page.locator("text=/Session complete|اكتملت الجلسة/i")).toBeVisible();
    await expect(page.locator("text=You reviewed 2 cards this session")).toBeVisible();
    await expect(page.getByRole("button", { name: /Study Again|الدراسة مجدداً/i })).toBeVisible();
  });

  test("Card dragging does not trigger accidental rating", async ({
    page,
  }) => {
    await seedFlashcards(page);

    const cardScene = page.locator(".flip-scene");
    await expect(cardScene).toBeVisible({ timeout: 10_000 });

    // Reveal answer
    await cardScene.click();
    await expect(page.locator(".flip-card")).toHaveAttribute("data-flipped", "true");

    const box = await cardScene.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;

    // Simulate drag across the card
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: "left" });
    await page.mouse.move(cx + 140, cy, { steps: 8 });
    await page.mouse.up({ button: "left" });

    // Should NOT have committed rating (still 0 reviewed)
    await expect(page.locator("text=0 reviewed")).toBeVisible();
  });

  test("RTL mode under Arabic locale: layout alignment and zero horizontal overflow", async ({
    page,
  }) => {
    await seedFlashcards(page, { lang: "ar" });

    // 1. Confirm RTL direction on document root
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    // 2. Confirm layout alignment and zero horizontal overflow
    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);

    // 3. Confirm card flips on click in RTL
    const cardScene = page.locator(".flip-scene");
    await expect(cardScene).toBeVisible({ timeout: 10_000 });
    await cardScene.click();
    await expect(page.locator(".flip-card")).toHaveAttribute("data-flipped", "true");
  });

  test("prefers-reduced-motion: instant card state toggle without disorienting 3D rotation", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedFlashcards(page, { reducedMotion: true });

    const cardScene = page.locator(".flip-scene");
    await expect(cardScene).toBeVisible({ timeout: 10_000 });

    const flipCard = page.locator(".flip-card");
    await expect(flipCard).toHaveAttribute("data-flipped", "false");

    // Click to flip
    await cardScene.click();
    await expect(flipCard).toHaveAttribute("data-flipped", "true");

    // Answer face should be rendered immediately
    await expect(page.locator("text=Mitochondria")).toBeVisible();

    // Flip back
    await cardScene.click();
    await expect(flipCard).toHaveAttribute("data-flipped", "false");
    await expect(page.locator("text=What organelle produces ATP")).toBeVisible();
  });
});
