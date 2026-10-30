import { z } from "zod";
import { MAX_EPISODE, MAX_SECONDS } from "./bounds";

/** One guest-side progress row (mirrors localStorage). */
export const guestProgressItemSchema = z.object({
  shikimoriId: z.number().int().positive(),
  slug: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(500),
  poster: z.string().max(2000).optional(),
  episode: z.number().int().min(1).max(MAX_EPISODE),
  seconds: z.number().int().min(0).max(MAX_SECONDS).optional(),
});

/** POST /api/guest/merge — batch of guest progress rows. */
export const guestMergeBodySchema = z.object({
  progress: z.array(guestProgressItemSchema).max(500).optional(),
});

export type GuestProgressItem = z.infer<typeof guestProgressItemSchema>;
export type GuestMergeBody = z.infer<typeof guestMergeBodySchema>;
