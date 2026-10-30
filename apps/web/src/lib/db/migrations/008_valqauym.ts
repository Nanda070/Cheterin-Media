import type { Migration } from "./types";

/** Val Qauym link: membership cache, community tag, comment hold, attendance outbox. */
export const migration008Valqauym: Migration = {
  id: "008_valqauym",
  description: "users.valqauym_*, drop_nights/rooms.community, comments.held_*, valqauym_attendance",
  up(sqlite) {
    const addCols = (table: string, cols: Array<[string, string]>) => {
      const have = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
      for (const [name, ddl] of cols) {
        if (!have.some((c) => c.name === name)) {
          sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`);
        }
      }
    };
    addCols("users", [
      ["valqauym_member", "INTEGER NOT NULL DEFAULT 0"],
      ["valqauym_admin", "INTEGER NOT NULL DEFAULT 0"],
      ["valqauym_checked_at", "INTEGER"],
      ["show_valqauym_badge", "INTEGER NOT NULL DEFAULT 1"],
    ]);
    addCols("drop_nights", [
      ["community", "TEXT"],
      ["valqauym_reward", "INTEGER"],
    ]);
    addCols("rooms", [["community", "TEXT"]]);
    addCols("comments", [
      ["held_at", "INTEGER"],
      ["held_by", "TEXT"],
    ]);
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS valqauym_attendance (
        drop_id TEXT PRIMARY KEY,
        body TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        first_attempt_at INTEGER NOT NULL,
        next_attempt_at INTEGER NOT NULL,
        sent_at INTEGER,
        given_up_at INTEGER,
        last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS drop_nights_community ON drop_nights (community);
      CREATE INDEX IF NOT EXISTS rooms_community ON rooms (community);
    `);
  },
};
