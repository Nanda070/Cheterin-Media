import type Database from "better-sqlite3";
import { MIGRATIONS } from "./migrations";
import type { Migration } from "./migrations/types";

export const SCHEMA_MIGRATIONS_TABLE = "schema_migrations";

export type MigrationStatus = {
  applied: string[];
  pending: Migration[];
};

export type ApplyMigrationsResult = {
  applied: string[];
  alreadyApplied: string[];
};

function truthyEnv(raw: string | undefined): boolean {
  const v = (raw || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

function falsyEnv(raw: string | undefined): boolean {
  const v = (raw || "").trim().toLowerCase();
  return v === "0" || v === "false" || v === "no" || v === "off";
}

/**
 * Whether getDb() may apply pending migrations on open.
 * Default: true (prod-safe). Set CHETMEDIA_AUTO_MIGRATE=0 after explicit `db:migrate`
 * to refuse surprise DDL on worker/app start.
 */
export function isAutoMigrateEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (falsyEnv(env.CHETMEDIA_AUTO_MIGRATE)) return false;
  if (truthyEnv(env.CHETMEDIA_AUTO_MIGRATE)) return true;
  // Unset → keep legacy auto-apply so existing deploys do not break.
  return true;
}

export function ensureMigrationsTable(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ${SCHEMA_MIGRATIONS_TABLE} (
      id TEXT PRIMARY KEY NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);
}

export function listAppliedMigrationIds(sqlite: Database.Database): string[] {
  ensureMigrationsTable(sqlite);
  const rows = sqlite
    .prepare(`SELECT id FROM ${SCHEMA_MIGRATIONS_TABLE} ORDER BY id ASC`)
    .all() as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

export function getMigrationStatus(sqlite: Database.Database): MigrationStatus {
  const applied = listAppliedMigrationIds(sqlite);
  const appliedSet = new Set(applied);
  const pending = MIGRATIONS.filter((m) => !appliedSet.has(m.id));
  return { applied, pending };
}

function recordMigration(sqlite: Database.Database, id: string, at = Date.now()): void {
  sqlite
    .prepare(
      `INSERT INTO ${SCHEMA_MIGRATIONS_TABLE} (id, applied_at) VALUES (?, ?)`,
    )
    .run(id, at);
}

/**
 * Apply all pending migrations in registration order (direction: up only).
 * Each migration runs inside a transaction with its schema_migrations insert.
 */
export function applyPendingMigrations(
  sqlite: Database.Database,
  opts?: { log?: (msg: string) => void },
): ApplyMigrationsResult {
  const log = opts?.log ?? (() => {});
  ensureMigrationsTable(sqlite);
  const { applied, pending } = getMigrationStatus(sqlite);
  const newly: string[] = [];

  for (const migration of pending) {
    log(`migrate: applying ${migration.id}${migration.description ? ` — ${migration.description}` : ""}`);
    const run = sqlite.transaction(() => {
      migration.up(sqlite);
      recordMigration(sqlite, migration.id);
    });
    run();
    newly.push(migration.id);
    log(`migrate: applied ${migration.id}`);
  }

  if (newly.length === 0) {
    log(`migrate: up to date (${applied.length} applied, 0 pending)`);
  }

  return { applied: newly, alreadyApplied: applied };
}

/**
 * When auto-migrate is off: open is allowed only if no pending migrations.
 * Throws a clear error directing ops to `npm run db:migrate`.
 */
export function assertNoPendingMigrations(sqlite: Database.Database): void {
  const { pending } = getMigrationStatus(sqlite);
  if (pending.length === 0) return;
  const ids = pending.map((m) => m.id).join(", ");
  throw new Error(
    `Pending DB migrations (${ids}). Run \`npm run db:migrate\` (after a SQLite backup) before starting the app. ` +
      `Or set CHETMEDIA_AUTO_MIGRATE=1 to allow apply-on-open.`,
  );
}

/** Open-time schema path used by getDb(). */
export function prepareSchemaOnOpen(sqlite: Database.Database): ApplyMigrationsResult | null {
  if (isAutoMigrateEnabled()) {
    return applyPendingMigrations(sqlite);
  }
  assertNoPendingMigrations(sqlite);
  return null;
}
