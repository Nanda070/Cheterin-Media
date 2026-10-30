import { z } from "zod";

/** POST /api/collections (admin) — upsert a curated collection by slug. */
export const collectionPostBodySchema = z.object({
  slug: z.string().max(200).optional(),
  title: z.string().max(300).optional(),
  description: z.string().max(2000).nullish(),
  /** Opaque item list; the handler stores it as JSON. Count is bounded. */
  items: z.array(z.unknown()).max(500).optional(),
  published: z.boolean().optional(),
});

export type CollectionPostBody = z.infer<typeof collectionPostBodySchema>;
