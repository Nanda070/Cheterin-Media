import fs from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import Database from "better-sqlite3";

/** Core tables every restore candidate must expose. */
export const REQUIRED_TABLES = [
  "users",
  "sessions",
  "episode_progress",
  "comments",
  "user_lists",
  "site_maintenance",
  "admin_audit_log",
] as const;

export type ProbeOk = { ok: true };
export type ProbeFail = { ok: false; error: string };
export type ProbeResult = ProbeOk | ProbeFail;

/** Fallback ceiling for restore uploads (bytes) when env is unset/invalid. */
export const DEFAULT_MAX_RESTORE_BYTES = 512 * 1024 * 1024; // 512 MiB

/**
 * App-level max upload size for DB restore, configurable via
 * `DB_RESTORE_MAX_BYTES` (defense against memory/disk DoS via direct access
 * or a proxy that doesn't cap body size). Falls back to a safe default on
 * missing/invalid/non-positive input.
 */
export function getMaxRestoreBytes(
  env: Record<string, string | undefined> = process.env,
): number {
  const raw = env.DB_RESTORE_MAX_BYTES;
  if (!raw) return DEFAULT_MAX_RESTORE_BYTES;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_MAX_RESTORE_BYTES;
  return Math.floor(n);
}

/** Thrown when the upload exceeds the configured byte ceiling. */
export class RestoreFileTooLargeError extends Error {
  readonly limit: number;
  constructor(limit: number) {
    super("file_too_large");
    this.name = "RestoreFileTooLargeError";
    this.limit = limit;
  }
}

export function probeSqliteFile(dbFile: string): ProbeResult {
  let probe: Database.Database | null = null;
  try {
    probe = new Database(dbFile, { readonly: true, fileMustExist: true });
    const integrity = String(probe.pragma("integrity_check", { simple: true }));
    if (integrity !== "ok") {
      return { ok: false, error: "integrity_failed" };
    }

    const placeholders = REQUIRED_TABLES.map(() => "?").join(",");
    const rows = probe
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${placeholders})`,
      )
      .all(...REQUIRED_TABLES) as Array<{ name: string }>;
    const found = new Set(rows.map((r) => r.name));
    for (const name of REQUIRED_TABLES) {
      if (!found.has(name)) {
        return { ok: false, error: "schema_probe_failed" };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "not_sqlite_or_invalid" };
  } finally {
    try {
      probe?.close();
    } catch {
      /* ignore */
    }
  }
}

export function copySidecars(fromBase: string, toBase: string) {
  for (const suffix of ["-wal", "-shm"] as const) {
    const src = `${fromBase}${suffix}`;
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, `${toBase}${suffix}`);
    }
  }
}

export function removeSidecars(base: string) {
  for (const suffix of ["-wal", "-shm"] as const) {
    const p = `${base}${suffix}`;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

export function restoreFromBackup(dbPath: string, bakPath: string) {
  if (!fs.existsSync(bakPath)) return;
  fs.copyFileSync(bakPath, dbPath);
  removeSidecars(dbPath);
  copySidecars(bakPath, dbPath);
}

/**
 * Stream a Web `File` (as produced by `Request.formData()`) to disk in
 * chunks, enforcing a hard byte ceiling as data actually arrives.
 *
 * This is defense-in-depth on top of an upfront `file.size` check: it never
 * buffers the whole upload into memory (no `arrayBuffer()`/`Buffer.from`),
 * and it aborts the write as soon as more than `maxBytes` have been read —
 * so a spoofed/streamed body can't blow past the configured limit before
 * being caught. On any failure the partially-written destination file is
 * removed.
 */
export async function streamFileToDisk(
  file: File,
  destPath: string,
  maxBytes: number,
): Promise<number> {
  let total = 0;
  const limiter = new Transform({
    transform(chunk: Buffer, _enc, callback) {
      total += chunk.length;
      if (total > maxBytes) {
        callback(new RestoreFileTooLargeError(maxBytes));
        return;
      }
      callback(null, chunk);
    },
  });

  const webStream = file.stream() as unknown as WebReadableStream<Uint8Array>;
  const source = Readable.fromWeb(webStream);
  const sink = fs.createWriteStream(destPath);

  try {
    await pipeline(source, limiter, sink);
  } catch (err) {
    try {
      if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    } catch {
      /* ignore cleanup failure */
    }
    throw err;
  }
  return total;
}
