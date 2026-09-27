import { z } from "zod";
import { FEATURE_FLAG_KEYS } from "@/lib/features/flags";
import { shikimoriIdSchema } from "./common";

const idSchema = z.string().trim().min(1).max(128);
const shortLabel = z.string().trim().max(80);
const slugLike = z.string().trim().min(1).max(500);

/** Job types the admin jobs UI may enqueue (subset of JobType). */
export const ADMIN_ENQUEUE_JOB_TYPES = [
  "catalog_refresh",
  "catalog_warmup",
  "resolve_warmup",
  "notify_new_episodes",
  "db_vacuum",
  "notify_digest",
  "cleanup_expired",
] as const;

export const adminEnqueueJobTypeSchema = z.enum(ADMIN_ENQUEUE_JOB_TYPES);

export const featureFlagKeySchema = z.enum(FEATURE_FLAG_KEYS);

/** GET /api/admin/mega?kind=… */
export const adminMegaGetQuerySchema = z.object({
  kind: z
    .enum([
      "overview",
      "sla",
      "maintenance",
      "counters",
      "ab",
      "white_label",
      "abuse",
      "snapshots",
      "cron_dry_run",
    ])
    .optional()
    .default("overview"),
});

export type AdminMegaGetQuery = z.infer<typeof adminMegaGetQuerySchema>;

const megaMaintenanceSchema = z.object({
  action: z.literal("maintenance"),
  enabled: z.boolean().optional(),
  message: z.string().max(500).optional(),
});

const megaSlaSampleSchema = z.object({
  action: z.literal("sla_sample"),
  provider: z.string().trim().min(1).max(32),
  ok: z.boolean().optional(),
  latencyMs: z.number().finite().int().min(0).max(600_000).nullable().optional(),
});

const megaBumpWatchSchema = z.object({
  action: z.literal("bump_watch"),
  slug: slugLike,
});

const megaAbEventSchema = z.object({
  action: z.literal("ab_event"),
  variant: z.string().trim().max(64).optional(),
  event: z.enum(["impression", "play"]).optional(),
});

const megaWhiteLabelSchema = z.object({
  action: z.literal("white_label_upsert"),
  slug: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(80),
  primaryColor: z.string().trim().max(32).nullable().optional(),
});

const megaSetAbuseSchema = z.object({
  action: z.literal("set_abuse"),
  userId: idSchema,
  abuseScore: z.number().finite().min(0).max(1_000_000).optional(),
});

const megaSnapshotRememberSchema = z.object({
  action: z.literal("snapshot_remember"),
  label: shortLabel.optional(),
});

const megaSnapshotRollbackSchema = z.object({
  action: z.literal("snapshot_rollback"),
  snapshotId: idSchema,
});

const megaIncidentSchema = z.object({
  action: z.literal("incident"),
  message: z.string().trim().max(120).optional(),
});

/** POST /api/admin/mega */
export const adminMegaPostBodySchema = z.discriminatedUnion("action", [
  megaMaintenanceSchema,
  megaSlaSampleSchema,
  megaBumpWatchSchema,
  megaAbEventSchema,
  megaWhiteLabelSchema,
  megaSetAbuseSchema,
  megaSnapshotRememberSchema,
  megaSnapshotRollbackSchema,
  megaIncidentSchema,
]);

export type AdminMegaPostBody = z.infer<typeof adminMegaPostBodySchema>;

/** POST /api/admin/impersonate */
export const adminImpersonatePostBodySchema = z
  .object({
    clear: z.boolean().optional(),
    username: z.string().trim().max(64).optional(),
  })
  .refine((d) => d.clear === true || Boolean(d.username?.trim()), {
    message: "username_required",
    path: ["username"],
  });

export type AdminImpersonatePostBody = z.infer<typeof adminImpersonatePostBodySchema>;

/** PATCH /api/admin/users */
export const adminUsersPatchBodySchema = z.object({
  userId: idSchema,
  password: z.string().min(1).max(200).optional(),
  banned: z.boolean().optional(),
  commentsShadowBanned: z.boolean().optional(),
  role: z.enum(["admin", "moderator", "user"]).optional(),
});

export type AdminUsersPatchBody = z.infer<typeof adminUsersPatchBodySchema>;

/** POST /api/admin/flags */
export const adminFlagsPostBodySchema = z.object({
  key: featureFlagKeySchema,
  enabled: z.boolean(),
});

export type AdminFlagsPostBody = z.infer<typeof adminFlagsPostBodySchema>;

/** PATCH /api/admin/flags */
export const adminFlagsPatchBodySchema = z
  .object({
    key: featureFlagKeySchema,
    enabled: z.boolean().optional(),
    rolloutPercent: z.number().finite().min(0).max(100).optional(),
  })
  .refine(
    (d) => d.enabled !== undefined || d.rolloutPercent !== undefined,
    { message: "enabled_or_rollout_required" },
  );

export type AdminFlagsPatchBody = z.infer<typeof adminFlagsPatchBodySchema>;

/** POST /api/admin/jobs — enqueue, retry failed, or prune finished. */
export const adminJobsPostBodySchema = z.union([
  z.object({
    action: z.literal("retry"),
    id: idSchema,
    type: z.string().max(64).optional(),
  }),
  z.object({
    action: z.literal("prune"),
    id: z.string().max(128).optional(),
    type: z.string().max(64).optional(),
  }),
  z.object({
    type: adminEnqueueJobTypeSchema,
    action: z.string().max(32).optional(),
    id: z.string().max(128).optional(),
  }),
]);

export type AdminJobsPostBody = z.infer<typeof adminJobsPostBodySchema>;

/** GET /api/admin/jobs?status= */
export const adminJobsGetQuerySchema = z.object({
  status: z.enum(["failed"]).optional(),
});

/** POST /api/admin/cache */
export const adminCachePostBodySchema = z.object({
  action: z.enum(["refresh_catalog", "warm_ongoing"]),
});

export type AdminCachePostBody = z.infer<typeof adminCachePostBodySchema>;

/** POST /api/admin/disk */
export const adminDiskPostBodySchema = z.object({
  action: z.literal("purge_fetch_cache"),
});

export type AdminDiskPostBody = z.infer<typeof adminDiskPostBodySchema>;

/** POST /api/admin/challenge */
export const adminChallengePostBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  targetSlug: z.string().trim().max(500).nullable().optional(),
  badgeLabel: z.string().trim().max(48).optional(),
});

export type AdminChallengePostBody = z.infer<typeof adminChallengePostBodySchema>;

/** PATCH /api/admin/dmca */
export const adminDmcaPatchBodySchema = z.object({
  id: idSchema,
  status: z.enum(["open", "in_review", "resolved", "rejected"]),
});

export type AdminDmcaPatchBody = z.infer<typeof adminDmcaPatchBodySchema>;

/** PATCH /api/admin/drops */
export const adminDropsPatchBodySchema = z.object({
  id: idSchema,
  action: z.enum(["cancel", "end"]),
});

export type AdminDropsPatchBody = z.infer<typeof adminDropsPatchBodySchema>;

/** POST /api/admin/matching */
export const adminMatchingPostBodySchema = z.object({
  shikimoriId: shikimoriIdSchema,
  anilibriaId: z.string().trim().max(128).nullable().optional(),
  kodikId: z.string().trim().max(128).nullable().optional(),
  allohaId: z.string().trim().max(128).nullable().optional(),
  collapsId: z.string().trim().max(128).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  quarantineActive: z.boolean().optional(),
});

export type AdminMatchingPostBody = z.infer<typeof adminMatchingPostBodySchema>;

/** DELETE /api/admin/rooms */
export const adminRoomsDeleteBodySchema = z
  .object({
    roomId: z.string().trim().max(128).optional(),
    code: z.string().trim().max(16).optional(),
  })
  .refine((d) => Boolean(d.roomId?.trim() || d.code?.trim()), {
    message: "room_required",
  });

export type AdminRoomsDeleteBody = z.infer<typeof adminRoomsDeleteBodySchema>;

/** PATCH /api/admin/rooms */
export const adminRoomsPatchBodySchema = z.object({
  roomId: idSchema,
  action: z.enum(["clear_messages", "set_club"]).optional(),
  isClub: z.boolean().optional(),
  clubFranchise: z.string().max(120).nullable().optional(),
  clubSchedule: z.string().max(200).nullable().optional(),
  clubListed: z.boolean().optional(),
});

export type AdminRoomsPatchBody = z.infer<typeof adminRoomsPatchBodySchema>;

/** PATCH /api/admin/reports */
export const adminReportsPatchBodySchema = z
  .object({
    reportId: z.string().trim().max(128).optional(),
    ids: z.array(z.string().trim().min(1).max(128)).max(100).optional(),
    action: z.enum(["dismiss", "resolve", "hide_content", "delete_comment"]),
    reason: z.string().max(2000).optional(),
  })
  .refine(
    (d) => Boolean(d.reportId?.trim()) || (Array.isArray(d.ids) && d.ids.length > 0),
    { message: "report_id_or_ids_required" },
  );

export type AdminReportsPatchBody = z.infer<typeof adminReportsPatchBodySchema>;

/** PATCH /api/admin/tickets */
export const adminTicketsPatchBodySchema = z
  .object({
    id: z.string().trim().max(128).optional(),
    ids: z.array(z.string().trim().min(1).max(128)).max(100).optional(),
    status: z.enum(["open", "in_progress", "resolved", "closed"]),
    adminNote: z.string().max(2000).optional(),
    reason: z.string().max(2000).optional(),
  })
  .refine(
    (d) => Boolean(d.id?.trim()) || (Array.isArray(d.ids) && d.ids.length > 0),
    { message: "id_or_ids_required" },
  );

export type AdminTicketsPatchBody = z.infer<typeof adminTicketsPatchBodySchema>;

/** POST /api/admin/ticket-templates */
export const adminTicketTemplatesPostBodySchema = z.object({
  id: z.string().trim().max(128).optional(),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(2000),
});

export type AdminTicketTemplatesPostBody = z.infer<
  typeof adminTicketTemplatesPostBodySchema
>;

/** DELETE /api/admin/ticket-templates?id= */
export const adminTicketTemplatesDeleteQuerySchema = z.object({
  id: idSchema,
});
