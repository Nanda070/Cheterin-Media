import { NextResponse } from "next/server";
import { resolveEpisodeSources } from "@/lib/anicli/client";
import { toWatchSources } from "@/lib/watch/sources";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const title = url.searchParams.get("title")?.trim() || "";
  const episode = Number(url.searchParams.get("episode"));
  if (!title || !Number.isFinite(episode) || episode < 1) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const titleEn = url.searchParams.get("title_en");
  const shikimoriId = url.searchParams.get("shikimori_id");
  const anilibriaId = url.searchParams.get("anilibria_id");
  const kind = url.searchParams.get("kind");
  const yearRaw = url.searchParams.get("year");
  const year = yearRaw != null && yearRaw !== "" ? Number(yearRaw) : undefined;
  const skipAnilibria = url.searchParams.get("skip_anilibria") === "true";

  const resolved = await resolveEpisodeSources({
    title,
    titleEn: titleEn || undefined,
    episode,
    shikimoriId: shikimoriId || undefined,
    anilibriaId: anilibriaId || undefined,
    kind: kind || undefined,
    year: year != null && Number.isFinite(year) ? year : undefined,
    skipAnilibria,
  });

  return NextResponse.json({
    found: resolved.found,
    sources: toWatchSources(resolved.sources || []),
    episodes_available: resolved.episodes_available || [],
    episodes_total: Math.max(
      resolved.release?.episodes_total || 0,
      resolved.episodes_total || 0,
    ),
    error: resolved.error || null,
  });
}
