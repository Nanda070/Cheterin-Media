import { z } from "zod";
import { shikimoriIdSchema } from "./common";

/** POST /api/comments */
export const commentPostBodySchema = z.object({
  shikimoriId: shikimoriIdSchema,
  body: z.string().trim().min(2).max(2000),
  episode: z.number().int().positive().nullable().optional(),
  timestampSeconds: z.number().finite().nonnegative().nullable().optional(),
  slug: z.string().trim().max(500).nullable().optional(),
  isSpoiler: z.boolean().optional(),
});

export type CommentPostBody = z.infer<typeof commentPostBodySchema>;

/** DELETE /api/comments */
export const commentDeleteBodySchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export type CommentDeleteBody = z.infer<typeof commentDeleteBodySchema>;
