import { NextResponse } from "next/server";
import { anilibriaSlug } from "@/lib/anicli/client";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";

const MOODS: Record<string, string[]> = {
  cozy: ["повседневность", "романтика", "сёдзё", "музыка"],
  action: ["экшен", "сёнен", "боевые искусства", "меха"],
  dark: ["психологическое", "триллер", "ужасы", "детектив"],
  funny: ["комедия", "пародия", "гарем"],
  epic: ["фэнтези", "приключения", "драма"],
};

export async function GET(req: Request) {
  const mood = (new URL(req.url).searchParams.get("mood") || "action").toLowerCase();
  const tags = MOODS[mood] || MOODS.action!;
  const snap = readCatalogSnapshot();
  const pool = (snap?.results || []).filter((card) => {
    const genres = (card.genres || []).map((g) => String(g).toLowerCase());
    return tags.some((t) => genres.some((g) => g.includes(t)));
  });
  const source = pool.length ? pool : snap?.results || [];
  if (!source.length) {
    return NextResponse.json({ error: "empty" }, { status: 503 });
  }
  const pick = source[Math.floor(Math.random() * source.length)]!;
  const slug =
    typeof pick.slug === "string" && pick.slug
      ? pick.slug
      : anilibriaSlug({
          id: pick.id,
          title: pick.title,
          title_en: pick.title_en,
        });
  return NextResponse.json({
    slug,
    title: pick.title || pick.title_en || null,
    mood,
  });
}
