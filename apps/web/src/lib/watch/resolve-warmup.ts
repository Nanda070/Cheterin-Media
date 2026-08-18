import { resolveEpisodeSources } from "@/lib/anicli/client";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { toWatchSources } from "@/lib/watch/sources";
import {
  resolveCacheKey,
  setResolveCached,
} from "@/lib/watch/resolve-guard";

export async function warmResolveCacheForTopTitles(limit = 100): Promise<{
  attempted: number;
  cached: number;
  errors: number;
}> {
  const snap = readCatalogSnapshot();
  if (!snap?.results?.length) {
    return { attempted: 0, cached: 0, errors: 0 };
  }

  const titles = snap.results.slice(0, limit);
  let cached = 0;
  let errors = 0;

  for (const card of titles) {
    const title =
      (typeof card.title === "string" && card.title) ||
      (typeof card.title_en === "string" && card.title_en) ||
      "";
    if (!title.trim()) continue;

    const shikimoriId =
      typeof card.shikimori_id === "number"
        ? card.shikimori_id
        : typeof card.id === "number"
          ? card.id
          : Number(card.id);
    const titleEn = typeof card.title_en === "string" ? card.title_en : undefined;
    const year = typeof card.year === "number" ? card.year : undefined;
    const kind = typeof card.type === "string" ? card.type : undefined;

    const cacheKey = resolveCacheKey({
      title,
      title_en: titleEn || "",
      episode: 1,
      shikimori_id: Number.isFinite(shikimoriId) ? shikimoriId : "",
      anilibria_id: "",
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
