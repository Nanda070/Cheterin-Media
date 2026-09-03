import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { listActivityEvents } from "@/lib/db/schema";

export function recordListActivity(input: {
  userId: string;
  action: "added" | "finished" | "status";
  status?: string | null;
  shikimoriId: number;
  slug: string;
  title: string;
  poster?: string | null;
}) {
  try {
    getDb()
      .insert(listActivityEvents)
      .values({
        id: crypto.randomUUID(),
        userId: input.userId,
        action: input.action,
        status: input.status || null,
        shikimoriId: input.shikimoriId,
        slug: input.slug,
        title: input.title,
        poster: input.poster || null,
        createdAt: new Date(),
      })
      .run();
  } catch {
    /* non-fatal */
  }
}

export function getListActivity(userId: string, limit = 30) {
  return getDb()
    .select()
    .from(listActivityEvents)
    .where(eq(listActivityEvents.userId, userId))
    .orderBy(desc(listActivityEvents.createdAt))
    .limit(limit)
    .all();
}
