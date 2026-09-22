import { z } from "zod";
import { shikimoriIdSchema } from "./common";

/** POST /api/progress — upsert watch position. */
export const progressPostBodySchema = z.object({
  shikimoriId: shikimoriIdSchema,
  slug: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(500),
  poster: z.string().max(2000).nullable().optional(),
  episode: z.number().int().positive(),
  seconds: z.number().finite().nonnegative().optional(),
});

export type ProgressPostBody = z.infer<typeof progressPostBodySchema>;
