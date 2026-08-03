/**
 * Crawl YouTube Shorts into the local shorts table (auto-publish).
 *
 * Usage (from apps/web):
 *   npx tsx scripts/crawl-shorts.ts
 *   npm run shorts:crawl
 *
 * Env:
 *   YOUTUBE_API_KEY=...
 *   SHORTS_QUERIES=anime|#anime|#аниме|аниме short   (pipe-separated)
 *   SHORTS_CRAWL_LIMIT=30
 *
 * Prefer HTTP cron against /api/shorts/cron (see .env.example) so the
 * admin MSK schedule + purge run in-process. This script remains for
 * one-off / manual runs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx < 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

async function main() {
  // Load env + pin cwd before importing getDb (path resolved lazily, but cwd helps relative tools).
  loadEnvFile(path.join(webRoot, ".env.local"));
  loadEnvFile(path.join(webRoot, ".env"));
  process.chdir(webRoot);

  const { getDbPath } = await import("../src/lib/db");
  const { crawlShorts } = await import("../src/lib/shorts/crawl");

  console.log(`DB: ${getDbPath()}`);

  const r = await crawlShorts({ log: (msg) => console.log(msg) });
  console.log(`Done. Inserted ${r.inserted}, purged ${r.purged}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
