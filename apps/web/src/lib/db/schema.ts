import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name"),
  bio: text("bio"),
  avatarUrl: text("avatar_url"),
  discordId: text("discord_id"),
  telegramId: text("telegram_id"),
  telegramUsername: text("telegram_username"),
  telegram2faEnabled: integer("telegram_2fa_enabled", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Opt-in for direct Telegram episode alerts. */
  telegramEpisodeNotifications: integer("telegram_episode_notifications", {
    mode: "boolean",
  })
    .notNull()
    .default(false),
  /** Opt-in for direct Discord episode alerts. */
  discordEpisodeNotifications: integer("discord_episode_notifications", {
    mode: "boolean",
  })
    .notNull()
    .default(false),
  /** Opt-in for native browser alerts (Notification API). */
  browserEpisodeNotifications: integer("browser_episode_notifications", {
    mode: "boolean",
  })
    .notNull()
    .default(false),
  /**
   * @deprecated Prefer telegram/discord episode notification flags.
   * Kept for existing rows — do not use in new code; do not drop.
   */
  externalEpisodeNotifications: integer("external_episode_notifications", {
    mode: "boolean",
  }).notNull().default(false),
  role: text("role").notNull().default("user"),
  banned: integer("banned", { mode: "boolean" }).notNull().default(false),
  bannedAt: integer("banned_at", { mode: "timestamp" }),
  /** Unused legacy column — dedicated adult catalog was removed. Do not drop. */
  adultContent: integer("adult_content", { mode: "boolean" }).notNull().default(false),
  /** Minutes from midnight (MSK) — quiet hours start; null = off. */
  notifyQuietStartMin: integer("notify_quiet_start_min"),
  notifyQuietEndMin: integer("notify_quiet_end_min"),
  notifyDigestEnabled: integer("notify_digest_enabled", { mode: "boolean" })
    .notNull()
    .default(false),
  notifyMuted: integer("notify_muted", { mode: "boolean" }).notNull().default(false),
  lastTelegramDelivery: text("last_telegram_delivery"),
  lastDiscordDelivery: text("last_discord_delivery"),
  legalAckVersion: integer("legal_ack_version"),
  emailVerifiedAt: integer("email_verified_at", { mode: "timestamp" }),
  emailPending: text("email_pending"),
  totpSecret: text("totp_secret"),
  totpEnabled: integer("totp_enabled", { mode: "boolean" }).notNull().default(false),
  totpBackupCodes: text("totp_backup_codes"),
  /** JSON array of default list status ids the user hides from list nav (e.g. ["dropped"]). */
  hiddenDefaultLists: text("hidden_default_lists"),
  /**
   * Who may see episode_progress / «смотрит сейчас»:
   * private | friends | followers | public. Default: friends (privacy-first).
   */
  activityVisible: text("activity_visible").notNull().default("friends"),
  /** Linked Shikimori username for public list import (no OAuth write). */
  shikimoriUsername: text("shikimori_username"),
  /** Shikimori numeric user id when OAuth-linked. */
  shikimoriUserId: integer("shikimori_user_id"),
  profilePinnedQuote: text("profile_pinned_quote"),
  profilePinnedTitle: text("profile_pinned_title"),
  profilePinnedSlug: text("profile_pinned_slug"),
  profilePinnedShikimoriId: integer("profile_pinned_shikimori_id"),
  profileBannerUrl: text("profile_banner_url"),
  profileAccent: text("profile_accent"),
  uiDensity: text("ui_density").notNull().default("comfort"),
  /** JSON array of badge ids. */
  showcaseBadges: text("showcase_badges"),
  /** Profile grid skin: poster | compact. Viewers see owner's choice. */
  profileCardSkin: text("profile_card_skin").notNull().default("poster"),
  /** Pinned watch party / drop: room | drop. */
  profilePinnedPartyKind: text("profile_pinned_party_kind"),
  /** Room code or drop publicId. */
  profilePinnedPartyRef: text("profile_pinned_party_ref"),
  /** JSON map of player action → key binding. */
  playerKeybinds: text("player_keybinds"),
  /** JSON string[] of genre names to hide from catalog/random. */
  blacklistGenres: text("blacklist_genres"),
  /** JSON string[] of slugs/ids to hide. */
  blacklistTitles: text("blacklist_titles"),
  /** Auto-add to Watching after N minutes of watch; null = off. */
  autoWatchMinutes: integer("auto_watch_minutes"),
  /** Optional backup email for login alerts. */
  backupEmail: text("backup_email"),
  loginAlertsEnabled: integer("login_alerts_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  /** Opt-in daily Shikimori list sync job. */
  shikimoriDailySync: integer("shikimori_daily_sync", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Temporary upload ban / throttle for avatar/banner abuse. */
  uploadBanUntil: integer("upload_ban_until", { mode: "timestamp" }),
  uploadThrottleUntil: integer("upload_throttle_until", { mode: "timestamp" }),
  /**
   * Who may see list activity feed (added/finished):
   * private | friends | followers | public. Default mirrors activityVisible intent.
   */
  listActivityVisible: text("list_activity_visible").notNull().default("friends"),
  /** Val Qauym membership cache (§24.8.1); trusted only while fresh. */
  valqauymMember: integer("valqauym_member", { mode: "boolean" }).notNull().default(false),
  valqauymAdmin: integer("valqauym_admin", { mode: "boolean" }).notNull().default(false),
  valqauymCheckedAt: integer("valqauym_checked_at", { mode: "timestamp" }),
  showValqauymBadge: integer("show_valqauym_badge", { mode: "boolean" }).notNull().default(true),
  /** Hide completed titles from catalog/home when true. */
  hideCompletedCatalog: integer("hide_completed_catalog", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Quiet catalog: hide ongoings, prefer completed-leaning browse. */
  quietCatalog: integer("quiet_catalog", { mode: "boolean" }).notNull().default(false),
  /** Soft-mute comments: user can post, others don't see them. */
  commentsShadowBanned: integer("comments_shadow_banned", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Parental PIN hash for 18+ genres; null = off. */
  parentalPinHash: text("parental_pin_hash"),
  /** Guest mode — hide local history on shared PC. */
  guestMode: integer("guest_mode", { mode: "boolean" }).notNull().default(false),
  /** Player traffic cap GB/day; null = unlimited. */
  trafficCapGb: real("traffic_cap_gb"),
  /** save | quality CDN preference. */
  cdnPolicy: text("cdn_policy").notNull().default("quality"),
  /** Weekly episode goal. */
  weeklyEpGoal: integer("weekly_ep_goal"),
  weeklyEpProgress: integer("weekly_ep_progress").notNull().default(0),
  weeklyEpWeekKey: text("weekly_ep_week_key"),
  /** Patron / donor without content paywall. */
  isPatron: integer("is_patron", { mode: "boolean" }).notNull().default(false),
  patronBadge: text("patron_badge"),
  /** Active sub-profile id within account. */
  activeProfileId: text("active_profile_id"),
  /** Clan / pair shared profile id. */
  clanId: text("clan_id"),
  /** Earned title ids JSON. */
  earnedTitles: text("earned_titles"),
  /** Leaderboard opt-in for viewer rating seasons. */
  leaderboardOptIn: integer("leaderboard_opt_in", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Abuse score from reports (admin). */
  abuseScore: integer("abuse_score").notNull().default(0),
  /** Referral code for room invites. */
  referralCode: text("referral_code"),
  referredBy: text("referred_by"),
  /**
   * JSON channel priorities for unified inbox, e.g.
   * {"inapp":1,"telegram":2,"discord":3,"browser":4} — lower = higher priority.
   */
  notifyChannelPriority: text("notify_channel_priority"),
  /** Blur next-episode preview; discourage seek into ending. */
  spoilerSafeMode: integer("spoiler_safe_mode", { mode: "boolean" })
    .notNull()
    .default(false),
  /** Last N% of episode treated as spoiler zone when spoilerSafeMode. */
  spoilerBlockEndPct: integer("spoiler_block_end_pct").notNull().default(8),
  /**
   * Search/top: collapse franchise seasons into one card.
   * false = flat (legacy), true = franchise collapse.
   */
  searchFranchiseCollapse: integer("search_franchise_collapse", { mode: "boolean" })
    .notNull()
    .default(false), // flat / legacy default — collapse is opt-in only
  /** «Досмотреть за вечер» slot minutes: 45 | 90 | 180. */
  eveningSlotMin: integer("evening_slot_min").notNull().default(180),
  eveningExcludeOngoing: integer("evening_exclude_ongoing", { mode: "boolean" })
    .notNull()
    .default(false),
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
  userAgent: text("user_agent"),
  ip: text("ip"),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp" }),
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
    /** Per-title opt-in for new-episode alerts (in-app + external channels). */
    episodeNotifications: integer("episode_notifications", { mode: "boolean" })
      .notNull()
      .default(true),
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
  /** Episode number when comment is on a watch page; null = anime-page comment. */
  episode: integer("episode"),
  /** Timecode in seconds; click seeks player. */
  timestampSeconds: integer("timestamp_seconds"),
  slug: text("slug"),
  /** Spoiler: blur until click. */
  isSpoiler: integer("is_spoiler", { mode: "boolean" }).notNull().default(false),
  /** Quoted comment id (reply-with-quote); soft ref — missing parent → null in API. */
  quoteOfId: text("quote_of_id"),
  /** Held by a Val Qauym admin until a ChetMedia moderator reviews it. */
  heldAt: integer("held_at", { mode: "timestamp" }),
  heldBy: text("held_by"),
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

/** One-way follow (separate from mutual friendships). */
export const userFollows = sqliteTable(
  "user_follows",
  {
    id: text("id").primaryKey(),
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followingId: text("following_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("user_follows_pair").on(t.followerId, t.followingId)],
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
  /** Bumps on every host playback PATCH for reliable client sync. */
  syncRevision: integer("sync_revision").notNull().default(0),
  /** Server ms when `currentTime` was true (anchor for expected position). */
  syncAtMs: integer("sync_at_ms"),
  /** Host-pinned stream provider + voice so guests play the same cut. */
  provider: text("provider"),
  voice: text("voice"),
  /** Shared playback rate. */
  rate: real("rate").notNull().default(1),
  /** Bumps on chat / queue / mute / reaction changes (SSE change key). */
  chatRevision: integer("chat_revision").notNull().default(0),
  /** Last host heartbeat (ms) — guests show «хост офлайн» when stale. */
  hostSeenAtMs: integer("host_seen_at_ms"),
  /** Members (not only host/cohost/dj) may add to the queue. */
  queueOpen: integer("queue_open", { mode: "boolean" }).notNull().default(false),
  /** Host-driven cinema / theater mode for room guests. */
  cinemaMode: integer("cinema_mode", { mode: "boolean" }).notNull().default(false),
  lastViewerCount: integer("last_viewer_count").notNull().default(0),
  killReason: text("kill_reason"),
  /** Official franchise club room. */
  isClub: integer("is_club", { mode: "boolean" }).notNull().default(false),
  clubFranchise: text("club_franchise"),
  /** Free-text schedule (e.g. «Пт 20:00 МСК») or ISO. */
  clubSchedule: text("club_schedule"),
  /** Listed on public club rooms page when true. */
  clubListed: integer("club_listed", { mode: "boolean" }).notNull().default(false),
  /** Partner tag, e.g. "valqauym". */
  community: text("community"),
  /** Episode length (s) reported by the host player; null until known. */
  mediaDurationSec: integer("media_duration_sec"),
  /** public | friends | followers */
  visibility: text("visibility").notNull().default("public"),
  /** JSON map nickname → role: host|cohost|dj|muted */
  rolesJson: text("roles_json"),
  /** Silent room: chat off, reactions only (cinema vibe). */
  silentChat: integer("silent_chat", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const roomQueue = sqliteTable("room_queue", {
  id: text("id").primaryKey(),
  roomId: text("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  shikimoriId: integer("shikimori_id").notNull(),
  episode: integer("episode").notNull().default(1),
  position: integer("position").notNull().default(0),
  addedBy: text("added_by"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Short-lived emoji reactions in a room (polled with room state). */
export const roomReactions = sqliteTable("room_reactions", {
  id: text("id").primaryKey(),
  roomId: text("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  sender: text("sender").notNull(),
  emoji: text("emoji").notNull(),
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
    /** Roster member id (`u:` / `g:`) — the real mute key (C2). */
    memberId: text("member_id"),
    userId: text("user_id"),
    mutedBy: text("muted_by"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    uniqueIndex("room_mutes_room_nick").on(t.roomId, t.nickname),
    index("room_mutes_room_member").on(t.roomId, t.memberId),
  ],
);

/**
 * Join roster for room social mutations (chat / queue / react).
 * Capability is proven by a signed member token; this table is the durable roster.
 */
export const roomMembers = sqliteTable(
  "room_members",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    /** Stable key: `u:<userId>` or `g:<uuid>`. */
    memberId: text("member_id").notNull(),
    userId: text("user_id"),
    nickname: text("nickname").notNull(),
    joinedAt: integer("joined_at", { mode: "timestamp" }).notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    uniqueIndex("room_members_room_member").on(t.roomId, t.memberId),
    index("room_members_room_id").on(t.roomId),
  ],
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

/** Likes / reactions on threads posts and shorts. */
export const contentReactions = sqliteTable(
  "content_reactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(), // thread | short
    targetId: text("target_id").notNull(),
    emoji: text("emoji").notNull().default("❤️"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [
    uniqueIndex("content_reactions_unique").on(
      t.userId,
      t.targetType,
      t.targetId,
      t.emoji,
    ),
  ],
);

/** SQLite-backed background jobs (catalog refresh / warmup / purge). */
export const backgroundJobs = sqliteTable("background_jobs", {
  id: text("id").primaryKey(),
  type: text("type").notNull(), // catalog_refresh | catalog_warmup | resolve_warmup | notify_new_episodes
  payload: text("payload"),
  status: text("status").notNull().default("pending"), // pending | running | done | failed
  attempts: integer("attempts").notNull().default(0),
  error: text("error"),
  scheduledAt: integer("scheduled_at", { mode: "timestamp" }).notNull(),
  startedAt: integer("started_at", { mode: "timestamp" }),
  finishedAt: integer("finished_at", { mode: "timestamp" }),
  /** Lease expiry of the running claim; a `running` row past this is reclaimed to `pending`. */
  leaseUntil: integer("lease_until", { mode: "timestamp" }),
  /** Process that holds the lease; completion is conditional on still owning it. */
  workerId: text("worker_id"),
  /** Cron dedupe key (e.g. job type, or `type:YYYY-MM-DD` for once-daily jobs). */
  dedupeKey: text("dedupe_key"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Runtime feature flags (admin toggles; env can force-disable). */
export const featureFlags = sqliteTable("feature_flags", {
  key: text("key").primaryKey(), // threads | new_player_ui
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  /** 0–100 rollout bucket; 100 = everyone when enabled. */
  rolloutPercent: integer("rollout_percent").notNull().default(100),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  updatedBy: text("updated_by"),
});

/** Shikimori OAuth tokens for list write-back. */
export const shikimoriOauthTokens = sqliteTable("shikimori_oauth_tokens", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  shikimoriUserId: integer("shikimori_user_id").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Successful /api/watch/resolve responses — short TTL. */
export const resolveCache = sqliteTable("resolve_cache", {
  cacheKey: text("cache_key").primaryKey(),
  body: text("body").notNull(),
  status: integer("status").notNull().default(200),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  slug: text("slug"),
  shikimoriId: integer("shikimori_id"),
});

/**
 * Last playable episode per provider for a title (`{"kodik":{"n":10,"at":…}}`),
 * merged from every resolve. `playable` = max over fresh providers.
 */
export const titleEpisodeSpans = sqliteTable("title_episode_spans", {
  /** `s:<shikimori id>` when known, else `c:<catalog id>` (e.g. `c:al10364`). */
  titleKey: text("title_key").primaryKey(),
  spans: text("spans").notNull(),
  playable: integer("playable").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Rolling window of resolve latencies / status codes for admin metrics. */
export const resolveMetrics = sqliteTable("resolve_metrics", {
  id: text("id").primaryKey(),
  latencyMs: integer("latency_ms").notNull(),
  status: integer("status").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  provider: text("provider"),
  slug: text("slug"),
  shikimoriId: integer("shikimori_id"),
});

/** Catalog snapshot hit/miss counters (in-process also mirrored here periodically). */
export const catalogMetrics = sqliteTable("catalog_metrics", {
  id: text("id").primaryKey(), // "default"
  snapshotHits: integer("snapshot_hits").notNull().default(0),
  snapshotMisses: integer("snapshot_misses").notNull().default(0),
  gateway502: integer("gateway_502").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Per-anime OP/ED skip marks (manual / community). */
export const animeSkipMarks = sqliteTable(
  "anime_skip_marks",
  {
    id: text("id").primaryKey(),
    shikimoriId: integer("shikimori_id").notNull(),
    episode: integer("episode"), // null = default for all episodes
    openingEnd: integer("opening_end"),
    endingStart: integer("ending_start"),
    createdBy: text("created_by"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("anime_skip_marks_unique").on(t.shikimoriId, t.episode)],
);

/** Recent search queries for logged-in users. */
export const searchHistory = sqliteTable("search_history", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  query: text("query").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** In-app notifications (unified inbox also mirrors channel metadata). */
export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // new_episode | system
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    dedupeKey: text("dedupe_key").notNull(),
    /** inapp | telegram | discord | browser */
    channel: text("channel").notNull().default("inapp"),
    /** 0=normal, 1=high, 2=urgent — user-facing priority. */
    priority: integer("priority").notNull().default(0),
    readAt: integer("read_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("notifications_user_dedupe").on(t.userId, t.dedupeKey)],
);

/** Successfully delivered external episode alerts — prevents repeat DMs across cron runs. */
export const externalNotificationDeliveries = sqliteTable(
  "external_notification_deliveries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // telegram | discord
    dedupeKey: text("dedupe_key").notNull(),
    deliveredAt: integer("delivered_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("external_notification_delivery_dedupe").on(t.userId, t.channel, t.dedupeKey)],
);

/** Short-lived hashed login challenges for Telegram-delivered 2FA codes. */
export const telegramTwoFactorCodes = sqliteTable("telegram_two_factor_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/**
 * Short-lived login challenges after password OK for app TOTP / backup codes.
 * Client holds only the challenge id — never a bare user id for 2FA.
 */
export const loginTotpChallenges = sqliteTable("login_totp_challenges", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** One-time deep-link tokens to bind Telegram via the bot (no Login Widget). */
export const telegramLinkCodes = sqliteTable("telegram_link_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  code: text("code").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/**
 * Unified content reports (thread | comment | short).
 * Legacy comment_reports / short_reports remain for older rows.
 */
export const reports = sqliteTable(
  "reports",
  {
    id: text("id").primaryKey(),
    targetType: text("target_type").notNull(), // thread | comment | short
    targetId: text("target_id").notNull(),
    reporterId: text("reporter_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reason: text("reason").notNull(),
    details: text("details"),
    status: text("status").notNull().default("open"), // open | dismissed | resolved
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    resolvedBy: text("resolved_by"),
  },
  (t) => [
    uniqueIndex("reports_reporter_target").on(
      t.targetType,
      t.targetId,
      t.reporterId,
    ),
  ],
);

/** Watch streaks — consecutive Moscow calendar days with meaningful progress. */
export const userStreaks = sqliteTable("user_streaks", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  currentStreak: integer("current_streak").notNull().default(0),
  longestStreak: integer("longest_streak").notNull().default(0),
  /** YYYY-MM-DD in Europe/Moscow */
  lastActiveDate: text("last_active_date"),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/**
 * Short-lived guest join codes for rooms (separate from permanent room.code).
 * Guests redeem without Discord/login.
 */
export const roomInvites = sqliteTable(
  "room_invites",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    code: text("code").notNull().unique(),
    createdBy: text("created_by"),
    maxUses: integer("max_uses").notNull().default(1),
    useCount: integer("use_count").notNull().default(0),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("room_invites_code").on(t.code)],
);

/** Last known episode counts for ongoing titles — notification generation cursor. */
export const animeEpisodeCursors = sqliteTable("anime_episode_cursors", {
  /** Stable key: shikimori:{id} or anicli:{id} */
  key: text("key").primaryKey(),
  shikimoriId: integer("shikimori_id"),
  slug: text("slug"),
  title: text("title").notNull(),
  poster: text("poster"),
  episodesKnown: integer("episodes_known").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/**
 * Scheduled “Drop Night” premieres — countdown then shared watch at T=0.
 * Uses existing room sync; no per-viewer bridge fanout.
 */
export const dropNights = sqliteTable("drop_nights", {
  id: text("id").primaryKey(),
  publicId: text("public_id").notNull().unique(),
  title: text("title").notNull(),
  slug: text("slug").notNull(),
  shikimoriId: integer("shikimori_id").notNull(),
  episode: integer("episode").notNull().default(1),
  poster: text("poster"),
  startsAt: integer("starts_at", { mode: "timestamp" }).notNull(),
  /** Linked watch-party room created ahead or at join. */
  roomCode: text("room_code"),
  status: text("status").notNull().default("scheduled"), // scheduled | live | ended | cancelled
  createdBy: text("created_by"),
  trailerUrl: text("trailer_url"),
  /** Partner tag, e.g. "valqauym" — scopes the partner mini-panel. */
  community: text("community"),
  /** Coins per attendee shown in the Val Qauym panel (Val Qauym pays). */
  valqauymReward: integer("valqauym_reward"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Outbox: signed attendance POST to Val Qauym, retried up to 24h. */
export const valqauymAttendance = sqliteTable("valqauym_attendance", {
  dropId: text("drop_id").primaryKey(),
  body: text("body").notNull(),
  attempts: integer("attempts").notNull().default(0),
  firstAttemptAt: integer("first_attempt_at", { mode: "timestamp_ms" }).notNull(),
  nextAttemptAt: integer("next_attempt_at", { mode: "timestamp_ms" }).notNull(),
  sentAt: integer("sent_at", { mode: "timestamp_ms" }),
  givenUpAt: integer("given_up_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
});

/** Admin actions: flags, roles, restore, jobs. Additive audit trail. */
export const adminAuditLog = sqliteTable("admin_audit_log", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").notNull(),
  actorUsername: text("actor_username").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  details: text("details"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Manual pin: shikimori_id → provider ids (admin merge/split). */
export const providerOverrides = sqliteTable("provider_overrides", {
  shikimoriId: integer("shikimori_id").primaryKey(),
  anilibriaId: text("anilibria_id"),
  kodikId: text("kodik_id"),
  allohaId: text("alloha_id"),
  collapsId: text("collaps_id"),
  notes: text("notes"),
  updatedBy: text("updated_by"),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Optional provider ordinal → canonical episode number. */
export const episodeOrdinalMaps = sqliteTable(
  "episode_ordinal_maps",
  {
    id: text("id").primaryKey(),
    shikimoriId: integer("shikimori_id").notNull(),
    provider: text("provider").notNull(),
    providerOrdinal: integer("provider_ordinal").notNull(),
    canonicalEpisode: integer("canonical_episode").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("episode_ordinal_unique").on(t.shikimoriId, t.provider, t.providerOrdinal)],
);

export const dmcaTickets = sqliteTable("dmca_tickets", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  claimant: text("claimant").notNull(),
  workTitle: text("work_title").notNull(),
  urls: text("urls").notNull(),
  details: text("details"),
  status: text("status").notNull().default("open"), // open | in_review | resolved | rejected
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  resolvedBy: text("resolved_by"),
});

export const supportTickets = sqliteTable("support_tickets", {
  id: text("id").primaryKey(),
  publicId: text("public_id").notNull().unique(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("open"), // open | in_progress | resolved | closed
  adminNote: text("admin_note"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  resolvedBy: text("resolved_by"),
});

export const skipMarkVotes = sqliteTable(
  "skip_mark_votes",
  {
    id: text("id").primaryKey(),
    shikimoriId: integer("shikimori_id").notNull(),
    episode: integer("episode"),
    kind: text("kind").notNull(), // opening_end | ending_start
    seconds: integer("seconds").notNull(),
    userId: text("user_id"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("skip_mark_votes_user").on(t.shikimoriId, t.episode, t.kind, t.userId)],
);

export const notifyDeliveryLog = sqliteTable("notify_delivery_log", {
  id: text("id").primaryKey(),
  userId: text("user_id"),
  channel: text("channel").notNull(),
  dedupeKey: text("dedupe_key"),
  ok: integer("ok", { mode: "boolean" }).notNull().default(false),
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const catalogRefreshDiffs = sqliteTable("catalog_refresh_diffs", {
  id: text("id").primaryKey(),
  summary: text("summary").notNull(),
  addedJson: text("added_json"),
  removedJson: text("removed_json"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const titleQuarantine = sqliteTable("title_quarantine", {
  shikimoriId: integer("shikimori_id").primaryKey(),
  slug: text("slug"),
  reason: text("reason"),
  failCount: integer("fail_count").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const franchiseVoicePrefs = sqliteTable(
  "franchise_voice_prefs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    franchiseId: text("franchise_id").notNull(),
    voice: text("voice").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("franchise_voice_user").on(t.userId, t.franchiseId)],
);

/** Canned reply phrases for support tickets (admin/mod). */
export const supportReplyTemplates = sqliteTable("support_reply_templates", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  createdBy: text("created_by"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Avatar/banner upload attempts for abuse quotas. */
export const uploadAbuseEvents = sqliteTable("upload_abuse_events", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // avatar | banner
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/**
 * Anonymous hourly aggregates of room online counts (no PII).
 * bucketHour = floor(unix/3600)*3600 as timestamp.
 */
export const roomOnlineHourly = sqliteTable("room_online_hourly", {
  bucketHour: integer("bucket_hour", { mode: "timestamp" }).primaryKey(),
  totalViewers: integer("total_viewers").notNull().default(0),
  roomCount: integer("room_count").notNull().default(0),
  sampleCount: integer("sample_count").notNull().default(0),
});

/** List mutations for profile activity feed. */
export const listActivityEvents = sqliteTable("list_activity_events", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  action: text("action").notNull(), // added | finished | status
  status: text("status"),
  shikimoriId: integer("shikimori_id").notNull(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  poster: text("poster"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Seasonal battle-pass style progress for watching ongoings. */
export const seasonPassProgress = sqliteTable(
  "season_pass_progress",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seasonId: text("season_id").notNull(),
    xp: integer("xp").notNull().default(0),
    /** JSON string[] of earned badge ids. */
    badgesJson: text("badges_json"),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("season_pass_user_season").on(t.userId, t.seasonId)],
);

/** Shared vibe-random mood quiz session (two+ users, one link). */
export const vibeSessions = sqliteTable("vibe_sessions", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  hostUserId: text("host_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  mood: text("mood"),
  /** JSON answers / picks. */
  payloadJson: text("payload_json"),
  resultSlug: text("result_slug"),
  resultTitle: text("result_title"),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const vibeSessionMembers = sqliteTable(
  "vibe_session_members",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => vibeSessions.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    displayLabel: text("display_label").notNull(),
    moodVote: text("mood_vote"),
    joinedAt: integer("joined_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("vibe_members_session_user").on(t.sessionId, t.userId)],
);

/** Soft history of rooms/drops a user joined (for profile pin picker). */
export const userPartyHistory = sqliteTable(
  "user_party_history",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // room | drop
    ref: text("ref").notNull(),
    title: text("title").notNull(),
    slug: text("slug"),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    joinedAt: integer("joined_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("user_party_history_unique").on(t.userId, t.kind, t.ref)],
);

/** Editorial curated collections. */
export const curatedCollections = sqliteTable("curated_collections", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  coverUrl: text("cover_url"),
  /** JSON array of {slug,title,shikimoriId,poster}. */
  itemsJson: text("items_json").notNull().default("[]"),
  published: integer("published", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** In-episode bookmarks with optional note. */
export const episodeBookmarks = sqliteTable(
  "episode_bookmarks",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    shikimoriId: integer("shikimori_id"),
    episode: integer("episode").notNull(),
    seconds: integer("seconds").notNull(),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("episode_bookmarks_unique").on(t.userId, t.slug, t.episode, t.seconds)],
);

/** Per-episode rebuffer stats for support. */
export const rebufferStats = sqliteTable("rebuffer_stats", {
  id: text("id").primaryKey(),
  userId: text("user_id"),
  slug: text("slug").notNull(),
  episode: integer("episode").notNull(),
  provider: text("provider"),
  rebufferCount: integer("rebuffer_count").notNull().default(0),
  rebufferMs: integer("rebuffer_ms").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Room queue votes. */
export const roomQueueVotes = sqliteTable(
  "room_queue_votes",
  {
    id: text("id").primaryKey(),
    queueItemId: text("queue_item_id")
      .notNull()
      .references(() => roomQueue.id, { onDelete: "cascade" }),
    voterKey: text("voter_key").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("room_queue_votes_unique").on(t.queueItemId, t.voterKey)],
);

/** Compact reaction highlight reel (JSON events, ~30s). */
export const roomHighlights = sqliteTable("room_highlights", {
  id: text("id").primaryKey(),
  roomId: text("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  eventsJson: text("events_json").notNull().default("[]"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Tournament Drop Night brackets (MVP JSON). */
export const dropTournaments = sqliteTable("drop_tournaments", {
  id: text("id").primaryKey(),
  publicId: text("public_id").notNull().unique(),
  title: text("title").notNull(),
  /** JSON bracket tree. */
  bracketJson: text("bracket_json").notNull().default("{}"),
  status: text("status").notNull().default("open"), // open | live | done
  dropNightId: text("drop_night_id"),
  createdBy: text("created_by"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Multi-profile on one account. */
export const accountProfiles = sqliteTable("account_profiles", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("me"), // me | family | kids
  avatarUrl: text("avatar_url"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Pair / clan shared profile. */
export const clans = sqliteTable("clans", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  bio: text("bio"),
  memberIdsJson: text("member_ids_json").notNull().default("[]"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** WebAuthn / passkey credentials (public_key = base64url COSE key). */
export const webauthnCredentials = sqliteTable("webauthn_credentials", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  credentialId: text("credential_id").notNull().unique(),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  deviceName: text("device_name"),
  /** JSON string[] of AuthenticatorTransport. */
  transports: text("transports"),
  backedUp: integer("backed_up", { mode: "boolean" }).notNull().default(false),
  /** `singleDevice` | `multiDevice` */
  deviceType: text("device_type"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Short-lived WebAuthn ceremony challenges (register / authenticate). */
export const webauthnChallenges = sqliteTable("webauthn_challenges", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  challenge: text("challenge").notNull(),
  /** `registration` | `authentication` */
  type: text("type").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Schedule day-of-week subscriptions. */
export const scheduleDaySubs = sqliteTable(
  "schedule_day_subs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** 0=Sun … 6=Sat (MSK). */
    weekday: integer("weekday").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("schedule_day_subs_unique").on(t.userId, t.weekday)],
);

/** Anonymous slug watch counters. */
export const slugWatchCounters = sqliteTable("slug_watch_counters", {
  slug: text("slug").primaryKey(),
  watchCount: integer("watch_count").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Provider SLA samples. */
export const providerSlaSamples = sqliteTable("provider_sla_samples", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  ok: integer("ok", { mode: "boolean" }).notNull(),
  latencyMs: integer("latency_ms"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Site incidents for status page. */
export const statusIncidents = sqliteTable("status_incidents", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body"),
  severity: text("severity").notNull().default("minor"), // minor | major | critical
  status: text("status").notNull().default("investigating"), // investigating | identified | monitoring | resolved
  startedAt: integer("started_at", { mode: "timestamp" }).notNull(),
  resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  createdBy: text("created_by"),
});

/** Maintenance mode singleton. */
export const siteMaintenance = sqliteTable("site_maintenance", {
  id: text("id").primaryKey(), // "default"
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  message: text("message"),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  updatedBy: text("updated_by"),
});

/** Crowdsourced bad episode marks. */
export const badEpisodeMarks = sqliteTable(
  "bad_episode_marks",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    episode: integer("episode").notNull(),
    userId: text("user_id"),
    reason: text("reason"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("bad_episode_marks_unique").on(t.slug, t.episode, t.userId)],
);

/** Finish sparks from friends. */
export const finishSparks = sqliteTable(
  "finish_sparks",
  {
    id: text("id").primaryKey(),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("finish_sparks_unique").on(t.toUserId, t.fromUserId, t.slug)],
);

/** Weekly community poll. */
export const communityPolls = sqliteTable("community_polls", {
  id: text("id").primaryKey(),
  weekKey: text("week_key").notNull().unique(),
  title: text("title").notNull(),
  /** JSON [{slug,title,votes}]. */
  optionsJson: text("options_json").notNull().default("[]"),
  status: text("status").notNull().default("open"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const communityPollVotes = sqliteTable(
  "community_poll_votes",
  {
    id: text("id").primaryKey(),
    pollId: text("poll_id")
      .notNull()
      .references(() => communityPolls.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    optionSlug: text("option_slug").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("community_poll_votes_unique").on(t.pollId, t.userId)],
);

/** Fan bot API keys (read-only). */
export const fanApiKeys = sqliteTable("fan_api_keys", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  keyHash: text("key_hash").notNull().unique(),
  label: text("label"),
  rateLimitPerMin: integer("rate_limit_per_min").notNull().default(60),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  lastUsedAt: integer("last_used_at", { mode: "timestamp" }),
  revokedAt: integer("revoked_at", { mode: "timestamp" }),
  expiresAt: integer("expires_at", { mode: "timestamp" }),
});

/** White-label club config stub. */
export const whiteLabelConfigs = sqliteTable("white_label_configs", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  primaryColor: text("primary_color"),
  logoUrl: text("logo_url"),
  domainHint: text("domain_hint"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** A/B play conversion counters. */
export const abPlayStats = sqliteTable("ab_play_stats", {
  id: text("id").primaryKey(), // variant key
  impressions: integer("impressions").notNull().default(0),
  plays: integer("plays").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Catalog snapshot rollback pointers. */
export const catalogSnapshotMeta = sqliteTable("catalog_snapshot_meta", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  path: text("path").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Stamp cards showcase (rare collectibles). */
export const stampCards = sqliteTable(
  "stamp_cards",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stampId: text("stamp_id").notNull(),
    rarity: text("rarity").notNull().default("common"),
    earnedAt: integer("earned_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("stamp_cards_unique").on(t.userId, t.stampId)],
);

/** Viewer rating season leaderboard rows. */
export const ratingSeasons = sqliteTable("rating_seasons", {
  id: text("id").primaryKey(),
  seasonId: text("season_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  points: integer("points").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});


export const editorialChallenges = sqliteTable("editorial_challenges", {
  id: text("id").primaryKey(),
  weekKey: text("week_key").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  targetSlug: text("target_slug"),
  badgeLabel: text("badge_label").notNull().default("Челлендж недели"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const challengeCompletions = sqliteTable(
  "challenge_completions",
  {
    id: text("id").primaryKey(),
    challengeId: text("challenge_id")
      .notNull()
      .references(() => editorialChallenges.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("challenge_completions_unique").on(t.challengeId, t.userId)],
);

/** Snapshot of user_lists before an import — for rollback. */
export const listImportSnapshots = sqliteTable("list_import_snapshots", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // anixart | csv | shikimori | shiki_xml | mal_xml
  label: text("label").notNull(),
  /** JSON array of list rows at snapshot time. */
  payloadJson: text("payload_json").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Unmatched titles after import — for manual catalog match. */
export const listImportUnmatched = sqliteTable("list_import_unmatched", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  snapshotId: text("snapshot_id"),
  source: text("source").notNull(),
  rawTitle: text("raw_title").notNull(),
  status: text("status"),
  score: integer("score"),
  /** pending | matched | dismissed */
  matchState: text("match_state").notNull().default("pending"),
  matchedShikimoriId: integer("matched_shikimori_id"),
  matchedSlug: text("matched_slug"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

/** Drop Night pre-start lobby chat (≈10 min before T=0). */
export const dropLobbyMessages = sqliteTable("drop_lobby_messages", {
  id: text("id").primaryKey(),
  dropId: text("drop_id")
    .notNull()
    .references(() => dropNights.id, { onDelete: "cascade" }),
  sender: text("sender").notNull(),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

/** Lobby vote for title/episode before Drop starts. */
export const dropLobbyVotes = sqliteTable(
  "drop_lobby_votes",
  {
    id: text("id").primaryKey(),
    dropId: text("drop_id")
      .notNull()
      .references(() => dropNights.id, { onDelete: "cascade" }),
    voterKey: text("voter_key").notNull(),
    choice: text("choice").notNull(), // keep | alt:<slug> | ep:<n>
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [uniqueIndex("drop_lobby_votes_unique").on(t.dropId, t.voterKey)],
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type UserCategory = typeof userCategories.$inferSelect;
export type UserCategoryItem = typeof userCategoryItems.$inferSelect;
export type CommentReport = typeof commentReports.$inferSelect;
export type RoomMute = typeof roomMutes.$inferSelect;
export type RoomMember = typeof roomMembers.$inferSelect;
export type Short = typeof shorts.$inferSelect;
export type ShortReport = typeof shortReports.$inferSelect;
export type ShortsSettings = typeof shortsSettings.$inferSelect;
export type Thread = typeof threads.$inferSelect;
export type UserFollow = typeof userFollows.$inferSelect;
export type ContentReaction = typeof contentReactions.$inferSelect;
export type BackgroundJob = typeof backgroundJobs.$inferSelect;
export type FeatureFlag = typeof featureFlags.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type ExternalNotificationDelivery = typeof externalNotificationDeliveries.$inferSelect;
export type TelegramTwoFactorCode = typeof telegramTwoFactorCodes.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type UserStreak = typeof userStreaks.$inferSelect;
export type RoomInvite = typeof roomInvites.$inferSelect;
export type DropNight = typeof dropNights.$inferSelect;
export type AdminAuditLog = typeof adminAuditLog.$inferSelect;
export type ProviderOverride = typeof providerOverrides.$inferSelect;
export type DmcaTicket = typeof dmcaTickets.$inferSelect;
export type SupportTicket = typeof supportTickets.$inferSelect;
