import type { Migration } from "./types";

/**
 * 003 keyed the span cache by shikimori_id, but titles without one (new
 * AniLibria releases Shikimori cannot match, e.g. Edgerunners 2) never got
 * a row. Re-key by text (`s:<shikimori id>` or `c:<catalog id>`). The table is
 * a pure cache — dropping it only costs one re-probe per title.
 */
export const migration004TitleEpisodeSpansKey: Migration = {
  id: "004_title_episode_spans_key",
  description: "title_episode_spans: text title_key instead of shikimori_id",
  up(sqlite) {
    sqlite.exec(`
      DROP TABLE IF EXISTS title_episode_spans;
      CREATE TABLE title_episode_spans (
        title_key TEXT PRIMARY KEY NOT NULL,
        spans TEXT NOT NULL,
        playable INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  },
  down(sqlite) {
    sqlite.exec(`
      DROP TABLE IF EXISTS title_episode_spans;
      CREATE TABLE title_episode_spans (
        shikimori_id INTEGER PRIMARY KEY NOT NULL,
        spans TEXT NOT NULL,
        playable INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  },
};
