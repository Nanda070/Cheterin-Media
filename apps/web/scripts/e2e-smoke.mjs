/**
 * Optional Playwright smoke runner for CI / local.
 *
 * Exit codes:
 *   0 — tests ran and passed
 *   1 — tests ran and failed (or spawn error)
 *   2 — skipped because browsers/build missing (NOT a silent success)
 *
 * Intentional skip: set PLAYWRIGHT_SKIP=1 → exit 0 with a loud warning
 * (local/dev only; do not set in CI).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const appRoot = path.dirname(fileURLToPath(import.meta.url));
// scripts/ → apps/web
const webRoot = path.dirname(appRoot);

/** Exit 2 = skipped without running — CI must not treat as green success. */
function skipMissing(msg) {
  console.error(`playwright smoke: SKIP (non-success) — ${msg}`);
  console.error(
    "Install Chromium (`npx playwright install chromium`) or set PLAYWRIGHT_SKIP=1 for an intentional local skip.",
  );
  process.exit(2);
}

if (process.env.PLAYWRIGHT_SKIP === "1" || process.env.PLAYWRIGHT_SKIP === "true") {
  console.warn("playwright smoke: intentional skip (PLAYWRIGHT_SKIP set)");
  process.exit(0);
}

let executablePath;
try {
  // playwright-core is pulled in by @playwright/test
  const { chromium } = require("playwright-core");
  executablePath = chromium.executablePath();
} catch (err) {
  skipMissing(`playwright-core unavailable (${err instanceof Error ? err.message : err})`);
}

if (!executablePath || !fs.existsSync(executablePath)) {
  skipMissing(
    `chromium not installed${executablePath ? ` at ${executablePath}` : ""} (run: npx playwright install chromium)`,
  );
}

if (
  !process.env.PLAYWRIGHT_BASE_URL &&
  !fs.existsSync(path.join(webRoot, ".next"))
) {
  skipMissing("no .next build (run npm run build first, or set PLAYWRIGHT_BASE_URL)");
}

const result = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["playwright", "test"],
  { stdio: "inherit", shell: process.platform === "win32", env: process.env },
);

process.exit(result.status ?? 1);
