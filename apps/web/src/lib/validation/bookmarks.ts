import { z } from "zod";
import { MAX_EPISODE, optionalSecondsBoundSchema } from "./bounds";
import { shikimoriIdSchema } from "./common";

/**
 * POST /api/player/bookmarks — save a bookmark, or (`action: "rebuffer"`)
 * record a rebuffer event.
 */
export const playerBookmarkPostBodySchema = z.object({
  action: z.string().max(32).optional(),
  slug: z.string().trim().max(500).optional(),
  episode: z.number().int().min(1).max(MAX_EPISODE).nullish(),
  seconds: optionalSecondsBoundSchema,
  note: z.string().max(2000).nullish(),
  shikimoriId: shikimoriIdSchema.nullish(),
  provider: z.string().max(64).nullish(),
  rebufferCount: z.number().int().min(0).max(100_000).optional(),
  rebufferMs: z.number().int().min(0).max(24 * 60 * 60 * 1000).optional(),
});

export type PlayerBookmarkPostBody = z.infer<typeof playerBookmarkPostBodySchema>;
