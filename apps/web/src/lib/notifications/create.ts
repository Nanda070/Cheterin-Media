import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { notifications } from "@/lib/db/schema";

export type CreateNotificationInput = {
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  href?: string | null;
  dedupeKey: string;
  channel?: "inapp" | "telegram" | "discord" | "browser";
  priority?: number;
};

/** Insert notification if dedupe key is new for this user. Returns id or null if skipped. */
export function createNotification(input: CreateNotificationInput): string | null {
  const db = getDb();
  const existing = db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, input.userId),
        eq(notifications.dedupeKey, input.dedupeKey),
      ),
    )
    .get();

  if (existing) return null;

  const id = crypto.randomUUID();
  try {
    db.insert(notifications)
      .values({
        id,
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        href: input.href ?? null,
        dedupeKey: input.dedupeKey,
        channel: input.channel || "inapp",
        priority: typeof input.priority === "number" ? input.priority : 0,
        readAt: null,
        createdAt: new Date(),
      })
      .run();
    return id;
  } catch {
    return null;
  }
}
