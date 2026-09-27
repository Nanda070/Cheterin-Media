import type Database from "better-sqlite3";

/** One versioned SQLite migration (applied once, recorded in schema_migrations). */
export type Migration = {
  /** Stable id, e.g. `001_baseline`. Must be unique and ordered by registration. */
  id: string;
  description?: string;
  up: (sqlite: Database.Database) => void;
  /** Optional reverse step; baseline typically omits this — restore `.bak.pre-migrate.*` instead. */
  down?: (sqlite: Database.Database) => void;
};
