export type AdminUserRow = {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
  banned: boolean;
  bannedAt: string | null;
  /** Admin-granted 18+ / hentai access. */
  adultContent: boolean;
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
  processRssMb: number;
  processUptime: string;
  ramUsedMb: number | null;
  ramTotalMb: number | null;
  swapUsedMb: number | null;
  swapTotalMb: number | null;
  hanimeOk: boolean | null;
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
  targetType: "thread" | "comment" | "short";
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

export type AdminShortRow = {
  id: string;
  publicId: string;
  platform: string;
  externalId: string;
  title: string;
  thumbUrl: string | null;
  durationSec: number | null;
  channelTitle: string | null;
  shikimoriId: number | null;
  animeSlug: string | null;
  animeTitle: string | null;
  matchScore: number | null;
  status: string;
  publishedAt: string;
  openReports: number;
};

export type AdminShortReport = {
  id: string;
  shortId: string;
  publicId: string;
  reason: string | null;
  status: string;
  createdAt: string;
  reporterUserId: string | null;
};

export type AdminShortsSettings = {
  crawlEnabled: boolean;
  crawlHourMsk: number;
  crawlMinuteMsk: number;
  lastCrawlDateMsk: string | null;
  updatedAt: string;
};
