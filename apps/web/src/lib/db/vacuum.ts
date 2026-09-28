import type Database from "better-sqlite3";
import { getSqlite } from "./index";

export type WalCheckpointMode = "PASSIVE" | "FULL" | "RESTART" | "TRUNCATE";

export type DbVacuumOptions = {
  /** Default TRUNCATE — reclaim WAL under the open handle. */
  checkpoint?: WalCheckpointMode;
  /** Default true. Set false for checkpoint-only (lighter online pass). */
  vacuum?: boolean;
};

export type DbVacuumResult = {
  checkpoint: unknown;
  vacuumed: boolean;
};

/**
 * Online SQLite maintenance on an already-open connection.
 * Never closes the handle — dropping the process singleton under live traffic
 * races reopen vs auth/catalog requests.
 */
export function runDbVacuumOnConnection(
  sqlite: Database.Database,
  opts: DbVacuumOptions = {},
): DbVacuumResult {
  const mode = opts.checkpoint ?? "TRUNCATE";
  const checkpoint = sqlite.pragma(`wal_checkpoint(${mode})`);
  const doVacuum = opts.vacuum !== false;
  if (doVacuum) {
    sqlite.exec("VACUUM");
  }
  return { checkpoint, vacuumed: doVacuum };
}

/**
 * Nightly / ops path: checkpoint (+ optional VACUUM) on the process singleton.
 * Prefer the 03–05 MSK window (enforced by the job). Full offline VACUUM with
 * maintenance on remains available as a manual playbook — see TECHNICAL §24a.
 */
export function runDbVacuumOnline(opts: DbVacuumOptions = {}): DbVacuumResult {
  return runDbVacuumOnConnection(getSqlite(), opts);
}
