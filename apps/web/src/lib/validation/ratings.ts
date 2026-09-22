import { z } from "zod";
import { shikimoriIdSchema } from "./common";

/** POST /api/ratings — score 1–10. */
export const ratingPostBodySchema = z.object({
  shikimoriId: shikimoriIdSchema,
  score: z.number().int().min(1).max(10),
});

export type RatingPostBody = z.infer<typeof ratingPostBodySchema>;
