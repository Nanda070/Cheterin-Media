import { z } from "zod";

/** POST /api/comments/report — free-text reason/details are trimmed and capped by the handler. */
export const commentReportBodySchema = z.object({
  commentId: z.string().trim().max(64).optional(),
  reason: z.string().max(300).optional(),
  details: z.string().max(2000).optional(),
});

export type CommentReportBody = z.infer<typeof commentReportBodySchema>;
