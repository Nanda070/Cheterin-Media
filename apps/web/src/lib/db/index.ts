import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { prepareSchemaOnOpen } from "./migrate";
import * as schema from "./schema";

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;
let _sqlite: Database.Database | null = null;
let _resolvedDbPath: string | null = null;

/**
 * Resolve DATABASE_URL to an absolute SQLite path.
 * Supports file:./data/…, file:/abs/…, bare relative/absolute paths.
 * Relative paths resolve against process.cwd() (apps/web for Next + npm scripts).
 */
export function resolveDbPath(url = process.env.DATABASE_URL): string {
  const raw = (url || "").trim();
  let filePath = raw;
  if (filePath.startsWith("file:")) {
    filePath = filePath.slice("file:".length);
    // file:///abs/path → /abs/path
    if (filePath.startsWith("///")) filePath = filePath.slice(2);
  }
  if (!filePath) {
    return path.join(process.cwd(), "data", "chetmedia.db");
  }
  if (path.isAbsolute(filePath)) return path.normalize(filePath);
  return path.resolve(process.cwd(), filePath);
}

export function getDbPath() {
  if (!_resolvedDbPath) _resolvedDbPath = resolveDbPath();
  return _resolvedDbPath;
}

export function getUploadsDir(...parts: string[]) {
  const dir = path.join(process.cwd(), "data", "uploads", ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getDb() {
  if (_db) return _db;
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  _sqlite = new Database(dbPath);
  _sqlite.pragma("journal_mode = WAL");
  _sqlite.pragma("foreign_keys = ON");
  _sqlite.pragma("busy_timeout = 5000");
  // D14: versioned migrations. Default auto-applies pending (prod-safe).
  // Set CHETMEDIA_AUTO_MIGRATE=0 after `npm run db:migrate` to refuse surprise DDL.
  prepareSchemaOnOpen(_sqlite);
  _db = drizzle(_sqlite, { schema });
  return _db;
}

/** Underlying better-sqlite3 handle (same singleton as getDb). Never close for vacuum. */
export function getSqlite(): Database.Database {
  getDb();
  if (!_sqlite) {
    throw new Error("sqlite_not_open");
  }
  return _sqlite;
}

/**
 * Close singleton before replacing the DB file on disk (admin restore under maintenance).
 * Do **not** call from `db_vacuum` / online maintenance — that races live traffic.
 * After restore file swap, restart `chetmedia-web`; getDb() reopen alone is not enough.
 */
export function closeDb() {
  if (_sqlite) {
    try {
      _sqlite.close();
    } catch {
      /* ignore */
    }
    _sqlite = null;
  }
  _db = null;
}

export {
  applyPendingMigrations,
  assertNoPendingMigrations,
  getMigrationStatus,
  isAutoMigrateEnabled,
  listAppliedMigrationIds,
  prepareSchemaOnOpen,
  SCHEMA_MIGRATIONS_TABLE,
} from "./migrate";
