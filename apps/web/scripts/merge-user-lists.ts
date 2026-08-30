/**
 * Copy list entries from one user to another (by username), skipping duplicates.
 *
 * Usage (from apps/web):
 *   npx tsx scripts/merge-user-lists.ts --from Gurri --to Nanda
 *   npx tsx scripts/merge-user-lists.ts --from Gurri --to Nanda --dry-run
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

function arg(name: string): string | undefined {
  const flag = `--${name}`;
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1]!.startsWith("--")) {
    return process.argv[idx + 1];
  }
  const pref = `${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : undefined;
}

function usage(): never {
  console.error(
    "Usage: npx tsx scripts/merge-user-lists.ts --from <username> --to <username> [--dry-run]",
  );
  process.exit(1);
}

type ListRow = {
  shikimori_id: number;
  slug: string;
  title: string;
  poster: string | null;
  status: string;
  score: number | null;
  episodes_watched: number;
  episode_notifications: number | null;
};

function main() {
  const fromName = (arg("from") || "").trim();
  const toName = (arg("to") || "").trim();
  const dryRun = process.argv.includes("--dry-run");
  if (!fromName || !toName) usage();

  const dbPath =
    process.env.DATABASE_URL?.replace(/^file:/, "") ||
    path.join(webRoot, "data", "chetmedia.db");

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  const fromUser = sqlite
    .prepare(`SELECT id, username FROM users WHERE lower(username) = lower(?)`)
    .get(fromName) as { id: string; username: string } | undefined;
  const toUser = sqlite
    .prepare(`SELECT id, username FROM users WHERE lower(username) = lower(?)`)
    .get(toName) as { id: string; username: string } | undefined;

  if (!fromUser) {
    console.error(`Source user not found: ${fromName}`);
    process.exit(1);
  }
  if (!toUser) {
    console.error(`Target user not found: ${toName}`);
    process.exit(1);
  }

  const fromCount = (
    sqlite
      .prepare(`SELECT COUNT(*) AS c FROM user_lists WHERE user_id = ?`)
      .get(fromUser.id) as { c: number }
  ).c;
  const toCountBefore = (
    sqlite
      .prepare(`SELECT COUNT(*) AS c FROM user_lists WHERE user_id = ?`)
      .get(toUser.id) as { c: number }
  ).c;

  const existing = new Set<number>(
    (
      sqlite
        .prepare(`SELECT shikimori_id FROM user_lists WHERE user_id = ?`)
        .all(toUser.id) as Array<{ shikimori_id: number }>
    ).map((r) => r.shikimori_id),
  );

  const source = sqlite
    .prepare(
      `SELECT shikimori_id, slug, title, poster, status, score, episodes_watched, episode_notifications
       FROM user_lists WHERE user_id = ?`,
    )
    .all(fromUser.id) as ListRow[];

  const missing = source.filter((row) => !existing.has(row.shikimori_id));
  const now = Math.floor(Date.now() / 1000);

  console.log(
    JSON.stringify(
      {
        from: fromUser.username,
        to: toUser.username,
        fromTotal: fromCount,
        toBefore: toCountBefore,
        toCopy: missing.length,
        dryRun,
      },
      null,
      2,
    ),
  );

  if (dryRun || !missing.length) {
    sqlite.close();
    return;
  }

  const insert = sqlite.prepare(
    `INSERT INTO user_lists (
      id, user_id, shikimori_id, slug, title, poster, status, score,
      episodes_watched, episode_notifications, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const tx = sqlite.transaction((rows: ListRow[]) => {
    for (const row of rows) {
      insert.run(
        randomUUID(),
        toUser.id,
        row.shikimori_id,
        row.slug,
        row.title,
        row.poster,
        row.status,
        row.score,
        row.episodes_watched ?? 0,
        row.episode_notifications == null ? 1 : row.episode_notifications,
        now,
        now,
      );
    }
  });

  tx(missing);

  const toCountAfter = (
    sqlite
      .prepare(`SELECT COUNT(*) AS c FROM user_lists WHERE user_id = ?`)
      .get(toUser.id) as { c: number }
  ).c;

  console.log(
    JSON.stringify({ copied: missing.length, toAfter: toCountAfter }, null, 2),
  );
  sqlite.close();
}

main();
