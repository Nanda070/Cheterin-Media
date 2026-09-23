import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;
let _sqlite: Database.Database | null = null;
let _resolvedDbPath: string | null = null;

/**
 * Resolve DATABASE_URL to an absolute SQLite path.
 * Supports file:./data/…, file:/abs/…, bare relative/absolute paths.
 * Relative paths resolve against process.cwd() (apps/web for Next + npm scripts).
 */
export function resolveDbPath(url = process.env.DATABASE_URL): string {
  const raw = (url || "").trim();
  let filePath = raw;
  if (filePath.startsWith("file:")) {
    filePath = filePath.slice("file:".length);
    // file:///abs/path → /abs/path
    if (filePath.startsWith("///")) filePath = filePath.slice(2);
  }
  if (!filePath) {
    return path.join(process.cwd(), "data", "chetmedia.db");
  }
  if (path.isAbsolute(filePath)) return path.normalize(filePath);
  return path.resolve(process.cwd(), filePath);
}

export function getDbPath() {
  if (!_resolvedDbPath) _resolvedDbPath = resolveDbPath();
  return _resolvedDbPath;
}

export function getUploadsDir(...parts: string[]) {
  const dir = path.join(process.cwd(), "data", "uploads", ...parts);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function columnExists(sqlite: Database.Database, table: string, column: string) {
  const rows = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.some((r) => r.name === column);
}

function addColumnIfMissing(
  sqlite: Database.Database,
  table: string,
  column: string,
  ddl: string,
) {
  if (!columnExists(sqlite, table, column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

/** Run only after referenced columns exist (CREATE TABLE IF NOT EXISTS won't alter old tables). */
function createIndexIfMissing(sqlite: Database.Database, sql: string) {
  sqlite.exec(sql);
}

function ensureSchema(sqlite: Database.Database) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT,
      bio TEXT,
      avatar_url TEXT,
      discord_id TEXT,
      telegram_id TEXT,
      telegram_username TEXT,
      telegram_2fa_enabled INTEGER NOT NULL DEFAULT 0,
      telegram_episode_notifications INTEGER NOT NULL DEFAULT 0,
      discord_episode_notifications INTEGER NOT NULL DEFAULT 0,
      external_episode_notifications INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'user',
      banned INTEGER NOT NULL DEFAULT 0,
      banned_at INTEGER,
      adult_content INTEGER NOT NULL DEFAULT 0,
      email_verified_at INTEGER,
      email_pending TEXT,
      totp_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      totp_backup_codes TEXT,
      hidden_default_lists TEXT,
      activity_visible TEXT NOT NULL DEFAULT 'friends',
      shikimori_username TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_change_tokens (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS email_otp (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_email_otp_email ON email_otp(email);
    CREATE INDEX IF NOT EXISTS idx_email_otp_created ON email_otp(created_at);

    CREATE TABLE IF NOT EXISTS user_lists (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shikimori_id INTEGER NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      poster TEXT,
      status TEXT NOT NULL,
      score INTEGER,
      episodes_watched INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS user_lists_user_anime ON user_lists(user_id, shikimori_id);
    CREATE INDEX IF NOT EXISTS idx_user_lists_user_status ON user_lists(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_user_lists_user_updated ON user_lists(user_id, updated_at);

    CREATE TABLE IF NOT EXISTS user_categories (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS user_categories_user_slug ON user_categories(user_id, slug);

    CREATE TABLE IF NOT EXISTS user_category_items (
      id TEXT PRIMARY KEY NOT NULL,
      category_id TEXT NOT NULL REFERENCES user_categories(id) ON DELETE CASCADE,
      shikimori_id INTEGER NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      poster TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS user_category_items_unique ON user_category_items(category_id, shikimori_id);

    CREATE TABLE IF NOT EXISTS episode_progress (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shikimori_id INTEGER NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      poster TEXT,
      episode INTEGER NOT NULL,
      seconds INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS progress_user_anime ON episode_progress(user_id, shikimori_id);
    CREATE INDEX IF NOT EXISTS idx_progress_user_updated ON episode_progress(user_id, updated_at);

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shikimori_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      episode INTEGER,
      timestamp_seconds INTEGER,
      slug TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS comment_reports (
      id TEXT PRIMARY KEY NOT NULL,
      comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL,
      resolved_at INTEGER,
      resolved_by TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS comment_reports_unique ON comment_reports(comment_id, reporter_id);
    CREATE INDEX IF NOT EXISTS idx_comment_reports_status ON comment_reports(status);

    CREATE TABLE IF NOT EXISTS ratings (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shikimori_id INTEGER NOT NULL,
      score INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ratings_user_anime ON ratings(user_id, shikimori_id);

    CREATE TABLE IF NOT EXISTS friendships (
      id TEXT PRIMARY KEY NOT NULL,
      requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair ON friendships(requester_id, addressee_id);

    CREATE TABLE IF NOT EXISTS user_follows (
      id TEXT PRIMARY KEY NOT NULL,
      follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS user_follows_pair ON user_follows(follower_id, following_id);
    CREATE INDEX IF NOT EXISTS idx_user_follows_following ON user_follows(following_id);

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY NOT NULL,
      code TEXT NOT NULL UNIQUE,
      host_id TEXT,
      host_name TEXT NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      shikimori_id INTEGER NOT NULL,
      episode INTEGER NOT NULL DEFAULT 1,
      playing INTEGER NOT NULL DEFAULT 0,
      current_time REAL NOT NULL DEFAULT 0,
      sync_revision INTEGER NOT NULL DEFAULT 0,
      cinema_mode INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_queue (
      id TEXT PRIMARY KEY NOT NULL,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      shikimori_id INTEGER NOT NULL,
      episode INTEGER NOT NULL DEFAULT 1,
      position INTEGER NOT NULL DEFAULT 0,
      added_by TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_room_queue_room ON room_queue(room_id, position);

    CREATE TABLE IF NOT EXISTS room_reactions (
      id TEXT PRIMARY KEY NOT NULL,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      sender TEXT NOT NULL,
      emoji TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_room_reactions_room ON room_reactions(room_id, created_at);

    CREATE TABLE IF NOT EXISTS room_messages (
      id TEXT PRIMARY KEY NOT NULL,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_mutes (
      id TEXT PRIMARY KEY NOT NULL,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      nickname TEXT NOT NULL,
      muted_by TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS room_mutes_room_nick ON room_mutes(room_id, nickname);

    CREATE TABLE IF NOT EXISTS ban_audit_log (
      id TEXT PRIMARY KEY NOT NULL,
      actor_id TEXT NOT NULL,
      actor_username TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_username TEXT NOT NULL,
      action TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ban_audit_created ON ban_audit_log(created_at);

    CREATE TABLE IF NOT EXISTS shorts (
      id TEXT PRIMARY KEY NOT NULL,
      public_id TEXT NOT NULL UNIQUE,
      platform TEXT NOT NULL DEFAULT 'youtube',
      external_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT,
      thumb_url TEXT,
      duration_sec INTEGER,
      tags_json TEXT,
      channel_id TEXT,
      channel_title TEXT,
      shikimori_id INTEGER,
      anime_slug TEXT,
      anime_title TEXT,
      match_score REAL,
      status TEXT NOT NULL DEFAULT 'published',
      published_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      disabled_by TEXT,
      disabled_reason TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS shorts_external ON shorts(platform, external_id);
    CREATE INDEX IF NOT EXISTS idx_shorts_status_published ON shorts(status, published_at);
    CREATE INDEX IF NOT EXISTS idx_shorts_public_id ON shorts(public_id);

    CREATE TABLE IF NOT EXISTS short_reports (
      id TEXT PRIMARY KEY NOT NULL,
      short_id TEXT NOT NULL REFERENCES shorts(id) ON DELETE CASCADE,
      public_id TEXT NOT NULL,
      reporter_user_id TEXT,
      reason TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL,
      resolved_at INTEGER,
      resolved_by TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_short_reports_status ON short_reports(status);
    CREATE INDEX IF NOT EXISTS idx_short_reports_short ON short_reports(short_id);

    CREATE TABLE IF NOT EXISTS shorts_settings (
      id TEXT PRIMARY KEY NOT NULL,
      crawl_enabled INTEGER NOT NULL DEFAULT 0,
      crawl_hour_msk INTEGER NOT NULL DEFAULT 10,
      crawl_minute_msk INTEGER NOT NULL DEFAULT 0,
      last_crawl_date_msk TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY NOT NULL,
      public_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      thumbnail_url TEXT,
      author_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_username TEXT NOT NULL,
      author_display_name TEXT,
      status TEXT NOT NULL DEFAULT 'published',
      pinned INTEGER NOT NULL DEFAULT 0,
      discord_message_id TEXT,
      published_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_threads_status_published ON threads(status, published_at);
    CREATE INDEX IF NOT EXISTS idx_threads_public_id ON threads(public_id);

    CREATE TABLE IF NOT EXISTS content_reactions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      emoji TEXT NOT NULL DEFAULT '❤️',
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS content_reactions_unique
      ON content_reactions(user_id, target_type, target_id, emoji);
    CREATE INDEX IF NOT EXISTS idx_content_reactions_target
      ON content_reactions(target_type, target_id);

    CREATE TABLE IF NOT EXISTS background_jobs (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL,
      payload TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      scheduled_at INTEGER NOT NULL,
      started_at INTEGER,
      finished_at INTEGER,
      lease_until INTEGER,
      worker_id TEXT,
      dedupe_key TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_background_jobs_status
      ON background_jobs(status, scheduled_at);

    CREATE TABLE IF NOT EXISTS feature_flags (
      key TEXT PRIMARY KEY NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      rollout_percent INTEGER NOT NULL DEFAULT 100,
      updated_at INTEGER NOT NULL,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS shikimori_oauth_tokens (
      user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      shikimori_user_id INTEGER NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT,
      expires_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resolve_cache (
      cache_key TEXT PRIMARY KEY NOT NULL,
      body TEXT NOT NULL,
      status INTEGER NOT NULL DEFAULT 200,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_resolve_cache_expires ON resolve_cache(expires_at);

    CREATE TABLE IF NOT EXISTS resolve_metrics (
      id TEXT PRIMARY KEY NOT NULL,
      latency_ms INTEGER NOT NULL,
      status INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_resolve_metrics_created ON resolve_metrics(created_at);

    CREATE TABLE IF NOT EXISTS catalog_metrics (
      id TEXT PRIMARY KEY NOT NULL,
      snapshot_hits INTEGER NOT NULL DEFAULT 0,
      snapshot_misses INTEGER NOT NULL DEFAULT 0,
      gateway_502 INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS anime_skip_marks (
      id TEXT PRIMARY KEY NOT NULL,
      shikimori_id INTEGER NOT NULL,
      episode INTEGER,
      opening_end INTEGER,
      ending_start INTEGER,
      created_by TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS anime_skip_marks_unique
      ON anime_skip_marks(shikimori_id, episode);

    CREATE TABLE IF NOT EXISTS search_history (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      query TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_search_history_user ON search_history(user_id, created_at);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      href TEXT,
      dedupe_key TEXT NOT NULL,
      read_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS notifications_user_dedupe
      ON notifications(user_id, dedupe_key);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created
      ON notifications(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
      ON notifications(user_id, read_at);

    CREATE TABLE IF NOT EXISTS external_notification_deliveries (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      delivered_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS external_notification_delivery_dedupe
      ON external_notification_deliveries(user_id, channel, dedupe_key);

    CREATE TABLE IF NOT EXISTS telegram_two_factor_codes (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_telegram_two_factor_user
      ON telegram_two_factor_codes(user_id, created_at);

    CREATE TABLE IF NOT EXISTS login_totp_challenges (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_login_totp_challenges_user
      ON login_totp_challenges(user_id, created_at);

    CREATE TABLE IF NOT EXISTS telegram_link_codes (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_telegram_link_user
      ON telegram_link_codes(user_id, created_at);

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      details TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL,
      resolved_at INTEGER,
      resolved_by TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS reports_reporter_target
      ON reports(target_type, target_id, reporter_id);
    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);

    CREATE TABLE IF NOT EXISTS user_streaks (
      user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      current_streak INTEGER NOT NULL DEFAULT 0,
      longest_streak INTEGER NOT NULL DEFAULT 0,
      last_active_date TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_invites (
      id TEXT PRIMARY KEY NOT NULL,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      code TEXT NOT NULL UNIQUE,
      created_by TEXT,
      max_uses INTEGER NOT NULL DEFAULT 1,
      use_count INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS room_invites_code ON room_invites(code);
    CREATE INDEX IF NOT EXISTS idx_room_invites_room ON room_invites(room_id);

    CREATE TABLE IF NOT EXISTS anime_episode_cursors (
      key TEXT PRIMARY KEY NOT NULL,
      shikimori_id INTEGER,
      slug TEXT,
      title TEXT NOT NULL,
      poster TEXT,
      episodes_known INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drop_nights (
      id TEXT PRIMARY KEY NOT NULL,
      public_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      slug TEXT NOT NULL,
      shikimori_id INTEGER NOT NULL,
      episode INTEGER NOT NULL DEFAULT 1,
      poster TEXT,
      starts_at INTEGER NOT NULL,
      room_code TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled',
      created_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_drop_nights_starts ON drop_nights(starts_at);
    CREATE INDEX IF NOT EXISTS idx_drop_nights_status ON drop_nights(status);

    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id TEXT PRIMARY KEY NOT NULL,
      actor_id TEXT NOT NULL,
      actor_username TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT,
      details TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at);

    CREATE TABLE IF NOT EXISTS provider_overrides (
      shikimori_id INTEGER PRIMARY KEY NOT NULL,
      anilibria_id TEXT,
      kodik_id TEXT,
      alloha_id TEXT,
      collaps_id TEXT,
      notes TEXT,
      updated_by TEXT,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS episode_ordinal_maps (
      id TEXT PRIMARY KEY NOT NULL,
      shikimori_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      provider_ordinal INTEGER NOT NULL,
      canonical_episode INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS episode_ordinal_unique
      ON episode_ordinal_maps(shikimori_id, provider, provider_ordinal);

    CREATE TABLE IF NOT EXISTS dmca_tickets (
      id TEXT PRIMARY KEY NOT NULL,
      email TEXT NOT NULL,
      claimant TEXT NOT NULL,
      work_title TEXT NOT NULL,
      urls TEXT NOT NULL,
      details TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      resolved_by TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_dmca_status ON dmca_tickets(status, created_at);

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY NOT NULL,
      public_id TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_note TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      resolved_by TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id);

    CREATE TABLE IF NOT EXISTS skip_mark_votes (
      id TEXT PRIMARY KEY NOT NULL,
      shikimori_id INTEGER NOT NULL,
      episode INTEGER,
      kind TEXT NOT NULL,
      seconds INTEGER NOT NULL,
      user_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS skip_mark_votes_user
      ON skip_mark_votes(shikimori_id, episode, kind, user_id);

    CREATE TABLE IF NOT EXISTS notify_delivery_log (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT,
      channel TEXT NOT NULL,
      dedupe_key TEXT,
      ok INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notify_delivery_created ON notify_delivery_log(created_at);

    CREATE TABLE IF NOT EXISTS catalog_refresh_diffs (
      id TEXT PRIMARY KEY NOT NULL,
      summary TEXT NOT NULL,
      added_json TEXT,
      removed_json TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS title_quarantine (
      shikimori_id INTEGER PRIMARY KEY NOT NULL,
      slug TEXT,
      reason TEXT,
      fail_count INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS franchise_voice_prefs (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      franchise_id TEXT NOT NULL,
      voice TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS franchise_voice_user
      ON franchise_voice_prefs(user_id, franchise_id);

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_comments_anime ON comments(shikimori_id);
    CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(code);
    CREATE INDEX IF NOT EXISTS idx_user_categories_user ON user_categories(user_id);
    CREATE INDEX IF NOT EXISTS idx_category_items_cat ON user_category_items(category_id);
    CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON friendships(addressee_id, status);
  `);

  // Safe upgrades for existing local/prod DBs (CREATE TABLE IF NOT EXISTS is a no-op).
  addColumnIfMissing(sqlite, "users", "bio", "bio TEXT");
  addColumnIfMissing(sqlite, "users", "avatar_url", "avatar_url TEXT");
  addColumnIfMissing(sqlite, "users", "discord_id", "discord_id TEXT");
  addColumnIfMissing(sqlite, "users", "telegram_id", "telegram_id TEXT");
  addColumnIfMissing(sqlite, "users", "telegram_username", "telegram_username TEXT");
  addColumnIfMissing(
    sqlite,
    "users",
    "telegram_2fa_enabled",
    "telegram_2fa_enabled INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "external_episode_notifications",
    "external_episode_notifications INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "telegram_episode_notifications",
    "telegram_episode_notifications INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "discord_episode_notifications",
    "discord_episode_notifications INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "browser_episode_notifications",
    "browser_episode_notifications INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "user_lists",
    "episode_notifications",
    "episode_notifications INTEGER NOT NULL DEFAULT 1",
  );
  // One-time copy from the legacy combined flag into per-channel flags.
  sqlite.exec(`
    UPDATE users
    SET telegram_episode_notifications = 1,
        discord_episode_notifications = 1
    WHERE external_episode_notifications = 1
      AND telegram_episode_notifications = 0
      AND discord_episode_notifications = 0
  `);
  createIndexIfMissing(
    sqlite,
    "CREATE UNIQUE INDEX IF NOT EXISTS users_telegram_id_unique ON users(telegram_id) WHERE telegram_id IS NOT NULL",
  );
  addColumnIfMissing(sqlite, "users", "role", "role TEXT NOT NULL DEFAULT 'user'");
  addColumnIfMissing(sqlite, "users", "banned", "banned INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "users", "banned_at", "banned_at INTEGER");
  addColumnIfMissing(sqlite, "users", "email_verified_at", "email_verified_at INTEGER");
  addColumnIfMissing(sqlite, "users", "email_pending", "email_pending TEXT");
  addColumnIfMissing(sqlite, "users", "totp_secret", "totp_secret TEXT");
  addColumnIfMissing(sqlite, "users", "totp_enabled", "totp_enabled INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "users", "totp_backup_codes", "totp_backup_codes TEXT");
  addColumnIfMissing(sqlite, "users", "hidden_default_lists", "hidden_default_lists TEXT");
  addColumnIfMissing(
    sqlite,
    "users",
    "adult_content",
    "adult_content INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "activity_visible",
    "activity_visible TEXT NOT NULL DEFAULT 'friends'",
  );
  addColumnIfMissing(sqlite, "users", "shikimori_username", "shikimori_username TEXT");
  addColumnIfMissing(sqlite, "users", "shikimori_user_id", "shikimori_user_id INTEGER");
  addColumnIfMissing(sqlite, "users", "profile_pinned_quote", "profile_pinned_quote TEXT");
  addColumnIfMissing(sqlite, "users", "profile_pinned_title", "profile_pinned_title TEXT");
  addColumnIfMissing(sqlite, "users", "profile_pinned_slug", "profile_pinned_slug TEXT");
  addColumnIfMissing(
    sqlite,
    "users",
    "profile_pinned_shikimori_id",
    "profile_pinned_shikimori_id INTEGER",
  );
  addColumnIfMissing(sqlite, "users", "profile_banner_url", "profile_banner_url TEXT");
  addColumnIfMissing(sqlite, "users", "profile_accent", "profile_accent TEXT");
  addColumnIfMissing(
    sqlite,
    "users",
    "ui_density",
    "ui_density TEXT NOT NULL DEFAULT 'comfort'",
  );
  addColumnIfMissing(sqlite, "users", "showcase_badges", "showcase_badges TEXT");
  addColumnIfMissing(sqlite, "sessions", "user_agent", "user_agent TEXT");
  addColumnIfMissing(sqlite, "sessions", "ip", "ip TEXT");
  addColumnIfMissing(sqlite, "sessions", "last_seen_at", "last_seen_at INTEGER");
  addColumnIfMissing(
    sqlite,
    "feature_flags",
    "rollout_percent",
    "rollout_percent INTEGER NOT NULL DEFAULT 100",
  );
  addColumnIfMissing(sqlite, "threads", "pinned", "pinned INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "comments", "episode", "episode INTEGER");
  addColumnIfMissing(sqlite, "comments", "timestamp_seconds", "timestamp_seconds INTEGER");
  addColumnIfMissing(sqlite, "comments", "slug", "slug TEXT");
  // Must run after comments.episode exists — old DBs lack the column; indexing earlier threw
  // SqliteError: no such column: episode during getDb() (root layout /_not-found prerender).
  createIndexIfMissing(
    sqlite,
    "CREATE INDEX IF NOT EXISTS idx_comments_episode ON comments(shikimori_id, episode)",
  );
  addColumnIfMissing(
    sqlite,
    "episode_progress",
    "episode",
    "episode INTEGER NOT NULL DEFAULT 1",
  );
  addColumnIfMissing(
    sqlite,
    "episode_progress",
    "seconds",
    "seconds INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "episode_progress", "poster", "poster TEXT");
  addColumnIfMissing(
    sqlite,
    "rooms",
    "episode",
    "episode INTEGER NOT NULL DEFAULT 1",
  );
  addColumnIfMissing(
    sqlite,
    "rooms",
    "sync_revision",
    "sync_revision INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "rooms",
    "cinema_mode",
    "cinema_mode INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "room_queue",
    "episode",
    "episode INTEGER NOT NULL DEFAULT 1",
  );
  addColumnIfMissing(sqlite, "anime_skip_marks", "episode", "episode INTEGER");
  addColumnIfMissing(sqlite, "users", "notify_quiet_start_min", "notify_quiet_start_min INTEGER");
  addColumnIfMissing(sqlite, "users", "notify_quiet_end_min", "notify_quiet_end_min INTEGER");
  addColumnIfMissing(
    sqlite,
    "users",
    "notify_digest_enabled",
    "notify_digest_enabled INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "users", "notify_muted", "notify_muted INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "users", "last_telegram_delivery", "last_telegram_delivery TEXT");
  addColumnIfMissing(sqlite, "users", "last_discord_delivery", "last_discord_delivery TEXT");
  addColumnIfMissing(sqlite, "users", "legal_ack_version", "legal_ack_version INTEGER");
  addColumnIfMissing(
    sqlite,
    "rooms",
    "last_viewer_count",
    "last_viewer_count INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "rooms", "kill_reason", "kill_reason TEXT");
  addColumnIfMissing(sqlite, "drop_nights", "trailer_url", "trailer_url TEXT");
  addColumnIfMissing(sqlite, "resolve_metrics", "provider", "provider TEXT");
  addColumnIfMissing(sqlite, "resolve_metrics", "slug", "slug TEXT");
  addColumnIfMissing(sqlite, "resolve_metrics", "shikimori_id", "shikimori_id INTEGER");
  addColumnIfMissing(sqlite, "resolve_cache", "slug", "slug TEXT");
  addColumnIfMissing(sqlite, "resolve_cache", "shikimori_id", "shikimori_id INTEGER");

  // 2026-09-04 feature pack — additive only.
  addColumnIfMissing(
    sqlite,
    "users",
    "profile_card_skin",
    "profile_card_skin TEXT NOT NULL DEFAULT 'poster'",
  );
  addColumnIfMissing(sqlite, "users", "profile_pinned_party_kind", "profile_pinned_party_kind TEXT");
  addColumnIfMissing(sqlite, "users", "profile_pinned_party_ref", "profile_pinned_party_ref TEXT");
  addColumnIfMissing(sqlite, "users", "player_keybinds", "player_keybinds TEXT");
  addColumnIfMissing(sqlite, "users", "blacklist_genres", "blacklist_genres TEXT");
  addColumnIfMissing(sqlite, "users", "blacklist_titles", "blacklist_titles TEXT");
  addColumnIfMissing(sqlite, "users", "auto_watch_minutes", "auto_watch_minutes INTEGER");
  addColumnIfMissing(sqlite, "users", "backup_email", "backup_email TEXT");
  addColumnIfMissing(
    sqlite,
    "users",
    "login_alerts_enabled",
    "login_alerts_enabled INTEGER NOT NULL DEFAULT 1",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "shikimori_daily_sync",
    "shikimori_daily_sync INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "users", "upload_ban_until", "upload_ban_until INTEGER");
  addColumnIfMissing(sqlite, "users", "upload_throttle_until", "upload_throttle_until INTEGER");
  addColumnIfMissing(
    sqlite,
    "users",
    "list_activity_visible",
    "list_activity_visible TEXT NOT NULL DEFAULT 'friends'",
  );
  addColumnIfMissing(sqlite, "rooms", "is_club", "is_club INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "rooms", "club_franchise", "club_franchise TEXT");
  addColumnIfMissing(sqlite, "rooms", "club_schedule", "club_schedule TEXT");
  addColumnIfMissing(sqlite, "rooms", "club_listed", "club_listed INTEGER NOT NULL DEFAULT 0");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS support_reply_templates (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS upload_abuse_events (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_upload_abuse_user_time
      ON upload_abuse_events(user_id, created_at);
    CREATE TABLE IF NOT EXISTS room_online_hourly (
      bucket_hour INTEGER PRIMARY KEY NOT NULL,
      total_viewers INTEGER NOT NULL DEFAULT 0,
      room_count INTEGER NOT NULL DEFAULT 0,
      sample_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS list_activity_events (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      status TEXT,
      shikimori_id INTEGER NOT NULL,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      poster TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_list_activity_user_time
      ON list_activity_events(user_id, created_at);
    CREATE TABLE IF NOT EXISTS season_pass_progress (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      season_id TEXT NOT NULL,
      xp INTEGER NOT NULL DEFAULT 0,
      badges_json TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS season_pass_user_season
      ON season_pass_progress(user_id, season_id);
    CREATE TABLE IF NOT EXISTS vibe_sessions (
      id TEXT PRIMARY KEY NOT NULL,
      code TEXT NOT NULL UNIQUE,
      host_user_id TEXT,
      mood TEXT,
      payload_json TEXT,
      result_slug TEXT,
      result_title TEXT,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vibe_session_members (
      id TEXT PRIMARY KEY NOT NULL,
      session_id TEXT NOT NULL REFERENCES vibe_sessions(id) ON DELETE CASCADE,
      user_id TEXT,
      display_label TEXT NOT NULL,
      mood_vote TEXT,
      joined_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS vibe_members_session_user
      ON vibe_session_members(session_id, user_id);
    CREATE TABLE IF NOT EXISTS user_party_history (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      ref TEXT NOT NULL,
      title TEXT NOT NULL,
      slug TEXT,
      is_public INTEGER NOT NULL DEFAULT 1,
      joined_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS user_party_history_unique
      ON user_party_history(user_id, kind, ref);
  `);

  // 2026-09-04 mega pack — additive columns + tables.
  addColumnIfMissing(
    sqlite,
    "users",
    "hide_completed_catalog",
    "hide_completed_catalog INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "users", "parental_pin_hash", "parental_pin_hash TEXT");
  addColumnIfMissing(sqlite, "users", "guest_mode", "guest_mode INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "users", "traffic_cap_gb", "traffic_cap_gb REAL");
  addColumnIfMissing(sqlite, "users", "cdn_policy", "cdn_policy TEXT NOT NULL DEFAULT 'quality'");
  addColumnIfMissing(sqlite, "users", "weekly_ep_goal", "weekly_ep_goal INTEGER");
  addColumnIfMissing(
    sqlite,
    "users",
    "weekly_ep_progress",
    "weekly_ep_progress INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "users", "weekly_ep_week_key", "weekly_ep_week_key TEXT");
  addColumnIfMissing(sqlite, "users", "is_patron", "is_patron INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "users", "patron_badge", "patron_badge TEXT");
  addColumnIfMissing(sqlite, "users", "active_profile_id", "active_profile_id TEXT");
  addColumnIfMissing(sqlite, "users", "clan_id", "clan_id TEXT");
  addColumnIfMissing(sqlite, "users", "earned_titles", "earned_titles TEXT");
  addColumnIfMissing(
    sqlite,
    "users",
    "leaderboard_opt_in",
    "leaderboard_opt_in INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "users", "abuse_score", "abuse_score INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "users", "referral_code", "referral_code TEXT");
  addColumnIfMissing(sqlite, "users", "referred_by", "referred_by TEXT");
  addColumnIfMissing(sqlite, "users", "quiet_catalog", "quiet_catalog INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(
    sqlite,
    "users",
    "comments_shadow_banned",
    "comments_shadow_banned INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "comments", "is_spoiler", "is_spoiler INTEGER NOT NULL DEFAULT 0");
  addColumnIfMissing(sqlite, "comments", "quote_of_id", "quote_of_id TEXT");
  sqlite.exec(
    `CREATE INDEX IF NOT EXISTS idx_comments_quote_of ON comments(quote_of_id)`,
  );
  addColumnIfMissing(sqlite, "rooms", "visibility", "visibility TEXT NOT NULL DEFAULT 'public'");
  addColumnIfMissing(sqlite, "rooms", "roles_json", "roles_json TEXT");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS editorial_challenges (
      id TEXT PRIMARY KEY NOT NULL,
      week_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT,
      target_slug TEXT,
      badge_label TEXT NOT NULL DEFAULT 'Челлендж недели',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS challenge_completions (
      id TEXT PRIMARY KEY NOT NULL,
      challenge_id TEXT NOT NULL REFERENCES editorial_challenges(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      UNIQUE(challenge_id, user_id)
    );
  `);

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS curated_collections (
      id TEXT PRIMARY KEY NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT,
      cover_url TEXT,
      items_json TEXT NOT NULL DEFAULT '[]',
      published INTEGER NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS episode_bookmarks (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      shikimori_id INTEGER,
      episode INTEGER NOT NULL,
      seconds INTEGER NOT NULL,
      note TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS episode_bookmarks_unique
      ON episode_bookmarks(user_id, slug, episode, seconds);
    CREATE TABLE IF NOT EXISTS rebuffer_stats (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT,
      slug TEXT NOT NULL,
      episode INTEGER NOT NULL,
      provider TEXT,
      rebuffer_count INTEGER NOT NULL DEFAULT 0,
      rebuffer_ms INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS room_queue_votes (
      id TEXT PRIMARY KEY NOT NULL,
      queue_item_id TEXT NOT NULL REFERENCES room_queue(id) ON DELETE CASCADE,
      voter_key TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS room_queue_votes_unique
      ON room_queue_votes(queue_item_id, voter_key);
    CREATE TABLE IF NOT EXISTS room_highlights (
      id TEXT PRIMARY KEY NOT NULL,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      events_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS drop_tournaments (
      id TEXT PRIMARY KEY NOT NULL,
      public_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      bracket_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'open',
      drop_night_id TEXT,
      created_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account_profiles (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'me',
      avatar_url TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS clans (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      bio TEXT,
      member_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS webauthn_credentials (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      credential_id TEXT NOT NULL UNIQUE,
      public_key TEXT NOT NULL,
      counter INTEGER NOT NULL DEFAULT 0,
      device_name TEXT,
      transports TEXT,
      backed_up INTEGER NOT NULL DEFAULT 0,
      device_type TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS webauthn_challenges (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      challenge TEXT NOT NULL,
      type TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expires
      ON webauthn_challenges(expires_at);
    CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_user
      ON webauthn_credentials(user_id);
    CREATE TABLE IF NOT EXISTS schedule_day_subs (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      weekday INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS schedule_day_subs_unique
      ON schedule_day_subs(user_id, weekday);
    CREATE TABLE IF NOT EXISTS slug_watch_counters (
      slug TEXT PRIMARY KEY NOT NULL,
      watch_count INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS provider_sla_samples (
      id TEXT PRIMARY KEY NOT NULL,
      provider TEXT NOT NULL,
      ok INTEGER NOT NULL,
      latency_ms INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS status_incidents (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      severity TEXT NOT NULL DEFAULT 'minor',
      status TEXT NOT NULL DEFAULT 'investigating',
      started_at INTEGER NOT NULL,
      resolved_at INTEGER,
      created_by TEXT
    );
    CREATE TABLE IF NOT EXISTS site_maintenance (
      id TEXT PRIMARY KEY NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 0,
      message TEXT,
      updated_at INTEGER NOT NULL,
      updated_by TEXT
    );
    CREATE TABLE IF NOT EXISTS bad_episode_marks (
      id TEXT PRIMARY KEY NOT NULL,
      slug TEXT NOT NULL,
      episode INTEGER NOT NULL,
      user_id TEXT,
      reason TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS bad_episode_marks_unique
      ON bad_episode_marks(slug, episode, user_id);
    CREATE TABLE IF NOT EXISTS finish_sparks (
      id TEXT PRIMARY KEY NOT NULL,
      to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      title TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS finish_sparks_unique
      ON finish_sparks(to_user_id, from_user_id, slug);
    CREATE TABLE IF NOT EXISTS community_polls (
      id TEXT PRIMARY KEY NOT NULL,
      week_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS community_poll_votes (
      id TEXT PRIMARY KEY NOT NULL,
      poll_id TEXT NOT NULL REFERENCES community_polls(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      option_slug TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS community_poll_votes_unique
      ON community_poll_votes(poll_id, user_id);
    CREATE TABLE IF NOT EXISTS fan_api_keys (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key_hash TEXT NOT NULL UNIQUE,
      label TEXT,
      rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS white_label_configs (
      id TEXT PRIMARY KEY NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      primary_color TEXT,
      logo_url TEXT,
      domain_hint TEXT,
      enabled INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ab_play_stats (
      id TEXT PRIMARY KEY NOT NULL,
      impressions INTEGER NOT NULL DEFAULT 0,
      plays INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalog_snapshot_meta (
      id TEXT PRIMARY KEY NOT NULL,
      label TEXT NOT NULL,
      path TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stamp_cards (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      stamp_id TEXT NOT NULL,
      rarity TEXT NOT NULL DEFAULT 'common',
      earned_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS stamp_cards_unique
      ON stamp_cards(user_id, stamp_id);
    CREATE TABLE IF NOT EXISTS rating_seasons (
      id TEXT PRIMARY KEY NOT NULL,
      season_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      points INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
  `);

  // 2026-09-04 feature pack v2 — inbox, silent room, imports, prefs.
  addColumnIfMissing(
    sqlite,
    "users",
    "notify_channel_priority",
    "notify_channel_priority TEXT",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "spoiler_safe_mode",
    "spoiler_safe_mode INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "spoiler_block_end_pct",
    "spoiler_block_end_pct INTEGER NOT NULL DEFAULT 8",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "search_franchise_collapse",
    "search_franchise_collapse INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "evening_slot_min",
    "evening_slot_min INTEGER NOT NULL DEFAULT 180",
  );
  addColumnIfMissing(
    sqlite,
    "users",
    "evening_exclude_ongoing",
    "evening_exclude_ongoing INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "rooms",
    "silent_chat",
    "silent_chat INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    sqlite,
    "notifications",
    "channel",
    "channel TEXT NOT NULL DEFAULT 'inapp'",
  );
  addColumnIfMissing(
    sqlite,
    "notifications",
    "priority",
    "priority INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "webauthn_credentials", "transports", "transports TEXT");
  addColumnIfMissing(
    sqlite,
    "webauthn_credentials",
    "backed_up",
    "backed_up INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(sqlite, "webauthn_credentials", "device_type", "device_type TEXT");
  addColumnIfMissing(sqlite, "background_jobs", "lease_until", "lease_until INTEGER");
  addColumnIfMissing(sqlite, "background_jobs", "worker_id", "worker_id TEXT");
  createIndexIfMissing(
    sqlite,
    "CREATE INDEX IF NOT EXISTS idx_background_jobs_lease ON background_jobs(status, lease_until)",
  );
  addColumnIfMissing(sqlite, "background_jobs", "dedupe_key", "dedupe_key TEXT");
  // Cron dedupe (D5): at most one pending/running job per type+dedupeKey at a time.
  // Partial index — once a job finishes (done/failed) the key frees up for the next tick.
  createIndexIfMissing(
    sqlite,
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_background_jobs_active_dedupe " +
      "ON background_jobs(type, dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('pending','running')",
  );

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS list_import_snapshots (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL,
      label TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_list_import_snapshots_user
      ON list_import_snapshots(user_id, created_at);
    CREATE TABLE IF NOT EXISTS list_import_unmatched (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      snapshot_id TEXT,
      source TEXT NOT NULL,
      raw_title TEXT NOT NULL,
      status TEXT,
      score INTEGER,
      match_state TEXT NOT NULL DEFAULT 'pending',
      matched_shikimori_id INTEGER,
      matched_slug TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_list_import_unmatched_user
      ON list_import_unmatched(user_id, match_state);
    CREATE TABLE IF NOT EXISTS drop_lobby_messages (
      id TEXT PRIMARY KEY NOT NULL,
      drop_id TEXT NOT NULL REFERENCES drop_nights(id) ON DELETE CASCADE,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_drop_lobby_messages_drop
      ON drop_lobby_messages(drop_id, created_at);
    CREATE TABLE IF NOT EXISTS drop_lobby_votes (
      id TEXT PRIMARY KEY NOT NULL,
      drop_id TEXT NOT NULL REFERENCES drop_nights(id) ON DELETE CASCADE,
      voter_key TEXT NOT NULL,
      choice TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS drop_lobby_votes_unique
      ON drop_lobby_votes(drop_id, voter_key);
  `);

  // Copy legacy comment_reports into unified reports without deleting old rows.
  sqlite.exec(`
    INSERT OR IGNORE INTO reports (
      id, target_type, target_id, reporter_id, reason, details, status, created_at, resolved_at, resolved_by
    )
    SELECT
      'migrated:' || id,
      'comment',
      comment_id,
      reporter_id,
      COALESCE(NULLIF(reason, ''), 'other'),
      NULL,
      CASE WHEN status = 'open' THEN 'open' ELSE 'dismissed' END,
      created_at,
      resolved_at,
      resolved_by
    FROM comment_reports
  `);
}

export function getDb() {
  if (_db) return _db;
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  _sqlite = new Database(dbPath);
  _sqlite.pragma("journal_mode = WAL");
  _sqlite.pragma("foreign_keys = ON");
  _sqlite.pragma("busy_timeout = 5000");
  ensureSchema(_sqlite);
  _db = drizzle(_sqlite, { schema });
  return _db;
}

/** Close singleton (e.g. before DB restore). Next getDb() reopens. */
export function closeDb() {
  if (_sqlite) {
    try {
      _sqlite.close();
    } catch {
      /* ignore */
    }
    _sqlite = null;
  }
  _db = null;
}
