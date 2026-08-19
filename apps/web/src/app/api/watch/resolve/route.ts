import { NextResponse } from "next/server";
import { resolveEpisodeSources } from "@/lib/anicli/client";
import { toWatchSources } from "@/lib/watch/sources";
import {
  checkResolveRateLimit,
  clientIpFromRequest,
  getResolveCached,
  recordResolveMetric,
  resolveCacheKey,
  setResolveCached,
} from "@/lib/watch/resolve-guard";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const title = url.searchParams.get("title")?.trim() || "";
  const episode = Number(url.searchParams.get("episode"));
  if (!title || !Number.isFinite(episode) || episode < 1) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const ip = clientIpFromRequest(req);
  if (!checkResolveRateLimit(ip)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const titleEn = url.searchParams.get("title_en");
  const shikimoriId = url.searchParams.get("shikimori_id");
  const anilibriaId = url.searchParams.get("anilibria_id");
  const kind = url.searchParams.get("kind");
  const yearRaw = url.searchParams.get("year");
  const year = yearRaw != null && yearRaw !== "" ? Number(yearRaw) : undefined;
  const skipAnilibria = url.searchParams.get("skip_anilibria") === "true";
  const providers = url.searchParams.get("providers");

  const cacheKey = resolveCacheKey({
    title,
    title_en: titleEn || "",
    episode,
    shikimori_id: shikimoriId || "",
    anilibria_id: anilibriaId || "",
    kind: kind || "",
    year: year != null && Number.isFinite(year) ? year : "",
    skip_anilibria: skipAnilibria ? "true" : "",
    providers: providers || "",
  });

  const cached = getResolveCached(cacheKey);
  if (cached) {
    recordResolveMetric(1, cached.status);
    return new NextResponse(cached.body, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "X-Resolve-Cache": "hit",
      },
    });
  }

  const started = Date.now();
  let metricStatus = 200;
  let payload: Record<string, unknown>;

  try {
    const resolved = await resolveEpisodeSources({
      title,
      titleEn: titleEn || undefined,
      episode,
      shikimoriId: shikimoriId || undefined,
      anilibriaId: anilibriaId || undefined,
      kind: kind || undefined,
      year: year != null && Number.isFinite(year) ? year : undefined,
      skipAnilibria,
      providers: providers || undefined,
    });

    if (resolved.error === "bridge_unavailable") {
      metricStatus = 502;
    }

    payload = {
      found: resolved.found,
      sources: toWatchSources(resolved.sources || []),
      episodes_available: resolved.episodes_available || [],
      episodes_total: Math.max(
        resolved.release?.episodes_total || 0,
        resolved.episodes_total || 0,
      ),
      error: resolved.error || null,
    };
  } catch {
    metricStatus = 502;
    payload = {
      found: false,
      sources: [],
      episodes_available: [],
      episodes_total: 0,
      error: "bridge_unavailable",
    };
  }

  recordResolveMetric(Date.now() - started, metricStatus);

  const body = JSON.stringify(payload);
  // Cache successes and soft misses (found:false without bridge down).
  if (metricStatus === 200) {
    setResolveCached(cacheKey, body, 200);
  }

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "X-Resolve-Cache": "miss",
    },
  });
}
