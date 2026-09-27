import fs from "node:fs";
import { sql } from "drizzle-orm";
import { getDb, getDbPath } from "@/lib/db";
import { telegramConfigured } from "@/lib/auth/telegram";
import {
  probeRateLimitBackend,
  type RateLimitBackendProbe,
} from "@/lib/http/rate-limit";

export type { RateLimitBackendProbe };
export { probeRateLimitBackend };

export type SqliteProbe = {
  /** True when the DB file opens and answers `SELECT 1`. */
  ok: boolean;
  /** Bytes on disk for `.db` + `-wal` + `-shm` when present. */
  sizeBytes: number | null;
  /** Rounded MB (1 decimal) from `sizeBytes`. */
  sizeMb: number | null;
};

/** Sum primary SQLite file plus WAL/SHM sidecars when present. */
function sqliteOnDiskBytes(dbPath: string): number | null {
  try {
    let total = 0;
    let sawPrimary = false;
    for (const p of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
      if (!fs.existsSync(p)) continue;
      total += fs.statSync(p).size;
      if (p === dbPath) sawPrimary = true;
    }
    return sawPrimary ? total : null;
  } catch {
    return null;
  }
}

/**
 * SQLite open + on-disk size. Never returns paths or connection strings.
 */
export function probeSqlite(): SqliteProbe {
  const dbPath = getDbPath();
  const sizeBytes = sqliteOnDiskBytes(dbPath);
  const sizeMb =
    sizeBytes != null ? Math.round((sizeBytes / (1024 * 1024)) * 10) / 10 : null;

  let ok = false;
  try {
    getDb().all(sql`SELECT 1`);
    ok = true;
  } catch {
    ok = false;
  }

  return { ok, sizeBytes, sizeMb };
}

/** Env presence only — does not call Discord APIs or return the token. */
export function discordBotConfigured(): boolean {
  return Boolean(process.env.DISCORD_BOT_TOKEN?.trim());
}

/**
 * Telegram bot env presence (token + username) — no Bot API calls.
 * Reuses the same rule as login/link surfaces.
 */
export function telegramBotConfigured(): boolean {
  return telegramConfigured();
}
