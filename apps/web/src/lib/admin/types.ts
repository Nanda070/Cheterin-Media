export type AdminUserRow = {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
  banned: boolean;
  commentsShadowBanned?: boolean;
  /** Effective Val Qauym admin (false while VALQAUYM_ENABLED is off). */
  valqauymAdmin?: boolean;
  bannedAt: string | null;
  createdAt: string;
};

export type BanAuditRow = {
  id: string;
  actorId: string;
  actorUsername: string;
  targetId: string;
  targetUsername: string;
  action: "ban" | "unban";
  createdAt: string;
};

export type AdminStats = {
  users: number;
  banned: number;
  rooms: number;
  comments: number;
  openReports: number;
};

export type AdminHealth = {
  bridgeOk: boolean;
  catalogTotal: number | null;
  smtpConfigured: boolean;
  /** SQLite opens and answers SELECT 1. */
  sqliteOk: boolean;
  /** On-disk size (`.db` + WAL/SHM) in MB; null if unreadable. */
  sqliteSizeMb: number | null;
  /** `DISCORD_BOT_TOKEN` set — never the token itself. */
  discordConfigured: boolean;
  /**
   * Live Discord REST probe (`/users/@me`). `null` when not configured.
   * Never secrets / bot username / raw API body.
   */
  discordLive: boolean | null;
  /** Short safe Discord probe error (`timeout`, `http_401`, …) or null. */
  discordLiveError: string | null;
  /** Telegram bot token + username set — never secrets. */
  telegramConfigured: boolean;
  /**
   * Live Telegram `getMe` probe. `null` when not configured.
   * Never secrets / bot username / raw API body.
   */
  telegramLive: boolean | null;
  /** Short safe Telegram probe error (`timeout`, `http_401`, …) or null. */
  telegramLiveError: string | null;
  /**
   * Rate-limit store in use: `redis` | `memory` | `unavailable`
   * (prod requires Redis; unavailable = fail-closed). Never secrets.
   */
  rateLimitBackend: "redis" | "memory" | "unavailable";
  /** True when the limiter can enforce limits as intended for this env. */
  rateLimitBackendOk: boolean;
  processRssMb: number;
  processUptime: string;
  ramUsedMb: number | null;
  ramTotalMb: number | null;
  swapUsedMb: number | null;
  swapTotalMb: number | null;
  resolveP95Ms: number | null;
  resolve502Count: number;
  gateway502Total: number;
  snapshotHitRate: number | null;
};

export type AdminCommentReport = {
  id: string;
  commentId: string;
  commentBody: string;
  shikimoriId: number;
  commentAuthor: string;
  reporterUsername: string;
  reason: string | null;
  status: "open" | "dismissed";
  createdAt: string;
  resolvedAt: string | null;
};

export type AdminUnifiedReport = {
  id: string;
  targetType: "thread" | "comment";
  targetId: string;
  preview: string;
  href: string | null;
  reporterUsername: string | null;
  reason: string;
  reasonLabel: string;
  details: string | null;
  status: "open" | "dismissed" | "resolved";
  createdAt: string;
  resolvedAt: string | null;
  legacy?: boolean;
};

/** Derived room liveness for admin list (no presence table in schema). */
export type AdminRoomStatus = "playing" | "paused" | "idle";

export type AdminRoomRow = {
  id: string;
  code: string;
  hostId: string | null;
  hostName: string;
  slug: string;
  title: string;
  shikimoriId: number;
  episode: number;
  playing: boolean;
  currentTime: number;
  messageCount: number;
  muteCount: number;
  /** Distinct chat senders — best available stand-in for members. */
  chatterCount: number;
  status: AdminRoomStatus;
  createdAt: string;
  updatedAt: string;
  isClub?: boolean;
  clubFranchise?: string | null;
  clubSchedule?: string | null;
  clubListed?: boolean;
};

export type AdminRoomMessage = {
  id: string;
  sender: string;
  body: string;
  createdAt: string;
};

export type AdminRoomMute = {
  id: string;
  nickname: string;
  mutedBy: string | null;
  createdAt: string;
};

export type AdminRoomDetail = AdminRoomRow & {
  messages: AdminRoomMessage[];
  mutes: AdminRoomMute[];
};
