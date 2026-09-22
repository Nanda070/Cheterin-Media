import { z } from "zod";
import { episodeBoundSchema, optionalSecondsBoundSchema } from "./bounds";
import { shikimoriIdSchema } from "./common";

/** POST /api/progress — upsert watch position. */
export const progressPostBodySchema = z.object({
  shikimoriId: shikimoriIdSchema,
  slug: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(500),
  poster: z.string().max(2000).nullable().optional(),
  episode: episodeBoundSchema,
  seconds: optionalSecondsBoundSchema,
});

export type ProgressPostBody = z.infer<typeof progressPostBodySchema>;
