/**
 * Clean-DB schema smoke (CI). Uses versioned migrate path (D14).
 * Usage (from apps/web): npm run check:schema
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-schema-"));
const originalCwd = process.cwd();

async function main() {
  try {
    process.chdir(root);
    process.env.DATABASE_URL = `file:${path.join(root, "data", "schema.db")}`;
    delete process.env.CHETMEDIA_AUTO_MIGRATE;

    const { closeDb, getDb } = await import("@/lib/db");
    const { SCHEMA_MIGRATIONS_TABLE, listAppliedMigrationIds } = await import(
      "@/lib/db/migrate"
    );
    getDb();

    const required = [
      "users",
      "sessions",
      "background_jobs",
      "threads",
      "site_maintenance",
      "admin_audit_log",
      SCHEMA_MIGRATIONS_TABLE,
    ];
    const dbFile = path.join(root, "data", "schema.db");
    assert(fs.existsSync(dbFile), "database file created");

    const sqlite = new Database(dbFile);
    try {
      const rows = sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>;
      const tables = new Set(rows.map((row) => row.name));
      for (const table of required) {
        assert(tables.has(table), `required table exists: ${table}`);
      }
      const applied = listAppliedMigrationIds(sqlite);
      assert(applied.includes("001_baseline"), "001_baseline recorded in schema_migrations");
      assert(applied.includes("002_room_members"), "002_room_members recorded in schema_migrations");
      assert(tables.has("room_members"), "required table exists: room_members");
      assert(
        applied.includes("003_title_episode_spans"),
        "003_title_episode_spans recorded in schema_migrations",
      );
      assert(tables.has("title_episode_spans"), "required table exists: title_episode_spans");
      assert(
        applied.includes("004_title_episode_spans_key"),
        "004_title_episode_spans_key recorded in schema_migrations",
      );
      const spanCols = (
        sqlite.prepare("PRAGMA table_info(title_episode_spans)").all() as Array<{ name: string }>
      ).map((c) => c.name);
      assert(spanCols.includes("title_key"), "title_episode_spans is keyed by title_key");
    } finally {
      sqlite.close();
    }

    closeDb();
    console.log("schema: all invariants passed");
  } finally {
    process.chdir(originalCwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

void main();
