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

/** Discord/TG liveness — never includes tokens or raw API bodies. */
export type BotLiveProbe = {
  /** Env token (and TG username) present. */
  configured: boolean;
  /**
   * `true` / `false` after a live REST check; `null` when not configured
   * (skipped) so UI can show configured ≠ live separately.
   */
  live: boolean | null;
  /** Epoch ms of the result (cached or fresh); null when not configured. */
  checkedAt: number | null;
  /** Short safe error code (`timeout`, `http_401`, `network`, …) — no secrets. */
  error: string | null;
};

/** Abort live Bot API calls after this many ms. */
export const BOT_LIVE_PROBE_TIMEOUT_MS = 4_000;
/** Reuse last Discord/TG live result within this window. */
export const BOT_LIVE_PROBE_CACHE_MS = 60_000;

type CacheEntry = { at: number; result: BotLiveProbe };

let discordLiveCache: CacheEntry | null = null;
let telegramLiveCache: CacheEntry | null = null;

/** Test-only: clear in-process live-probe caches. */
export function resetBotLiveProbeCacheForTests(): void {
  discordLiveCache = null;
  telegramLiveCache = null;
}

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

function notConfiguredProbe(): BotLiveProbe {
  return { configured: false, live: null, checkedAt: null, error: null };
}

function safeHttpError(status: number): string {
  return `http_${status}`;
}

/**
 * Discord REST liveness: `GET /users/@me` with Bot token.
 * Cached; never returns the token or response body fields.
 */
export async function probeDiscordBotLive(
  opts?: { force?: boolean; now?: number; fetchImpl?: typeof fetch },
): Promise<BotLiveProbe> {
  if (!discordBotConfigured()) return notConfiguredProbe();

  const now = opts?.now ?? Date.now();
  if (
    !opts?.force &&
    discordLiveCache &&
    now - discordLiveCache.at < BOT_LIVE_PROBE_CACHE_MS
  ) {
    return discordLiveCache.result;
  }

  const token = process.env.DISCORD_BOT_TOKEN!.trim();
  const doFetch = opts?.fetchImpl ?? fetch;
  let result: BotLiveProbe;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BOT_LIVE_PROBE_TIMEOUT_MS);
    let response: Response;
    try {
      response = await doFetch("https://discord.com/api/v10/users/@me", {
        method: "GET",
        headers: { Authorization: `Bot ${token}` },
        signal: controller.signal,
        cache: "no-store",
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.ok) {
      result = { configured: true, live: true, checkedAt: now, error: null };
    } else {
      result = {
        configured: true,
        live: false,
        checkedAt: now,
        error: safeHttpError(response.status),
      };
    }
  } catch (err) {
    const aborted =
      (err instanceof Error && err.name === "AbortError") ||
      (typeof DOMException !== "undefined" &&
        err instanceof DOMException &&
        err.name === "AbortError");
    result = {
      configured: true,
      live: false,
      checkedAt: now,
      error: aborted ? "timeout" : "network",
    };
  }

  discordLiveCache = { at: now, result };
  return result;
}

/**
 * Telegram Bot API liveness: `getMe`.
 * Cached; never returns the token or bot username from the API body.
 */
export async function probeTelegramBotLive(
  opts?: { force?: boolean; now?: number; fetchImpl?: typeof fetch },
): Promise<BotLiveProbe> {
  if (!telegramBotConfigured()) return notConfiguredProbe();

  const now = opts?.now ?? Date.now();
  if (
    !opts?.force &&
    telegramLiveCache &&
    now - telegramLiveCache.at < BOT_LIVE_PROBE_CACHE_MS
  ) {
    return telegramLiveCache.result;
  }

  const token = process.env.TELEGRAM_BOT_TOKEN!.trim();
  const doFetch = opts?.fetchImpl ?? fetch;
  let result: BotLiveProbe;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BOT_LIVE_PROBE_TIMEOUT_MS);
    let response: Response;
    try {
      response = await doFetch(`https://api.telegram.org/bot${token}/getMe`, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      result = {
        configured: true,
        live: false,
        checkedAt: now,
        error: safeHttpError(response.status),
      };
    } else {
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
      } | null;
      if (body?.ok === true) {
        result = { configured: true, live: true, checkedAt: now, error: null };
      } else {
        result = {
          configured: true,
          live: false,
          checkedAt: now,
          error: "api_not_ok",
        };
      }
    }
  } catch (err) {
    const aborted =
      (err instanceof Error && err.name === "AbortError") ||
      (typeof DOMException !== "undefined" &&
        err instanceof DOMException &&
        err.name === "AbortError");
    result = {
      configured: true,
      live: false,
      checkedAt: now,
      error: aborted ? "timeout" : "network",
    };
  }

  telegramLiveCache = { at: now, result };
  return result;
}
