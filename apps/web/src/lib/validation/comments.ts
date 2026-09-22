import { z } from "zod";
import {
  optionalEpisodeBoundSchema,
  optionalNullableSecondsBoundSchema,
} from "./bounds";
import { shikimoriIdSchema, shikimoriIdParamSchema } from "./common";

/** POST /api/comments */
export const commentPostBodySchema = z.object({
  shikimoriId: shikimoriIdSchema,
  body: z.string().trim().min(2).max(2000),
  episode: optionalEpisodeBoundSchema,
  timestampSeconds: optionalNullableSecondsBoundSchema,
  slug: z.string().trim().max(500).nullable().optional(),
  isSpoiler: z.boolean().optional(),
  /** Quote another comment in the same title/episode thread. */
  quoteOfId: z.string().trim().min(1).max(128).nullable().optional(),
});

export type CommentPostBody = z.infer<typeof commentPostBodySchema>;

/** DELETE /api/comments */
export const commentDeleteBodySchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export type CommentDeleteBody = z.infer<typeof commentDeleteBodySchema>;

/** GET /api/comments — query (episode optional; when set must be ≥1). */
export const commentGetQuerySchema = z.object({
  shikimoriId: shikimoriIdParamSchema,
  episode: z.preprocess((v) => {
    if (v === undefined || v === null || v === "") return undefined;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isFinite(n)) return v;
    return Math.trunc(n);
  }, z.number().int().min(1).max(10_000).optional()),
});

export type CommentGetQuery = z.infer<typeof commentGetQuerySchema>;
