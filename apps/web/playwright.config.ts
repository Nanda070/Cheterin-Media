import { defineConfig, devices } from "@playwright/test";

/**
 * Minimal smoke e2e scaffold.
 *
 * Local: `npx playwright install chromium` once, then `npm run test:e2e`
 * (starts `next start` unless PLAYWRIGHT_BASE_URL points at an already-running app).
 *
 * CI: optional job — skips cleanly when browsers are not installed
 * (`npm run test:e2e:ci` / continue-on-error).
 */
const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const useExternalServer = Boolean(process.env.PLAYWRIGHT_BASE_URL);

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? "list" : "list",
  // Absolute local QA matrix is manual (`npx playwright test e2e/local-qa.spec.ts`).
  // Soft CI smoke stays on home/status/catalog/tv/HLS/passkey-options.
  testIgnore: ["**/local-qa.spec.ts"],
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: useExternalServer
    ? undefined
    : {
        command: "npm run start",
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
          ...process.env,
          SITE_URL: baseURL,
          NEXT_PUBLIC_SITE_URL: baseURL,
          REDIS_URL: "",
        },
      },
});
