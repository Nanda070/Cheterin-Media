import { z } from "zod";

const statusSchema = z.string().max(32);

/** PATCH /api/list-preferences — restore defaults, hide/show one status, or replace the hidden set. */
export const listPreferencesPatchBodySchema = z.object({
  hiddenDefaultLists: z.array(statusSchema).max(20).optional(),
  hide: statusSchema.optional(),
  show: statusSchema.optional(),
  restoreDefaults: z.boolean().optional(),
});

export type ListPreferencesPatchBody = z.infer<typeof listPreferencesPatchBodySchema>;
