/**
 * Crawl YouTube Shorts into the local shorts table (auto-publish).
 *
 * Usage (from apps/web):
 *   npx tsx scripts/crawl-shorts.ts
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
import { crawlShorts } from "../src/lib/shorts/crawl";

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

loadEnvFile(path.join(webRoot, ".env.local"));
loadEnvFile(path.join(webRoot, ".env"));

crawlShorts({ log: (msg) => console.log(msg) })
  .then((r) => {
    console.log(`Done. Inserted ${r.inserted}, purged ${r.purged}.`);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
