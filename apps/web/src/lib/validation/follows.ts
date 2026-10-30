import { z } from "zod";

/** POST/DELETE /api/follows — target username; `action: "unfollow"` also unfollows. */
export const followBodySchema = z.object({
  username: z.string().trim().max(64).optional(),
  action: z.string().max(32).optional(),
});

export type FollowBody = z.infer<typeof followBodySchema>;
