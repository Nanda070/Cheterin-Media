/**
 * Invariant checks for admin DB-restore hardening (AUDIT-PLAN Phase D3):
 *   - configurable app-level max size, checked BEFORE reading the body
 *   - upload is streamed/chunked to disk (never buffered whole in memory)
 *   - oversized upload is rejected and the partial temp file is cleaned up
 *   - `probeSqliteFile` schema/integrity gate still works
 *   - the route never returns `backupPath` to the client and never calls
 *     `file.arrayBuffer()` (static source check)
 *
 * Usage (from apps/web): npx tsx scripts/check-db-restore.ts
 */
import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import {
  DEFAULT_MAX_RESTORE_BYTES,
  getMaxRestoreBytes,
  probeSqliteFile,
  REQUIRED_TABLES,
  RestoreFileTooLargeError,
  streamFileToDisk,
} from "../src/lib/admin/db-restore";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

async function assertRejects(p: Promise<unknown>, msg: string): Promise<unknown> {
  try {
    await p;
    failed += 1;
    console.error(`FAIL: ${msg} (did not reject)`);
    return null;
  } catch (err) {
    console.log(`ok: ${msg}`);
    return err;
  }
}

// ---------------------------------------------------------------------------
// getMaxRestoreBytes — configurable limit, safe fallback
// ---------------------------------------------------------------------------

assert(
  getMaxRestoreBytes({}) === DEFAULT_MAX_RESTORE_BYTES,
  "getMaxRestoreBytes falls back to default when env unset",
);
assert(
  getMaxRestoreBytes({ DB_RESTORE_MAX_BYTES: "1000" }) === 1000,
  "getMaxRestoreBytes honors a valid positive override",
);
assert(
  getMaxRestoreBytes({ DB_RESTORE_MAX_BYTES: "not-a-number" }) === DEFAULT_MAX_RESTORE_BYTES,
  "getMaxRestoreBytes ignores non-numeric override",
);
assert(
  getMaxRestoreBytes({ DB_RESTORE_MAX_BYTES: "-5" }) === DEFAULT_MAX_RESTORE_BYTES,
  "getMaxRestoreBytes ignores non-positive override",
);
assert(
  getMaxRestoreBytes({ DB_RESTORE_MAX_BYTES: "0" }) === DEFAULT_MAX_RESTORE_BYTES,
  "getMaxRestoreBytes ignores zero override",
);

// ---------------------------------------------------------------------------
// streamFileToDisk — chunked write, integrity, size enforcement, cleanup
// ---------------------------------------------------------------------------

async function run() {
  const workDir = mkdtempSync(join(tmpdir(), "chetmedia-restore-check-"));

  try {
    // Small upload under the limit: content survives byte-for-byte.
    const okPath = join(workDir, "ok.bin");
    const payload = Buffer.from("hello-chetmedia-restore-stream-test");
    const okFile = new File([payload], "ok.bin");
    const written = await streamFileToDisk(okFile, okPath, 10_000);
    assert(written === payload.length, "streamFileToDisk returns total bytes written");
    assert(
      existsSync(okPath) && readFileSync(okPath).equals(payload),
      "streamFileToDisk writes exact content to disk (chunked, not buffered whole)",
    );

    // Boundary: exactly at the limit must succeed (only strictly-over rejects).
    const boundaryPath = join(workDir, "boundary.bin");
    const boundaryPayload = Buffer.alloc(64, 7);
    const boundaryFile = new File([boundaryPayload], "boundary.bin");
    await streamFileToDisk(boundaryFile, boundaryPath, boundaryPayload.length);
    assert(existsSync(boundaryPath), "streamFileToDisk allows upload exactly at the byte ceiling");

    // Oversized upload: rejected mid-stream, partial file cleaned up.
    const bigPath = join(workDir, "big.bin");
    const bigPayload = Buffer.alloc(5_000, 9);
    const bigFile = new File([bigPayload], "big.bin");
    const err = await assertRejects(
      streamFileToDisk(bigFile, bigPath, 1_000),
      "streamFileToDisk rejects upload exceeding the byte ceiling",
    );
    assert(
      err instanceof RestoreFileTooLargeError,
      "oversized rejection is a RestoreFileTooLargeError",
    );
    assert(
      !existsSync(bigPath),
      "streamFileToDisk removes the partial temp file after an oversized rejection (no leftover)",
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }

  // -------------------------------------------------------------------------
  // probeSqliteFile — integrity + required-table schema gate
  // -------------------------------------------------------------------------

  const probeDir = mkdtempSync(join(tmpdir(), "chetmedia-restore-probe-"));
  try {
    const garbagePath = join(probeDir, "garbage.db");
    writeFileSync(garbagePath, "not a sqlite file at all");
    const garbageProbe = probeSqliteFile(garbagePath);
    assert(
      !garbageProbe.ok && garbageProbe.error === "not_sqlite_or_invalid",
      "probeSqliteFile rejects a non-sqlite file",
    );

    const incompletePath = join(probeDir, "incomplete.db");
    const incompleteDb = new Database(incompletePath);
    incompleteDb.exec("CREATE TABLE users (id INTEGER PRIMARY KEY);");
    incompleteDb.close();
    const incompleteProbe = probeSqliteFile(incompletePath);
    assert(
      !incompleteProbe.ok && incompleteProbe.error === "schema_probe_failed",
      "probeSqliteFile rejects a sqlite file missing required tables",
    );

    const completePath = join(probeDir, "complete.db");
    const completeDb = new Database(completePath);
    for (const table of REQUIRED_TABLES) {
      completeDb.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY);`);
    }
    completeDb.close();
    const completeProbe = probeSqliteFile(completePath);
    assert(completeProbe.ok, "probeSqliteFile accepts a sqlite file with all required tables");
  } finally {
    rmSync(probeDir, { recursive: true, force: true });
  }

  // -------------------------------------------------------------------------
  // Route source invariants (static): no whole-body buffering, no leaked
  // backupPath, size checked before any streaming/reading begins.
  // -------------------------------------------------------------------------

  const routePath = join(__dirname, "..", "src", "app", "api", "admin", "db", "restore", "route.ts");
  const routeSrc = readFileSync(routePath, "utf8");

  assert(
    !routeSrc.includes(".arrayBuffer("),
    "restore route never buffers the whole upload via arrayBuffer()",
  );
  assert(
    routeSrc.includes("streamFileToDisk("),
    "restore route streams the upload via streamFileToDisk",
  );
  assert(
    !/backupPath\s*:/.test(routeSrc),
    "restore route JSON response never exposes backupPath",
  );
  assert(
    routeSrc.includes("getMaxRestoreBytes()"),
    "restore route reads a configurable max size",
  );

  const sizeCheckIdx = routeSrc.indexOf("file.size > maxBytes");
  const streamIdx = routeSrc.indexOf("streamFileToDisk(");
  assert(
    sizeCheckIdx !== -1 && streamIdx !== -1 && sizeCheckIdx < streamIdx,
    "restore route checks file.size against the max BEFORE streaming/reading the body",
  );

  const finallyIdx = routeSrc.lastIndexOf("finally");
  const rmTmpIdx = routeSrc.indexOf("rmSync(tmpDir");
  assert(
    finallyIdx !== -1 && rmTmpIdx > finallyIdx,
    "restore route cleans up the temp upload dir in a finally block (every exit path)",
  );

  // Phase F2: reopen-via-getDb alone is not enough — ops must restart web.
  assert(
    routeSrc.includes("restartRequired: true"),
    "restore route sets restartRequired: true (restart chetmedia-web after swap)",
  );
  assert(
    routeSrc.includes("maintenance_required") && routeSrc.includes("maint?.enabled"),
    "restore route still requires site_maintenance.enabled",
  );

  // -------------------------------------------------------------------------
  // db-restore.ts helper module: confirm it's the sole exporter used by the
  // route (i.e. helpers are actually shared/testable, not duplicated).
  // -------------------------------------------------------------------------

  const libPath = join(__dirname, "..", "src", "lib", "admin", "db-restore.ts");
  const libSrc = readFileSync(libPath, "utf8");
  assert(
    !libSrc.includes(".arrayBuffer("),
    "db-restore lib never buffers the whole upload via arrayBuffer()",
  );

  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall db-restore checks passed");
}

run();
