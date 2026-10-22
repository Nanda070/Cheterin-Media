import { NextResponse } from "next/server";
import {
  BRIDGE_UNAVAILABLE,
  resolveEpisodeSources,
} from "@/lib/anicli/client";
import { getProviderOverride } from "@/lib/matching/overrides";
import {
  recordEpisodeSpans,
  spanKey,
  spansFromResolve,
} from "@/lib/watch/episode-spans";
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
  if (!(await checkResolveRateLimit(ip))) {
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
  const override =
    shikimoriId && Number(shikimoriId) > 0
      ? getProviderOverride(Number(shikimoriId))
      : null;
  const pinnedAl = override?.anilibriaId || anilibriaId;
  const pinnedKodik = override?.kodikId || null;

  const cacheKey = resolveCacheKey({
    title,
    title_en: titleEn || "",
    episode,
    shikimori_id: shikimoriId || "",
    anilibria_id: pinnedAl || "",
    kodik_id: pinnedKodik || "",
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
  let payload: Record<string, unknown> = {
    found: false,
    sources: [],
    episodes_available: [],
    episodes_total: 0,
    error: null,
  };

  try {
    const resolved = await resolveEpisodeSources({
      title,
      titleEn: titleEn || undefined,
      episode,
      shikimoriId: shikimoriId || undefined,
      anilibriaId: pinnedAl || undefined,
      kodikId: pinnedKodik || undefined,
      kind: kind || undefined,
      year: year != null && Number.isFinite(year) ? year : undefined,
      skipAnilibria,
      providers: providers || undefined,
    });

    if (resolved.error === BRIDGE_UNAVAILABLE) {
      metricStatus = 502;
    }

    payload = {
      found: resolved.found,
      sources: toWatchSources(resolved.sources || []).sort((a, b) => {
        // Keep provider preference (AniLibria > Kodik > …) ahead of raw confidence
        // so medium-confidence Kodik still appears as an alternate, not omitted.
        const order: Record<string, number> = {
          anilibria: 0,
          kodik: 1,
          alloha: 2,
        };
        const pa = order[a.provider] ?? 9;
        const pb = order[b.provider] ?? 9;
        if (pa !== pb) return pa - pb;
        const ac = a.confidence ?? 0.5;
        const bc = b.confidence ?? 0.5;
        if (Math.abs(bc - ac) > 0.05) return bc - ac;
        return 0;
      }),
      episodes_available: resolved.episodes_available || [],
      episodes_total: Math.max(
        resolved.release?.episodes_total || 0,
        resolved.episodes_total || 0,
      ),
      episodes_playable:
        typeof resolved.episodes_playable === "number"
          ? resolved.episodes_playable
          : null,
      provider_spans: resolved.provider_spans || undefined,
      error: resolved.error || null,
      providers: resolved.providers || undefined,
      providers_status: resolved.providers_status || undefined,
    };
  } catch {
    metricStatus = 502;
    payload = {
      found: false,
      sources: [],
      episodes_available: [],
      episodes_total: 0,
      error: BRIDGE_UNAVAILABLE,
    };
  }

  const sidNum = shikimoriId && Number(shikimoriId) > 0 ? Number(shikimoriId) : null;
  const spansKey = spanKey(sidNum, anilibriaId ? `al${anilibriaId}` : null);
  if (spansKey && metricStatus === 200) {
    recordEpisodeSpans(
      spansKey,
      spansFromResolve(payload as Parameters<typeof spansFromResolve>[0]),
    );
  }
  const sourceList = Array.isArray(payload.sources) ? payload.sources : [];
  const hasKodik = sourceList.some(
    (s) => (s as { provider?: string }).provider === "kodik",
  );
  const statusMap =
    payload.providers_status && typeof payload.providers_status === "object"
      ? (payload.providers_status as Record<string, string>)
      : null;
  const kodikStatus = statusMap?.kodik;
  const primaryProvider =
    sourceList[0] != null
      ? (sourceList[0] as { provider?: string }).provider
      : null;
  // Prefer recording kodik ok/fail when that provider was attempted.
  const metricProvider =
    kodikStatus === "ok" || hasKodik
      ? "kodik"
      : kodikStatus && kodikStatus !== "ok"
        ? `kodik:${kodikStatus}`
        : primaryProvider;
  recordResolveMetric(Date.now() - started, metricStatus, {
    provider: metricProvider,
    shikimoriId: sidNum,
  });
  try {
    const { recordResolveOutcome } = await import("@/lib/matching/quarantine");
    recordResolveOutcome({
      shikimoriId: sidNum,
      found: Boolean(payload.found) && metricStatus === 200,
    });
  } catch {
    /* ignore */
  }

  const body = JSON.stringify(payload);
  if (metricStatus === 200) {
    setResolveCached(cacheKey, body, 200, { shikimoriId: sidNum });
  }

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "X-Resolve-Cache": "miss",
    },
  });
}
