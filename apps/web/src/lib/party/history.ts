import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { userPartyHistory } from "@/lib/db/schema";

const REFRESH_MIN_MS = 10 * 60_000;

/** Record or refresh a room/drop the user joined (for profile pin picker). */
export function recordPartyHistory(input: {
  userId: string;
  kind: "room" | "drop";
  ref: string;
  title: string;
  slug?: string | null;
  isPublic?: boolean;
}) {
  try {
    const db = getDb();
    const now = new Date();
    const existing = db
      .select()
      .from(userPartyHistory)
      .where(
        and(
          eq(userPartyHistory.userId, input.userId),
          eq(userPartyHistory.kind, input.kind),
          eq(userPartyHistory.ref, input.ref),
        ),
      )
      .get();
    if (existing) {
      // B5: refresh at most every 10 min — GET/SSE must not write on each poll.
      if (now.getTime() - existing.joinedAt.getTime() < REFRESH_MIN_MS) return;
      db.update(userPartyHistory)
        .set({
          title: input.title,
          slug: input.slug || existing.slug,
          isPublic: input.isPublic ?? existing.isPublic,
          joinedAt: now,
        })
        .where(eq(userPartyHistory.id, existing.id))
        .run();
      return;
    }
    db.insert(userPartyHistory)
      .values({
        id: crypto.randomUUID(),
        userId: input.userId,
        kind: input.kind,
        ref: input.ref,
        title: input.title,
        slug: input.slug || null,
        isPublic: input.isPublic ?? true,
        joinedAt: now,
      })
      .run();
  } catch {
    /* non-fatal */
  }
}
