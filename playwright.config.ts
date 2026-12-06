import { defineConfig } from "@playwright/test";

// E2E suite: runs against a production build served locally (npm run build + start).
// Launches with a persistent-less context; IndexedDB starts empty per test via
// the storageState-free context (each test gets a fresh profile).
// The Midscene AI suite spends real Gemini requests and takes minutes, so it
// stays out of the default sweep: run it by targeting the file, or with
// RUN_AI_E2E=1 npx playwright test.
const aiSuiteRequested =
  process.env.RUN_AI_E2E === "1" ||
  process.argv.some((arg) => arg.includes("ruvren-midscene"));

export default defineConfig({
  testDir: "./e2e",
  testIgnore: aiSuiteRequested ? undefined : ["**/ruvren-midscene.spec.ts"],
  timeout: 45_000,
  retries: process.env.CI ? 2 : 0,
  workers: 1, // IndexedDB + localStorage are per-profile; serialize to avoid flake
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3457",
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run build && npm run start -- -p 3457",
        url: "http://localhost:3457",
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
