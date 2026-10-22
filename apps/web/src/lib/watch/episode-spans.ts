import { eq } from "drizzle-orm";
import { resolveEpisodeSources, type AnicliResolve } from "@/lib/anicli/client";
import { getDb } from "@/lib/db";
import { titleEpisodeSpans } from "@/lib/db/schema";
import { resolveWithTimeout } from "@/lib/watch/sources";

/**
 * Per-title "last playable episode" store.
 *
 * One number for every surface (anime card, TV, watch SSR, client player):
 * the max episode any provider can play right now. Fed by every resolve
 * (`provider_spans` from the bridge) and by AniLibria release lists, so the
 * title page does not have to resolve Kodik itself on each render.
 */

export type SpanEntry = { n: number; at: number };
export type SpanMap = Record<string, SpanEntry>;

/** A provider that has not been seen for this long no longer raises the ceiling. */
export const SPAN_PROVIDER_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const STALE_ONGOING_MS = 30 * 60 * 1000;
const STALE_RELEASED_MS = 24 * 60 * 60 * 1000;
const PROBE_BUDGET_MS = 3500;
/** Same span seen again within this window is not rewritten (one write per render otherwise). */
const REWRITE_AFTER_MS = 10 * 60 * 1000;

function positiveInt(value: unknown): number {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Fresh provider spans replace older ones; providers missing from this resolve are kept. */
export function mergeEpisodeSpans(
  prev: SpanMap,
  incoming: Record<string, unknown> | null | undefined,
  now: number,
): SpanMap {
  const out: SpanMap = { ...prev };
  for (const [provider, raw] of Object.entries(incoming || {})) {
    const n = positiveInt(raw);
    if (n) out[provider] = { n, at: now };
  }
  return out;
}

export function spanMapPlayable(
  map: SpanMap,
  now: number,
  maxAgeMs = SPAN_PROVIDER_MAX_AGE_MS,
): number {
  let best = 0;
  for (const entry of Object.values(map)) {
    if (!entry || now - entry.at > maxAgeMs) continue;
    best = Math.max(best, positiveInt(entry.n));
  }
  return best;
}

export function episodeSpanIsStale(
  updatedAt: number | null | undefined,
  isOngoing: boolean,
  now: number,
): boolean {
  if (!updatedAt) return true;
  return now - updatedAt > (isOngoing ? STALE_ONGOING_MS : STALE_RELEASED_MS);
}

/**
 * Store key: the Shikimori id when known, else the catalog id of the title
 * (`al10364`). Many fresh AniLibria releases have no Shikimori match, and
 * those are exactly the ones whose Kodik span runs ahead of AniLibria's list.
 */
export function spanKey(
  shikimoriId: unknown,
  catalogId?: string | number | null,
): string | null {
  const sid = positiveInt(shikimoriId);
  if (sid) return `s:${sid}`;
  const cid = String(catalogId ?? "").trim().toLowerCase();
  return /^[a-z]{2}\d+$/.test(cid) ? `c:${cid}` : null;
}

function shikiFromKey(key: string): number | null {
  return key.startsWith("s:") ? positiveInt(key.slice(2)) || null : null;
}

function parseSpans(raw: string | null | undefined): SpanMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: SpanMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const e = v as Partial<SpanEntry> | null;
      const n = positiveInt(e?.n);
      const at = Number(e?.at);
      if (n && Number.isFinite(at)) out[k] = { n, at };
    }
    return out;
  } catch {
    return {};
  }
}

export type StoredEpisodeSpan = {
  playable: number;
  spans: SpanMap;
  updatedAt: number;
  /**
   * Newest sighting of a non-AniLibria provider (0 = never). AniLibria's own
   * listing is rewritten on every page render, so `updatedAt` alone says
   * nothing about whether Kodik/Alloha were ever asked.
   */
  secondaryAt: number;
};

export function secondarySeenAt(map: SpanMap): number {
  let at = 0;
  for (const [provider, entry] of Object.entries(map)) {
    if (provider !== "anilibria" && entry) at = Math.max(at, Number(entry.at) || 0);
  }
  return at;
}

export function readEpisodeSpan(key: string | null | undefined): StoredEpisodeSpan | null {
  const sid = key || null;
  if (!sid) return null;
  try {
    const row = getDb()
      .select()
      .from(titleEpisodeSpans)
      .where(eq(titleEpisodeSpans.titleKey, sid))
      .get();
    if (!row) return null;
    const spans = parseSpans(row.spans);
    return {
      spans,
      playable: spanMapPlayable(spans, Date.now()),
      updatedAt: row.updatedAt.getTime(),
      secondaryAt: secondarySeenAt(spans),
    };
  } catch {
    return null;
  }
}

/** Fail-open: a broken store must never break playback or page render. */
export function recordEpisodeSpans(
  key: string | null | undefined,
  incoming: Record<string, unknown> | null | undefined,
): number {
  const sid = key || null;
  if (!sid || !incoming || !Object.keys(incoming).length) return 0;
  try {
    const db = getDb();
    const now = Date.now();
    const row = db
      .select()
      .from(titleEpisodeSpans)
      .where(eq(titleEpisodeSpans.titleKey, sid))
      .get();
    const prev = parseSpans(row?.spans);
    const spans = mergeEpisodeSpans(prev, incoming, now);
    const playable = spanMapPlayable(spans, now);
    if (!playable) return 0;
    const unchanged =
      row &&
      Object.keys(spans).every(
        (k) => prev[k]?.n === spans[k].n && now - prev[k].at < REWRITE_AFTER_MS,
      );
    if (unchanged) return playable;
    const values = {
      spans: JSON.stringify(spans),
      playable,
      updatedAt: new Date(now),
    };
    if (row) {
      db.update(titleEpisodeSpans)
        .set(values)
        .where(eq(titleEpisodeSpans.titleKey, sid))
        .run();
    } else {
      db.insert(titleEpisodeSpans).values({ titleKey: sid, ...values }).run();
    }
    return playable;
  } catch {
    return 0;
  }
}

/** Spans a resolve payload proves (new bridge field, else Kodik/AL fallbacks). */
export function spansFromResolve(
  resolved: Pick<AnicliResolve, "provider_spans" | "episodes_playable"> | null | undefined,
): Record<string, number> {
  if (!resolved) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(resolved.provider_spans || {})) {
    const n = positiveInt(v);
    if (n) out[k] = n;
  }
  return out;
}

const inflight = new Map<string, Promise<number>>();
/** Probe attempts (hit or miss) — titles with no secondary provider are not re-probed every render. */
const lastProbeAt = new Map<string, number>();
const LAST_PROBE_MAX_KEYS = 5000;

function startProbe(
  sid: string,
  opts: Parameters<typeof loadProviderPlayable>[0],
): Promise<number> {
  const running = inflight.get(sid);
  if (running) return running;
  if (lastProbeAt.size > LAST_PROBE_MAX_KEYS) lastProbeAt.clear();
  lastProbeAt.set(sid, Date.now());
  const probe = resolveEpisodeSources({
    title: opts.title,
    titleEn: opts.titleEn,
    episode: 1,
    shikimoriId: shikiFromKey(sid),
    skipAnilibria: true,
    kind: opts.kind,
    year: opts.year,
    providers: "kodik,alloha,collaps",
  })
    .then((resolved) => recordEpisodeSpans(sid, spansFromResolve(resolved)))
    .catch(() => 0)
    .finally(() => inflight.delete(sid));
  inflight.set(sid, probe);
  return probe;
}

/**
 * Last playable episode for a title page (anime card / TV), without making
 * the page wait on a full resolve every render: serve the stored span and
 * refresh it in the background when stale. Only a title we know nothing about
 * waits (bounded) on one secondary-provider probe; a probe that misses the
 * budget still records its result for the next render.
 */
export async function loadProviderPlayable(opts: {
  /** From `spanKey(...)`. */
  key: string | null | undefined;
  isOngoing: boolean;
  /**
   * Allow a bridge probe when the store is stale. Callers pass false for
   * released titles whose primary list is already complete, so crawlers
   * walking the sitemap do not fan out into Kodik lookups.
   */
  probe: boolean;
  title: string;
  titleEn?: string | null;
  kind?: string | null;
  year?: number | null;
}): Promise<number> {
  const sid = opts.key || null;
  if (!sid) return 0;
  const stored = readEpisodeSpan(sid);
  const now = Date.now();
  const fresh =
    !episodeSpanIsStale(stored?.secondaryAt, opts.isOngoing, now) ||
    !episodeSpanIsStale(lastProbeAt.get(sid), opts.isOngoing, now);
  if (fresh || !opts.probe) return stored?.playable || 0;

  const probe = startProbe(sid, opts);
  if (stored) return stored.playable;
  const probed = await resolveWithTimeout(probe, PROBE_BUDGET_MS);
  return probed || 0;
}
