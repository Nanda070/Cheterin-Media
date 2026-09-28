/**
 * Invariant checks for SQLite vacuum / restore under traffic (security plan Phase F):
 *   - db_vacuum never calls closeDb()
 *   - vacuum helper runs checkpoint (+ optional VACUUM) on an open handle
 *   - open handle still usable after vacuum (no forced close/reopen)
 *   - restore route still requires maintenance + restartRequired
 *
 * Usage (from apps/web): npx tsx scripts/check-db-vacuum.ts
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { runDbVacuumOnConnection } from "../src/lib/db/vacuum";

let failed = 0;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    failed += 1;
    process.stderr.write(`FAIL: ${msg}\n`);
  } else {
    process.stdout.write(`ok: ${msg}\n`);
  }
}

const root = join(__dirname, "..");
const queuePath = join(root, "src", "lib", "jobs", "queue.ts");
const vacuumLibPath = join(root, "src", "lib", "db", "vacuum.ts");
const restoreRoutePath = join(root, "src", "app", "api", "admin", "db", "restore", "route.ts");
const dbIndexPath = join(root, "src", "lib", "db", "index.ts");

assert(existsSync(queuePath), "queue.ts exists");
assert(existsSync(vacuumLibPath), "lib/db/vacuum.ts exists");
assert(existsSync(restoreRoutePath), "restore route exists");

const queueSrc = readFileSync(queuePath, "utf8");
const vacuumStart = queueSrc.indexOf('if (type === "db_vacuum")');
assert(vacuumStart !== -1, "queue has db_vacuum branch");
const vacuumNext = queueSrc.indexOf('if (type === "', vacuumStart + 1);
assert(vacuumNext !== -1, "db_vacuum branch is bounded by next job type");
const vacuumBlock = queueSrc.slice(vacuumStart, vacuumNext);

assert(!vacuumBlock.includes("closeDb"), "db_vacuum block must not call closeDb");
assert(
  vacuumBlock.includes("runDbVacuumOnline"),
  "db_vacuum uses runDbVacuumOnline (open-handle path)",
);
assert(
  !/new Database\(/.test(vacuumBlock),
  "db_vacuum must not open a second Database for vacuum",
);

const vacuumLibSrc = readFileSync(vacuumLibPath, "utf8");
assert(
  !vacuumLibSrc.includes("closeDb"),
  "vacuum helper must not call closeDb",
);
assert(
  vacuumLibSrc.includes("wal_checkpoint"),
  "vacuum helper uses wal_checkpoint",
);
assert(vacuumLibSrc.includes('exec("VACUUM")') || vacuumLibSrc.includes("exec('VACUUM')"), "vacuum helper can run VACUUM");

const dbIndexSrc = readFileSync(dbIndexPath, "utf8");
assert(dbIndexSrc.includes("export function getSqlite"), "getSqlite is exported for online ops");

const restoreSrc = readFileSync(restoreRoutePath, "utf8");
assert(
  restoreSrc.includes("maintenance_required"),
  "restore still requires site_maintenance",
);
assert(
  restoreSrc.includes("restartRequired: true"),
  "restore response marks restartRequired",
);
assert(
  /restart|перезапуст/i.test(restoreSrc),
  "restore success message tells ops to restart web",
);

// Functional: vacuum on open handle; same connection still serves queries.
const workDir = mkdtempSync(join(tmpdir(), "chetmedia-vacuum-check-"));
const dbPath = join(workDir, "test.db");
try {
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)");
  db.prepare("INSERT INTO t (v) VALUES (?)").run("before");
  // Force some WAL activity then reclaim online.
  db.prepare("INSERT INTO t (v) VALUES (?)").run("wal");
  const result = runDbVacuumOnConnection(db, { checkpoint: "TRUNCATE", vacuum: true });
  assert(result.vacuumed === true, "runDbVacuumOnConnection reports vacuumed");
  const row = db.prepare("SELECT v FROM t WHERE id = 1").get() as { v: string } | undefined;
  assert(row?.v === "before", "open handle still readable after vacuum (no close)");
  db.prepare("INSERT INTO t (v) VALUES (?)").run("after");
  const count = db.prepare("SELECT COUNT(*) AS n FROM t").get() as { n: number };
  assert(count.n === 3, "open handle still writable after vacuum");
  const checkpointOnly = runDbVacuumOnConnection(db, { checkpoint: "PASSIVE", vacuum: false });
  assert(checkpointOnly.vacuumed === false, "checkpoint-only path skips VACUUM");
  db.close();
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

if (failed) {
  process.stderr.write(`\n${failed} check(s) failed\n`);
  process.exit(1);
}
process.stdout.write("\nall db-vacuum checks passed\n");
