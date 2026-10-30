import { z } from "zod";

/** POST /api/drops/[publicId]/lobby — chat or vote. Sender is never taken from the body identity-wise. */
export const dropLobbyPostBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("chat"),
    message: z.string().trim().min(1).max(400),
    sender: z.string().trim().max(24).optional(),
  }),
  z.object({
    action: z.literal("vote"),
    choice: z
      .string()
      .trim()
      .regex(/^(keep|ep:\d{1,4})$/, "invalid_choice")
      .default("keep"),
    sender: z.string().trim().max(24).optional(),
  }),
]);

export type DropLobbyPostBody = z.infer<typeof dropLobbyPostBodySchema>;

/** POST /api/drops — admin schedules a drop night. */
export const dropCreateBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  slug: z.string().trim().min(1).max(300),
  shikimoriId: z.number().int().positive(),
  episode: z.number().int().min(1).max(10_000).optional().default(1),
  poster: z
    .string()
    .trim()
    .max(1000)
    .refine((v) => !v || /^(https?:\/\/|\/)/i.test(v), "invalid_poster")
    .optional(),
  startsAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), "invalid_date"),
});

export type DropCreateBody = z.infer<typeof dropCreateBodySchema>;
