import { z } from "zod";
import { DEFAULT_LIST_STATUSES } from "@/lib/lists/defaults";
import { shikimoriIdSchema } from "./common";

const listStatusSchema = z.enum(DEFAULT_LIST_STATUSES);

/**
 * POST /api/lists — either a full upsert (status+slug+title) or a
 * notification-only toggle (episodeNotifications set, no status/slug/title).
 */
export const listPostBodySchema = z
  .object({
    shikimoriId: shikimoriIdSchema,
    slug: z.string().trim().min(1).max(500).optional(),
    title: z.string().trim().min(1).max(500).optional(),
    poster: z.string().max(2000).nullable().optional(),
    status: listStatusSchema.optional(),
    score: z.number().finite().min(0).max(10).nullable().optional(),
    episodesWatched: z.number().int().nonnegative().optional(),
    episodeNotifications: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const notifyOnly =
      data.episodeNotifications !== undefined &&
      data.status === undefined &&
      !data.slug &&
      !data.title;
    if (notifyOnly) return;
    if (!data.slug) {
      ctx.addIssue({ code: "custom", path: ["slug"], message: "Required" });
    }
    if (!data.title) {
      ctx.addIssue({ code: "custom", path: ["title"], message: "Required" });
    }
    if (!data.status) {
      ctx.addIssue({ code: "custom", path: ["status"], message: "Required" });
    }
  });

export type ListPostBody = z.infer<typeof listPostBodySchema>;

export function isListNotifyOnlyToggle(body: ListPostBody): boolean {
  return (
    body.episodeNotifications !== undefined &&
    body.status === undefined &&
    !body.slug &&
    !body.title
  );
}

/**
 * POST /api/lists/notify-bulk — set episodeNotifications for many rows
 * (by shikimoriIds) or all rows in a list status.
 */
export const listNotifyBulkBodySchema = z
  .object({
    episodeNotifications: z.boolean(),
    status: listStatusSchema.optional(),
    shikimoriIds: z
      .array(shikimoriIdSchema)
      .min(1)
      .max(500)
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasIds = Boolean(data.shikimoriIds?.length);
    const hasStatus = data.status !== undefined;
    if (hasIds === hasStatus) {
      ctx.addIssue({
        code: "custom",
        message: "Provide either status or shikimoriIds (not both, not neither)",
      });
    }
  });

export type ListNotifyBulkBody = z.infer<typeof listNotifyBulkBodySchema>;

/**
 * POST /api/lists/bulk-edit — mass move (setStatus) or delete list rows
 * by shikimoriIds or all rows in a fromStatus tab.
 */
export const listBulkEditBodySchema = z
  .object({
    action: z.enum(["setStatus", "delete"]),
    toStatus: listStatusSchema.optional(),
    fromStatus: listStatusSchema.optional(),
    shikimoriIds: z
      .array(shikimoriIdSchema)
      .min(1)
      .max(500)
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasIds = Boolean(data.shikimoriIds?.length);
    const hasFrom = data.fromStatus !== undefined;
    if (hasIds === hasFrom) {
      ctx.addIssue({
        code: "custom",
        message: "Provide either fromStatus or shikimoriIds (not both, not neither)",
      });
    }
    if (data.action === "setStatus") {
      if (!data.toStatus) {
        ctx.addIssue({
          code: "custom",
          path: ["toStatus"],
          message: "Required for setStatus",
        });
      } else if (data.fromStatus && data.fromStatus === data.toStatus) {
        ctx.addIssue({
          code: "custom",
          path: ["toStatus"],
          message: "toStatus must differ from fromStatus",
        });
      }
    }
  });

export type ListBulkEditBody = z.infer<typeof listBulkEditBodySchema>;

