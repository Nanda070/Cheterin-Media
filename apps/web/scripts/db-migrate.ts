/**
 * Explicit SQLite migrate (D14). Prefer this on deploy after a pre-migrate backup.
 *
 * Usage (from apps/web):
 *   npm run db:migrate
 *   npm run db:migrate -- --status
 *
 * Direction: up only (apply pending). No down/rollback SQL in this slice —
 * restore from the pre-deploy `.bak.pre-migrate.*` snapshot instead.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

function resolveDbPath(url = process.env.DATABASE_URL): string {
  const raw = (url || "").trim();
  let filePath = raw;
  if (filePath.startsWith("file:")) {
    filePath = filePath.slice("file:".length);
    if (filePath.startsWith("///")) filePath = filePath.slice(2);
  }
  if (!filePath) {
    return path.join(webRoot, "data", "chetmedia.db");
  }
  if (path.isAbsolute(filePath)) return path.normalize(filePath);
  return path.resolve(webRoot, filePath);
}

async function main() {
  const statusOnly = process.argv.includes("--status");
  const dbPath = resolveDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const {
    applyPendingMigrations,
    getMigrationStatus,
  } = await import("../src/lib/db/migrate");
  const { MIGRATIONS } = await import("../src/lib/db/migrations");

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  try {
    if (statusOnly) {
      const { applied, pending } = getMigrationStatus(sqlite);
      console.log(`db: ${dbPath}`);
      console.log(`registered: ${MIGRATIONS.length}`);
      console.log(`applied (${applied.length}): ${applied.join(", ") || "(none)"}`);
      console.log(
        `pending (${pending.length}): ${pending.map((m) => m.id).join(", ") || "(none)"}`,
      );
      return;
    }

    console.log(`db:migrate up — ${dbPath}`);
    const result = applyPendingMigrations(sqlite, {
      log: (msg) => console.log(msg),
    });
    console.log(
      `done: newly=${result.applied.length} previously=${result.alreadyApplied.length}`,
    );
  } finally {
    sqlite.close();
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
