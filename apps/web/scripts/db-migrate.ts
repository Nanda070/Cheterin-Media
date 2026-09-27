/**
 * Explicit SQLite migrate (D14). Prefer this on deploy after a pre-migrate backup.
 *
 * Usage (from apps/web):
 *   npm run db:migrate
 *   npm run db:migrate -- --status
 *   npm run db:migrate -- --down
 *   npm run db:migrate -- down
 *
 * Direction: `up` applies pending migrations. `down` runs the last applied migration's
 * `down` when present; otherwise restore from the pre-deploy `.bak.pre-migrate.*` snapshot.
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

function wantsDown(argv: string[]): boolean {
  return argv.includes("--down") || argv.includes("down");
}

async function main() {
  const argv = process.argv.slice(2);
  const statusOnly = argv.includes("--status");
  const down = wantsDown(argv);
  const dbPath = resolveDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const {
    applyPendingMigrations,
    getMigrationStatus,
    rollbackLastMigration,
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
      console.log(
        "rollback: use `--down` when the last applied migration defines down; otherwise restore `.bak.pre-migrate.*`",
      );
      return;
    }

    if (down) {
      console.log(`db:migrate down — ${dbPath}`);
      const result = rollbackLastMigration(sqlite, {
        log: (msg) => console.log(msg),
      });
      if (result.ok) {
        console.log(`done: rolled back ${result.id}`);
        return;
      }
      if (result.reason === "none_applied") {
        console.log("nothing to roll back (no applied migrations)");
        return;
      }
      console.error(
        `Cannot roll back ${result.id}: no down SQL on this migration. ` +
          "Restore the SQLite file from your pre-migrate backup (`.bak.pre-migrate.*`) instead.",
      );
      process.exit(1);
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
