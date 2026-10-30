import { z } from "zod";

/** POST /api/friends — send/accept/decline/remove by username or friendship id. */
export const friendPostBodySchema = z.object({
  username: z.string().trim().max(64).optional(),
  action: z.string().max(32).optional(),
  id: z.string().trim().max(64).optional(),
});

export type FriendPostBody = z.infer<typeof friendPostBodySchema>;
