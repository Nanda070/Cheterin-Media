import { resolveEpisodeSources } from "@/lib/anicli/client";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { episodeProgress } from "@/lib/db/schema";
import { toWatchSources } from "@/lib/watch/sources";
import {
  resolveCacheKey,
  setResolveCached,
} from "@/lib/watch/resolve-guard";
import { desc } from "drizzle-orm";

function cardHasAnilibria(card: {
  id?: unknown;
  providers?: unknown;
  primary_provider?: unknown;
  slug?: unknown;
}): boolean {
  const providers = Array.isArray(card.providers)
    ? card.providers.map((p) => String(p).toLowerCase())
    : [];
  if (providers.includes("anilibria")) return true;
  if (String(card.primary_provider || "").toLowerCase() === "anilibria") return true;
  const id = String(card.id || "");
  if (/^al\d+$/i.test(id)) return true;
  return /-al\d+/i.test(String(card.slug || ""));
}

function anilibriaIdFromCard(card: Record<string, unknown>): string | undefined {
  const direct = card.anilibria_id ?? card.anilibriaId;
  if (direct != null && String(direct).trim()) return String(direct);
  const id = String(card.id || "");
  const idMatch = id.match(/^al(\d+)$/i);
  if (idMatch) return idMatch[1];
  const slugMatch = String(card.slug || "").match(/-al(\d+)/i);
  if (slugMatch) return slugMatch[1];
  return undefined;
}

export async function warmResolveCacheForTopTitles(limit = 400): Promise<{
  attempted: number;
  cached: number;
  errors: number;
}> {
  const snap = readCatalogSnapshot();
  if (!snap?.results?.length) {
    return { attempted: 0, cached: 0, errors: 0 };
  }

  const ranked = [...snap.results].sort((a, b) => {
    const aAl = cardHasAnilibria(a) ? 0 : 1;
    const bAl = cardHasAnilibria(b) ? 0 : 1;
    return aAl - bAl;
  });
  const titles = ranked.slice(0, limit);
  let cached = 0;
  let errors = 0;

  for (const card of titles) {
    const rec = card as Record<string, unknown>;
    const title =
      (typeof rec.title === "string" && rec.title) ||
      (typeof rec.title === "string" && rec.title) ||
      (typeof rec.title_en === "string" && rec.title_en) ||
      (typeof rec.title_en === "string" && rec.title_en) ||
      "";
    if (!title.trim()) continue;

    const shikimoriId =
      typeof rec.shikimori_id === "number"
        ? rec.shikimori_id
        : typeof rec.shikimoriId === "number"
          ? rec.shikimoriId
          : typeof rec.id === "number"
            ? rec.id
            : Number(rec.id);
    const titleEn =
      (typeof rec.title_en === "string" && rec.title_en) ||
      (typeof rec.titleEn === "string" && rec.titleEn) ||
      undefined;
    const year = typeof rec.year === "number" ? rec.year : undefined;
    const kind =
      (typeof rec.type === "string" && rec.type) ||
      (typeof rec.kind === "string" && rec.kind) ||
      undefined;
    const anilibriaId = anilibriaIdFromCard(rec);

    const cacheKey = resolveCacheKey({
      title,
      title_en: titleEn || "",
      episode: 1,
      shikimori_id: Number.isFinite(shikimoriId) ? shikimoriId : "",
      anilibria_id: anilibriaId || "",
      kind: kind || "",
      year: year != null && Number.isFinite(year) ? year : "",
      skip_anilibria: "",
    });

    try {
      const resolved = await resolveEpisodeSources({
        title,
        titleEn,
        episode: 1,
        shikimoriId: Number.isFinite(shikimoriId) ? shikimoriId : undefined,
        anilibriaId,
        kind,
        year,
      });
      const payload = {
        found: resolved.found,
        sources: toWatchSources(resolved.sources || []),
        episodes_total: resolved.episodes_total,
        episodes_available: resolved.episodes_available,
        release: resolved.release,
        error: resolved.error,
      };
      const body = JSON.stringify(payload);
      setResolveCached(cacheKey, body, resolved.error === "bridge_unavailable" ? 502 : 200);
      cached += 1;
    } catch {
      errors += 1;
    }

    // Gentle pacing — avoid hammering bridge.
    await new Promise((r) => setTimeout(r, 80));
  }

  return { attempted: titles.length, cached, errors };
}

/** Warm next episode for recent continue-watching rows. */
export async function warmContinueWatching(limit = 40): Promise<number> {
  const rows = getDb()
    .select()
    .from(episodeProgress)
    .orderBy(desc(episodeProgress.updatedAt))
    .limit(limit)
    .all();
  let n = 0;
  for (const row of rows) {
    for (const ep of [row.episode, row.episode + 1]) {
      if (ep < 1) continue;
      const cacheKey = resolveCacheKey({
        title: row.title,
        episode: ep,
        shikimori_id: row.shikimoriId,
      });
      try {
        const resolved = await resolveEpisodeSources({
          title: row.title,
          episode: ep,
          shikimoriId: row.shikimoriId,
        });
        setResolveCached(
          cacheKey,
          JSON.stringify({
            found: resolved.found,
            sources: toWatchSources(resolved.sources || []),
            episodes_available: resolved.episodes_available,
            episodes_total: resolved.episodes_total,
            error: resolved.error,
          }),
          resolved.error === "bridge_unavailable" ? 502 : 200,
          { slug: row.slug, shikimoriId: row.shikimoriId },
        );
        n += 1;
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, 60));
    }
  }
  return n;
}
