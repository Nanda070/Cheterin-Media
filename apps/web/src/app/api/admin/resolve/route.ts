import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveEpisodeSources } from "@/lib/anicli/client";
import { getProviderOverride } from "@/lib/matching/overrides";
import { toWatchSources } from "@/lib/watch/sources";

export const dynamic = "force-dynamic";

/** Admin-only re-resolve with raw JSON for health debugging. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const url = new URL(req.url);
  const title = url.searchParams.get("title")?.trim() || "";
  const episode = Number(url.searchParams.get("episode") || "1");
  const shikimoriId = url.searchParams.get("shikimori_id");
  if (!title) return NextResponse.json({ error: "title_required" }, { status: 400 });

  const override =
    shikimoriId && Number(shikimoriId) > 0
      ? getProviderOverride(Number(shikimoriId))
      : null;
  const resolved = await resolveEpisodeSources({
    title,
    episode: Number.isFinite(episode) ? episode : 1,
    shikimoriId: shikimoriId || undefined,
    anilibriaId: override?.anilibriaId || url.searchParams.get("anilibria_id"),
  });
  return NextResponse.json({
    found: resolved.found,
    error: resolved.error || null,
    providers: resolved.sources?.map((s) => s.provider) || [],
    episodes_available: resolved.episodes_available || [],
    episodes_total: resolved.episodes_total || 0,
    override,
    sources: toWatchSources(resolved.sources || []),
    raw: resolved,
  });
}
