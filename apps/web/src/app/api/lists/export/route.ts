import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import { buildListsExport, listsExportToCsv } from "@/lib/lists/export";

export const dynamic = "force-dynamic";

/**
 * Export lists.
 * - format=json|csv — full ChetMedia export (statuses + custom categories)
 * - format=mal|anilist — legacy MAL/AniList-shaped JSON (no external upload)
 */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const format = (new URL(req.url).searchParams.get("format") || "json").toLowerCase();

  if (format === "json" || format === "csv") {
    const payload = buildListsExport(user.id);
    if (!payload) {
      return NextResponse.json({ error: "user_not_found" }, { status: 404 });
    }
    if (format === "csv") {
      const csv = listsExportToCsv(payload);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="chetmedia-lists.csv"`,
        },
      });
    }
    return NextResponse.json(payload, {
      headers: {
        "Content-Disposition": `attachment; filename="chetmedia-lists.json"`,
      },
    });
  }

  const rows = getDb().select().from(userLists).where(eq(userLists.userId, user.id)).all();

  if (format === "anilist") {
    const payload = {
      user: { name: user.username },
      lists: rows.map((r) => ({
        mediaId: r.shikimoriId,
        status: mapAni(r.status),
        score: r.score,
        progress: r.episodesWatched,
        media: { title: { romaji: r.title }, idMal: r.shikimoriId },
      })),
    };
    return NextResponse.json(payload, {
      headers: {
        "Content-Disposition": `attachment; filename="chetmedia-anilist.json"`,
      },
    });
  }

  if (format === "mal") {
    const payload = {
      user: { name: user.username },
      myanimelist: rows.map((r) => ({
        series_animedb_id: r.shikimoriId,
        series_title: r.title,
        my_status: mapMal(r.status),
        my_score: r.score || 0,
        my_watched_episodes: r.episodesWatched,
      })),
    };
    return NextResponse.json(payload, {
      headers: {
        "Content-Disposition": `attachment; filename="chetmedia-mal.json"`,
      },
    });
  }

  return NextResponse.json({ error: "bad_format" }, { status: 400 });
}

function mapMal(s: string) {
  if (s === "watching") return "Watching";
  if (s === "completed") return "Completed";
  if (s === "planned") return "Plan to Watch";
  if (s === "dropped") return "Dropped";
  if (s === "rewatching") return "Watching";
  return s;
}

function mapAni(s: string) {
  if (s === "watching") return "CURRENT";
  if (s === "completed") return "COMPLETED";
  if (s === "planned") return "PLANNING";
  if (s === "dropped") return "DROPPED";
  if (s === "rewatching") return "REPEATING";
  return "CURRENT";
}
