import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name"),
  bio: text("bio"),
  avatarUrl: text("avatar_url"),
  discordId: text("discord_id"),
  role: text("role").notNull().default("user"),
  banned: integer("banned", { mode: "boolean" }).notNull().default(false),
  bannedAt: integer("banned_at", { mode: "timestamp" }),
  /** Admin-granted flag: user may see hentai / 18+ catalog titles. */
  adultContent: integer("adult_content", { mode: "boolean" }).notNull().default(false),
  emailVerifiedAt: integer("email_verified_at", { mode: "timestamp" }),
  emailPending: text("email_pending"),
  totpSecret: text("totp_secret"),
  totpEnabled: integer("totp_enabled", { mode: "boolean" }).notNull().default(false),
  totpBackupCodes: text("totp_backup_codes"),
  /** JSON array of default list status ids the user hides from list nav (e.g. ["dropped"]). */
  hiddenDefaultLists: text("hidden_default_lists"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const passwordResetTokens = sqliteTable("password_reset_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const emailChangeTokens = sqliteTable("email_change_tokens", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  token: text("token").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** One-time codes for registration email verification. */
export const emailOtp = sqliteTable("email_otp", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const userLists = sqliteTable(
  "user_lists",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    shikimoriId: integer("shikimori_id").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    poster: text("poster"),
    status: text("status").notNull(), // watching | planned | completed | dropped | rewatching
    score: integer("score"),
    episodesWatched: integer("episodes_watched").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("user_lists_user_anime").on(t.userId, t.shikimoriId)],
);

export const userCategories = sqliteTable(
  "user_categories",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("user_categories_user_slug").on(t.userId, t.slug)],
);

export const userCategoryItems = sqliteTable(
  "user_category_items",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => userCategories.id, { onDelete: "cascade" }),
    shikimoriId: integer("shikimori_id").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    poster: text("poster"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("user_category_items_unique").on(t.categoryId, t.shikimoriId)],
);

export const episodeProgress = sqliteTable(
  "episode_progress",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    shikimoriId: integer("shikimori_id").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    poster: text("poster"),
    episode: integer("episode").notNull(),
    seconds: integer("seconds").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("progress_user_anime").on(t.userId, t.shikimoriId)],
);

export const comments = sqliteTable("comments", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  shikimoriId: integer("shikimori_id").notNull(),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** User reports against anime page comments — reviewed by admins. */
export const commentReports = sqliteTable(
  "comment_reports",
  {
    id: text("id").primaryKey(),
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason"),
    status: text("status").notNull().default("open"), // open | dismissed
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    resolvedBy: text("resolved_by"),
  },
  (t) => [uniqueIndex("comment_reports_unique").on(t.commentId, t.reporterId)],
);

export const ratings = sqliteTable(
  "ratings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    shikimoriId: integer("shikimori_id").notNull(),
    score: integer("score").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("ratings_user_anime").on(t.userId, t.shikimoriId)],
);

export const friendships = sqliteTable(
  "friendships",
  {
    id: text("id").primaryKey(),
    requesterId: text("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addresseeId: text("addressee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"), // pending | accepted | declined
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("friendships_pair").on(t.requesterId, t.addresseeId)],
);

export const rooms = sqliteTable("rooms", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  hostId: text("host_id"),
  hostName: text("host_name").notNull(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  shikimoriId: integer("shikimori_id").notNull(),
  episode: integer("episode").notNull().default(1),
  playing: integer("playing", { mode: "boolean" }).notNull().default(false),
  currentTime: real("current_time").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Who banned/unbanned whom — snapshots usernames for durable audit display. */
export const banAuditLog = sqliteTable("ban_audit_log", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  targetId: text("target_id").notNull(),
  targetUsername: text("target_username").notNull(),
  action: text("action").notNull(), // ban | unban
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const roomMessages = sqliteTable("room_messages", {
  id: text("id").primaryKey(),
  roomId: text("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  sender: text("sender").notNull(),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Per-room chat mute by nickname (case-insensitive). Host or admin. */
export const roomMutes = sqliteTable(
  "room_mutes",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    nickname: text("nickname").notNull(),
    mutedBy: text("muted_by"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("room_mutes_room_nick").on(t.roomId, t.nickname)],
);

/** External shorts (YouTube embed) — metadata only, no media files. */
export const shorts = sqliteTable(
  "shorts",
  {
    id: text("id").primaryKey(),
    publicId: text("public_id").notNull().unique(),
    platform: text("platform").notNull().default("youtube"),
    externalId: text("external_id").notNull().unique(),
    title: text("title").notNull(),
    description: text("description"),
    thumbUrl: text("thumb_url"),
    durationSec: integer("duration_sec"),
    tagsJson: text("tags_json"),
    channelId: text("channel_id"),
    channelTitle: text("channel_title"),
    shikimoriId: integer("shikimori_id"),
    animeSlug: text("anime_slug"),
    animeTitle: text("anime_title"),
    matchScore: real("match_score"),
    status: text("status").notNull().default("published"), // published | disabled | deleted
    publishedAt: integer("published_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    disabledBy: text("disabled_by"),
    disabledReason: text("disabled_reason"),
  },
  (t) => [uniqueIndex("shorts_external").on(t.platform, t.externalId)],
);

export const shortReports = sqliteTable("short_reports", {
  id: text("id").primaryKey(),
  shortId: text("short_id")
    .notNull()
    .references(() => shorts.id, { onDelete: "cascade" }),
  publicId: text("public_id").notNull(),
  reporterUserId: text("reporter_user_id"),
  reason: text("reason"),
  status: text("status").notNull().default("open"), // open | resolved
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  resolvedBy: text("resolved_by"),
});

/** Singleton-ish settings for shorts auto-crawl (MSK schedule). */
export const shortsSettings = sqliteTable("shorts_settings", {
  id: text("id").primaryKey(), // "default"
  crawlEnabled: integer("crawl_enabled", { mode: "boolean" }).notNull().default(false),
  crawlHourMsk: integer("crawl_hour_msk").notNull().default(10),
  crawlMinuteMsk: integer("crawl_minute_msk").notNull().default(0),
  lastCrawlDateMsk: text("last_crawl_date_msk"), // YYYY-MM-DD in Europe/Moscow
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Admin wall posts (“Чредс”) — mirrored to Discord via webhook. */
export const threads = sqliteTable("threads", {
  id: text("id").primaryKey(),
  publicId: text("public_id").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url"),
  thumbnailUrl: text("thumbnail_url"),
  authorUserId: text("author_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  authorUsername: text("author_username").notNull(),
  authorDisplayName: text("author_display_name"),
  status: text("status").notNull().default("published"), // published | hidden | deleted
  pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
  discordMessageId: text("discord_message_id"),
  publishedAt: integer("published_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type UserCategory = typeof userCategories.$inferSelect;
export type UserCategoryItem = typeof userCategoryItems.$inferSelect;
export type CommentReport = typeof commentReports.$inferSelect;
export type RoomMute = typeof roomMutes.$inferSelect;
export type Short = typeof shorts.$inferSelect;
export type ShortReport = typeof shortReports.$inferSelect;
export type ShortsSettings = typeof shortsSettings.$inferSelect;
export type Thread = typeof threads.$inferSelect;
