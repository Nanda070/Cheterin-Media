import { z } from "zod";
import { shikimoriIdSchema } from "./common";

/** POST /api/categories — create a category, or add an anime to one (when categoryId + item fields are set). */
export const categoryPostBodySchema = z.object({
  name: z.string().max(200).optional(),
  isPublic: z.boolean().optional(),
  categoryId: z.string().trim().min(1).max(64).optional(),
  shikimoriId: shikimoriIdSchema.optional(),
  slug: z.string().trim().min(1).max(500).optional(),
  title: z.string().trim().min(1).max(500).optional(),
  poster: z.string().max(2000).nullish(),
});

/** PATCH /api/categories — rename and/or toggle visibility. */
export const categoryPatchBodySchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().max(200).optional(),
  isPublic: z.boolean().optional(),
});

export type CategoryPostBody = z.infer<typeof categoryPostBodySchema>;
export type CategoryPatchBody = z.infer<typeof categoryPatchBodySchema>;
