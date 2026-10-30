import { z } from "zod";

/** PATCH /api/notifications — mark one read, or all read. */
export const notificationPatchBodySchema = z.object({
  action: z.enum(["read", "read_all"]).optional(),
  id: z.string().trim().max(64).optional(),
});

export type NotificationPatchBody = z.infer<typeof notificationPatchBodySchema>;
