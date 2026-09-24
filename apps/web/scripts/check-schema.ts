import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-schema-"));
const originalCwd = process.cwd();

async function main() {
  try {
    process.chdir(root);
    process.env.DATABASE_URL = `file:${path.join(root, "data", "schema.db")}`;
    const { closeDb, getDb } = await import("@/lib/db");
    const db = getDb();
    const required = [
      "users",
      "sessions",
      "background_jobs",
      "threads",
      "site_maintenance",
      "admin_audit_log",
    ];
    const rows = db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    );
    const tables = new Set(rows.map((row) => row.name));
    for (const table of required) assert(tables.has(table), `required table exists: ${table}`);
    assert(fs.existsSync(path.join(root, "data", "schema.db")), "database file created");
    closeDb();
    console.log("schema: all invariants passed");
  } finally {
    process.chdir(originalCwd);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

void main();