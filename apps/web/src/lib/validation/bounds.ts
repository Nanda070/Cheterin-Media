import { z } from "zod";

/** Hard caps — reject with 400; floats truncated toward zero before check. */
export const MAX_EPISODE = 10_000;
/** Per-episode resume position (12h covers OVAs / specials). */
export const MAX_SECONDS = 12 * 60 * 60;

function truncNumber(v: unknown): unknown {
  if (typeof v !== "number" || !Number.isFinite(v)) return v;
  return Math.trunc(v);
}

/** Episode number: integer ≥1 after trunc; out of range → Zod fail → 400. */
export const episodeBoundSchema = z.preprocess(
  truncNumber,
  z.number().int().min(1).max(MAX_EPISODE),
);

/** Optional nullable episode (comments). */
export const optionalEpisodeBoundSchema = z.preprocess((v) => {
  if (v === null || v === undefined) return v;
  return truncNumber(v);
}, z.number().int().min(1).max(MAX_EPISODE).nullable().optional());

/** Watch / comment seconds: integer ≥0 after trunc. */
export const secondsBoundSchema = z.preprocess(
  truncNumber,
  z.number().int().min(0).max(MAX_SECONDS),
);

export const optionalSecondsBoundSchema = z.preprocess((v) => {
  if (v === null || v === undefined) return v;
  return truncNumber(v);
}, z.number().int().min(0).max(MAX_SECONDS).optional());

export const optionalNullableSecondsBoundSchema = z.preprocess((v) => {
  if (v === null || v === undefined) return v;
  return truncNumber(v);
}, z.number().int().min(0).max(MAX_SECONDS).nullable().optional());
