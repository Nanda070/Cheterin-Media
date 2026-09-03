import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { parseStringList } from "@/lib/catalog/blacklist";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  return NextResponse.json({
    genres: parseStringList(user.blacklistGenres),
    titles: parseStringList(user.blacklistTitles),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }
  let body: { genres?: string[]; titles?: string[] };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const genres = Array.isArray(body.genres)
    ? body.genres.map((g) => String(g).trim().toLowerCase()).filter(Boolean).slice(0, 40)
    : parseStringList(user.blacklistGenres);
  const titles = Array.isArray(body.titles)
    ? body.titles.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 80)
    : parseStringList(user.blacklistTitles);
  getDb()
    .update(users)
    .set({
      blacklistGenres: genres.length ? JSON.stringify(genres) : null,
      blacklistTitles: titles.length ? JSON.stringify(titles) : null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .run();
  return NextResponse.json({ ok: true, genres, titles });
}
