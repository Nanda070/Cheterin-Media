import { NextResponse } from "next/server";
import { getProviderOverride } from "@/lib/matching/overrides";
import { getDb } from "@/lib/db";
import { resolveMetrics, badEpisodeMarks } from "@/lib/db/schema";
import { desc, eq, and, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

/** «Why this match?» — explain provider binding for a title. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const shikimoriId = Number(url.searchParams.get("shikimori_id") || "0");
  const slug = url.searchParams.get("slug")?.trim() || "";
  const episode = Number(url.searchParams.get("episode") || "1");

  const override =
    Number.isFinite(shikimoriId) && shikimoriId > 0
      ? getProviderOverride(shikimoriId)
      : null;

  const recent = slug
    ? getDb()
        .select()
        .from(resolveMetrics)
        .where(eq(resolveMetrics.slug, slug))
        .orderBy(desc(resolveMetrics.createdAt))
        .limit(8)
        .all()
    : [];

  const badCount = slug
    ? Number(
        getDb()
          .select({ n: sql<number>`count(*)` })
          .from(badEpisodeMarks)
          .where(
            and(eq(badEpisodeMarks.slug, slug), eq(badEpisodeMarks.episode, episode)),
          )
          .get()?.n || 0,
      )
    : 0;

  return NextResponse.json({
    explanation: override
      ? "Админский pin провайдеров (provider_overrides)"
      : "Автоматический матчинг по названию / Shikimori id через bridge",
    override,
    recentProviders: recent.map((r) => ({
      provider: r.provider,
      status: r.status,
      latencyMs: r.latencyMs,
      at: r.createdAt.toISOString(),
    })),
    badEpisodeMarks: badCount,
    demoteHint: badCount >= 3,
  });
}
