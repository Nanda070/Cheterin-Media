import { z } from "zod";
import { DEFAULT_LIST_STATUSES } from "@/lib/lists/defaults";
import { shikimoriIdSchema } from "./common";

const listStatusSchema = z.enum(DEFAULT_LIST_STATUSES);

export const IMPORT_XML_MAX_BYTES = 4_000_000;
export const IMPORT_ANIXART_MAX_BYTES = 2_000_000;
export const IMPORT_RATINGS_CSV_MAX_BYTES = 2_000_000;

/** POST /api/lists/import-xml */
export const listImportXmlBodySchema = z.object({
  xml: z
    .string()
    .min(1)
    .max(IMPORT_XML_MAX_BYTES)
    .refine((s) => s.trim().length > 0, { message: "Required" }),
});

export type ListImportXmlBody = z.infer<typeof listImportXmlBodySchema>;

/** POST /api/lists/anixart */
export const listImportAnixartBodySchema = z.object({
  text: z
    .string()
    .min(1)
    .max(IMPORT_ANIXART_MAX_BYTES)
    .refine((s) => s.trim().length > 0, { message: "Required" }),
});

export type ListImportAnixartBody = z.infer<typeof listImportAnixartBodySchema>;

/** POST /api/lists/shikimori — pull lists from Shikimori username. */
export const listShikimoriImportBodySchema = z.object({
  action: z.literal("import"),
  username: z.string().trim().min(1).max(128),
});

export type ListShikimoriImportBody = z.infer<typeof listShikimoriImportBodySchema>;

export const listImportDiffRollbackSchema = z.object({
  action: z.literal("rollback"),
  snapshotId: z.string().trim().min(1).max(128),
});

export const listImportDiffMatchSchema = z.object({
  action: z.literal("match"),
  unmatchedId: z.string().trim().min(1).max(128),
  shikimoriId: shikimoriIdSchema,
  slug: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(500),
  poster: z.string().max(2000).nullable().optional(),
  status: listStatusSchema.optional(),
  score: z.number().finite().min(0).max(10).nullable().optional(),
});

export const listImportDiffDismissSchema = z.object({
  action: z.literal("dismiss"),
  unmatchedId: z.string().trim().min(1).max(128),
});

/** POST /api/lists/import-diff */
export const listImportDiffPostBodySchema = z.discriminatedUnion("action", [
  listImportDiffRollbackSchema,
  listImportDiffMatchSchema,
  listImportDiffDismissSchema,
]);

export type ListImportDiffPostBody = z.infer<typeof listImportDiffPostBodySchema>;

/** POST /api/ratings/import-csv */
export const ratingsImportCsvBodySchema = z.object({
  csv: z
    .string()
    .min(1)
    .max(IMPORT_RATINGS_CSV_MAX_BYTES)
    .refine((s) => s.trim().length > 0, { message: "Required" }),
});

export type RatingsImportCsvBody = z.infer<typeof ratingsImportCsvBodySchema>;
