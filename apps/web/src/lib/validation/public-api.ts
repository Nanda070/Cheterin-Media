import { z } from "zod";

export const PUBLIC_API_VERSION = 1;
export const PUBLIC_API_RESOURCES = ["changelog", "status", "fan", "catalog"] as const;

export const publicApiQuerySchema = z.object({
  /** Unknown values fall through to the endpoint index (legacy behaviour). */
  resource: z.string().max(32).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.coerce.number().int().min(0).max(1_000_000).optional(),
});
export type PublicApiQuery = z.infer<typeof publicApiQuerySchema>;

export const megaKindSchema = z.enum(["me", "poll", "leaderboard", "tournaments"]);

export const megaGetQuerySchema = z.object({
  kind: megaKindSchema.default("me"),
});

export const megaBadEpisodeSchema = z.object({
  slug: z.string().trim().min(1).max(200),
  episode: z.coerce.number().int().min(1).max(10_000),
  reason: z.string().max(200).optional(),
});

export const megaFanKeyBodySchema = z.object({
  label: z.string().trim().max(40).optional(),
});
