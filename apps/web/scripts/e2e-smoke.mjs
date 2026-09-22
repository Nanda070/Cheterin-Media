/**
 * Optional Playwright smoke runner for CI / local.
 * Exits 0 (skip) when browsers are missing or PLAYWRIGHT_SKIP=1.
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

function skip(msg) {
  console.log(`playwright smoke: skip — ${msg}`);
  process.exit(0);
}

if (process.env.PLAYWRIGHT_SKIP === "1" || process.env.PLAYWRIGHT_SKIP === "true") {
  skip("PLAYWRIGHT_SKIP set");
}

let executablePath;
try {
  // playwright-core is pulled in by @playwright/test
  const { chromium } = require("playwright-core");
  executablePath = chromium.executablePath();
} catch (err) {
  skip(`playwright-core unavailable (${err instanceof Error ? err.message : err})`);
}

if (!executablePath || !fs.existsSync(executablePath)) {
  skip(
    `chromium not installed${executablePath ? ` at ${executablePath}` : ""} (run: npx playwright install chromium)`,
  );
}

if (
  !process.env.PLAYWRIGHT_BASE_URL &&
  !fs.existsSync(path.join(webRoot, ".next"))
) {
  skip("no .next build (run npm run build first, or set PLAYWRIGHT_BASE_URL)");
}

const result = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["playwright", "test"],
  { stdio: "inherit", shell: process.platform === "win32", env: process.env },
);

process.exit(result.status ?? 1);
