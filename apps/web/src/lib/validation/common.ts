import { z } from "zod";

/** Positive Shikimori anime id (int). */
export const shikimoriIdSchema = z.number().int().positive();

/** Coerce string query param → positive int (e.g. `?shikimoriId=123`). */
export const shikimoriIdParamSchema = z.coerce.number().int().positive();

export const shikimoriIdQuerySchema = z.object({
  shikimoriId: shikimoriIdParamSchema,
});
