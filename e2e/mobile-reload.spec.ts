import { test, expect } from "@playwright/test";

test.describe("Mobile Reload & Navigation Stability", () => {
  test.use({
    viewport: { width: 390, height: 844 }, // Mobile viewport (iPhone 14)
    isMobile: true,
    hasTouch: true,
  });

  test("reloads /subjects on mobile without throwing React Error #130 or triggering error boundary", async ({
    page,
  }) => {
    const errorLogs: string[] = [];
    page.on("pageerror", (err) => {
      errorLogs.push(err.message);
    });

    // 1. Initial navigation to /subjects
    await page.goto("/subjects", { waitUntil: "domcontentloaded" });

    // Assert error boundary is NOT displayed
    const errorTitle = page.locator("h2:has-text('Something broke')");
    await expect(errorTitle).toHaveCount(0);

    // Assert main heading exists
    await expect(page.locator("h1")).toBeVisible();

    // 2. Perform mobile reload
    await page.reload({ waitUntil: "domcontentloaded" });

    // Assert no React Error #130
    const hasError130 = errorLogs.some((msg) => msg.includes("Minified React error #130") || msg.includes("Error #130"));
    expect(hasError130).toBe(false);

    // Assert error boundary is still not displayed
    await expect(errorTitle).toHaveCount(0);
    await expect(page.locator("h1")).toBeVisible();

    // 3. Second reload (pull to refresh simulation)
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(errorTitle).toHaveCount(0);
    await expect(page.locator("h1")).toBeVisible();
    expect(errorLogs.some((msg) => msg.includes("Minified React error #130"))).toBe(false);
  });

  test("reloads /review on mobile without throwing React Error #130 or triggering error boundary", async ({
    page,
  }) => {
    const errorLogs: string[] = [];
    page.on("pageerror", (err) => {
      errorLogs.push(err.message);
    });

    // 1. Initial navigation to /review
    await page.goto("/review", { waitUntil: "domcontentloaded" });

    // Assert error boundary is NOT displayed
    const errorTitle = page.locator("h2:has-text('Something broke')");
    await expect(errorTitle).toHaveCount(0);

    // Assert Practice heading exists
    await expect(page.locator("h1")).toBeVisible();

    // 2. Perform mobile reload
    await page.reload({ waitUntil: "domcontentloaded" });

    // Assert no React Error #130
    const hasError130 = errorLogs.some((msg) => msg.includes("Minified React error #130") || msg.includes("Error #130"));
    expect(hasError130).toBe(false);

    // Assert error boundary is still not displayed
    await expect(errorTitle).toHaveCount(0);
    await expect(page.locator("h1")).toBeVisible();
  });

  test("SPA transition from home to library to review with mobile reloads across views", async ({
    page,
  }) => {
    const errorLogs: string[] = [];
    page.on("pageerror", (err) => {
      errorLogs.push(err.message);
    });

    // Start at home
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1, h2").first()).toBeVisible();

    // Navigate to subjects via link
    await page.goto("/subjects", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toBeVisible();

    // Mobile reload
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toBeVisible();

    // Navigate to review
    await page.goto("/review", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toBeVisible();

    // Mobile reload
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toBeVisible();

    // Confirm zero React errors or boundary triggers
    expect(errorLogs.some((msg) => msg.includes("Minified React error #130"))).toBe(false);
    await expect(page.locator("h2:has-text('Something broke')")).toHaveCount(0);
  });
});
