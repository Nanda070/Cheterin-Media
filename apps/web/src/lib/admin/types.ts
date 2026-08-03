export type AdminUserRow = {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
  banned: boolean;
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
