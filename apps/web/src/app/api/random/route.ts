import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { anilibriaSlug, fetchAnicliOngoing } from "@/lib/anicli/client";
import { filterBlacklisted } from "@/lib/catalog/blacklist";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  let ongoing = await fetchAnicliOngoing();
  const user = await getCurrentUser();
  if (user) {
    const prefs = getDb()
      .select({
        blacklistGenres: users.blacklistGenres,
        blacklistTitles: users.blacklistTitles,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .get();
    ongoing = filterBlacklisted(ongoing, prefs?.blacklistGenres, prefs?.blacklistTitles);
  }
  if (!ongoing.length) {
    return NextResponse.json(
      { error: "empty", message: "Каталог временно недоступен" },
      { status: 503 },
    );
  }

  const pick = ongoing[Math.floor(Math.random() * ongoing.length)]!;
  const slug = anilibriaSlug(pick);

  return NextResponse.json({
    slug,
    title: pick.title || pick.title_en || null,
  });
}
