import { z } from "zod";

/** POST /api/account/delete — typed confirmation must match the username. */
export const accountDeleteBodySchema = z.object({
  confirm: z.string().max(100).optional(),
});

export type AccountDeleteBody = z.infer<typeof accountDeleteBodySchema>;
