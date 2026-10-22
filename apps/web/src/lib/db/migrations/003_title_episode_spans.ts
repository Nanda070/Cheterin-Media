import type { Migration } from "./types";

/** Per-title playable episode span, fed by every resolve (title/TV/watch ceiling). */
export const migration003TitleEpisodeSpans: Migration = {
  id: "003_title_episode_spans",
  description: "title_episode_spans: last playable episode per provider",
  up(sqlite) {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS title_episode_spans (
        shikimori_id INTEGER PRIMARY KEY NOT NULL,
        spans TEXT NOT NULL,
        playable INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  },
  down(sqlite) {
    sqlite.exec(`DROP TABLE IF EXISTS title_episode_spans;`);
  },
};
