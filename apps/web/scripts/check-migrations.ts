/**
 * D14 migration invariants: clean DB + db:migrate path, schema_migrations table,
 * AUTO_MIGRATE=0 refuses pending DDL.
 * Usage (from apps/web): npx tsx scripts/check-migrations.ts
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-mig-"));
  const dbPath = path.join(tmpDir, "mig.db");

  const {
    SCHEMA_MIGRATIONS_TABLE,
    applyPendingMigrations,
    assertNoPendingMigrations,
    getMigrationStatus,
    isAutoMigrateEnabled,
    listAppliedMigrationIds,
    prepareSchemaOnOpen,
  } = await import("../src/lib/db/migrate");
  const { MIGRATIONS } = await import("../src/lib/db/migrations");

  // --- env gate -----------------------------------------------------------
  delete process.env.CHETMEDIA_AUTO_MIGRATE;
  assert(isAutoMigrateEnabled() === true, "AUTO_MIGRATE unset defaults to true");
  process.env.CHETMEDIA_AUTO_MIGRATE = "0";
  assert(isAutoMigrateEnabled() === false, "AUTO_MIGRATE=0 disables apply-on-open");
  process.env.CHETMEDIA_AUTO_MIGRATE = "1";
  assert(isAutoMigrateEnabled() === true, "AUTO_MIGRATE=1 enables apply-on-open");
  delete process.env.CHETMEDIA_AUTO_MIGRATE;

  assert(MIGRATIONS.length >= 1, "at least one registered migration");
  assert(MIGRATIONS[0]!.id === "001_baseline", "first migration is 001_baseline");

  // --- fresh DB: migrate up -----------------------------------------------
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  const before = getMigrationStatus(sqlite);
  assert(before.applied.length === 0, "fresh DB has no applied migrations");
  assert(before.pending.length === MIGRATIONS.length, "fresh DB has all migrations pending");

  const first = applyPendingMigrations(sqlite);
  assert(first.applied.length === MIGRATIONS.length, "first up applies all migrations");
  assert(
    listAppliedMigrationIds(sqlite).includes("001_baseline"),
    "schema_migrations records 001_baseline",
  );

  const tables = (
    sqlite.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as Array<{
      name: string;
    }>
  ).map((r) => r.name);
  assert(tables.includes(SCHEMA_MIGRATIONS_TABLE), "schema_migrations table exists");
  assert(tables.includes("users"), "baseline created users");
  assert(tables.includes("background_jobs"), "baseline created background_jobs");
  assert(tables.includes("site_maintenance"), "baseline created site_maintenance");

  const second = applyPendingMigrations(sqlite);
  assert(second.applied.length === 0, "second up is a no-op");
  assert(second.alreadyApplied.length === MIGRATIONS.length, "second up reports already applied");

  assertNoPendingMigrations(sqlite);
  assert(true, "assertNoPendingMigrations passes when up to date");

  // --- AUTO_MIGRATE=0 with a fake pending id ------------------------------
  sqlite
    .prepare(`DELETE FROM ${SCHEMA_MIGRATIONS_TABLE} WHERE id = ?`)
    .run("001_baseline");
  let threw = false;
  try {
    assertNoPendingMigrations(sqlite);
  } catch (err) {
    threw = err instanceof Error && /Pending DB migrations/.test(err.message);
  }
  assert(threw, "assertNoPendingMigrations throws when baseline missing");

  // --- prepareSchemaOnOpen respects AUTO_MIGRATE --------------------------
  delete process.env.CHETMEDIA_AUTO_MIGRATE;
  const autoResult = prepareSchemaOnOpen(sqlite);
  assert(
    autoResult != null && autoResult.applied.includes("001_baseline"),
    "prepareSchemaOnOpen auto-applies pending when enabled",
  );

  process.env.CHETMEDIA_AUTO_MIGRATE = "0";
  const noop = prepareSchemaOnOpen(sqlite);
  assert(noop === null, "prepareSchemaOnOpen skips DDL when AUTO_MIGRATE=0 and up to date");

  const emptyPath = path.join(tmpDir, "empty.db");
  const empty = new Database(emptyPath);
  empty.pragma("foreign_keys = ON");
  let openThrew = false;
  try {
    prepareSchemaOnOpen(empty);
  } catch (err) {
    openThrew = err instanceof Error && /Pending DB migrations/.test(err.message);
  }
  assert(openThrew, "prepareSchemaOnOpen with AUTO_MIGRATE=0 throws on empty DB");
  empty.close();
  sqlite.close();

  delete process.env.CHETMEDIA_AUTO_MIGRATE;
  fs.rmSync(tmpDir, { recursive: true, force: true });

  if (failed > 0) {
    console.error(`\n${failed} migration invariant(s) failed`);
    process.exit(1);
  }
  console.log("\nmigrations: all invariants passed");
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
