import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";
import { generateThreadPublicId } from "@/lib/threads/ids";
import { sendThreadDiscordWebhook } from "@/lib/threads/webhook";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

export const dynamic = "force-dynamic";

const TITLE_MAX = 256;
const DESC_MAX = 4096;

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function isAllowedMediaUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith("/api/threads/file/")) {
    const name = value.slice("/api/threads/file/".length);
    return /^[a-zA-Z0-9._-]+$/.test(name);
  }
  return isHttpUrl(value);
}

function serializeThread(row: typeof threads.$inferSelect) {
  return {
    publicId: row.publicId,
    title: row.title,
    description: row.description,
    imageUrl: row.imageUrl,
    thumbnailUrl: row.thumbnailUrl,
    authorUsername: row.authorUsername,
    authorDisplayName: row.authorDisplayName,
    status: row.status,
    pinned: Boolean(row.pinned),
    publishedAt:
      row.publishedAt instanceof Date
        ? row.publishedAt.toISOString()
        : new Date(row.publishedAt as unknown as number).toISOString(),
  };
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  const staff = Boolean(user?.canModerate);
  const url = new URL(req.url);
  const includeHidden = staff && url.searchParams.get("all") === "1";

  const db = getDb();
  const rows = includeHidden
    ? db
        .select()
        .from(threads)
        .where(sql`${threads.status} != 'deleted'`)
        .orderBy(desc(threads.pinned), desc(threads.publishedAt))
        .limit(100)
        .all()
    : db
        .select()
        .from(threads)
        .where(eq(threads.status, "published"))
        .orderBy(desc(threads.pinned), desc(threads.publishedAt))
        .limit(50)
        .all();

  return NextResponse.json({ items: rows.map(serializeThread) });
}

export async function POST(req: Request) {
  // Read-only impersonation: admins must not write as the target user.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  if (!user?.canModerate) {
    return NextResponse.json({ error: "Только для модераторов" }, { status: 403 });
  }

  const limited = await enforceWriteLimit(req, "threads:post", WRITE_LIMIT.threads, user.id);
  if (limited) return limited;

  let body: {
    title?: unknown;
    description?: unknown;
    imageUrl?: unknown;
    thumbnailUrl?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  const imageUrl = String(body.imageUrl ?? "").trim();
  const thumbnailUrl = String(body.thumbnailUrl ?? "").trim();

  if (!title) {
    return NextResponse.json({ error: "Укажите заголовок" }, { status: 400 });
  }
  if (title.length > TITLE_MAX) {
    return NextResponse.json(
      { error: `Заголовок максимум ${TITLE_MAX} символов` },
      { status: 400 },
    );
  }
  if (description.length > DESC_MAX) {
    return NextResponse.json(
      { error: `Описание максимум ${DESC_MAX} символов` },
      { status: 400 },
    );
  }
  if (imageUrl && !isAllowedMediaUrl(imageUrl)) {
    return NextResponse.json({ error: "Некорректный URL изображения" }, { status: 400 });
  }
  if (thumbnailUrl && !isAllowedMediaUrl(thumbnailUrl)) {
    return NextResponse.json({ error: "Некорректный URL миниатюры" }, { status: 400 });
  }

  const now = new Date();
  const id = crypto.randomUUID();
  const publicId = generateThreadPublicId();

  const db = getDb();
  db.insert(threads)
    .values({
      id,
      publicId,
      title,
      description,
      imageUrl: imageUrl || null,
      thumbnailUrl: thumbnailUrl || null,
      authorUserId: user.id,
      authorUsername: user.username,
      authorDisplayName: user.displayName ?? null,
      status: "published",
      pinned: false,
      publishedAt: now,
      createdAt: now,
    })
    .run();

  const webhook = await sendThreadDiscordWebhook({
    publicId,
    title,
    description,
    imageUrl: imageUrl || null,
    thumbnailUrl: thumbnailUrl || null,
    authorUsername: user.username,
    publishedAt: now,
  });

  if (webhook.ok && webhook.messageId) {
    db.update(threads)
      .set({ discordMessageId: webhook.messageId })
      .where(eq(threads.id, id))
      .run();
  }

  return NextResponse.json({
    ok: true,
    publicId,
    discord: webhook.ok
      ? { ok: true, messageId: webhook.messageId }
      : { ok: false, error: webhook.error },
  });
}
