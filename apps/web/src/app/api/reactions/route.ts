import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { contentReactions } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

const VALID_TYPES = new Set(["thread"]);
const DEFAULT_EMOJI = "❤️";

function parseTarget(url: string) {
  const params = new URL(url).searchParams;
  const targetType = params.get("targetType") || "";
  const targetId = (params.get("targetId") || "").trim();
  if (!VALID_TYPES.has(targetType) || !targetId) return null;
  return { targetType: targetType as "thread", targetId };
}

function parseBody(body: {
  targetType?: string;
  targetId?: string;
  emoji?: string;
}) {
  const targetType = body.targetType || "";
  const targetId = (body.targetId || "").trim();
  if (!VALID_TYPES.has(targetType) || !targetId) return null;
  const emoji = (body.emoji || DEFAULT_EMOJI).trim() || DEFAULT_EMOJI;
  return { targetType: targetType as "thread", targetId, emoji };
}

export async function GET(req: Request) {
  const target = parseTarget(req.url);
  if (!target) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(contentReactions)
    .where(
      and(
        eq(contentReactions.targetType, target.targetType),
        eq(contentReactions.targetId, target.targetId),
        eq(contentReactions.emoji, DEFAULT_EMOJI),
      ),
    )
    .get();

  const user = await getCurrentUser();
  let mine = false;
  if (user) {
    mine = Boolean(
      db
        .select()
        .from(contentReactions)
        .where(
          and(
            eq(contentReactions.userId, user.id),
            eq(contentReactions.targetType, target.targetType),
            eq(contentReactions.targetId, target.targetId),
            eq(contentReactions.emoji, DEFAULT_EMOJI),
          ),
        )
        .get(),
    );
  }

  return NextResponse.json({ count: Number(row?.count || 0), mine });
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const limited = await enforceWriteLimit(req, "reactions:post", WRITE_LIMIT.reactions, user.id);
  if (limited) return limited;

  const body = (await req.json()) as {
    targetType?: string;
    targetId?: string;
    emoji?: string;
  };
  const target = parseBody(body);
  if (!target) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const existing = db
    .select()
    .from(contentReactions)
    .where(
      and(
        eq(contentReactions.userId, user.id),
        eq(contentReactions.targetType, target.targetType),
        eq(contentReactions.targetId, target.targetId),
        eq(contentReactions.emoji, target.emoji),
      ),
    )
    .get();

  if (existing) {
    db.delete(contentReactions).where(eq(contentReactions.id, existing.id)).run();
    return NextResponse.json({ ok: true, liked: false });
  }

  db.insert(contentReactions)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      targetType: target.targetType,
      targetId: target.targetId,
      emoji: target.emoji,
      createdAt: new Date(),
    })
    .run();

  return NextResponse.json({ ok: true, liked: true });
}

export async function DELETE(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const body = (await req.json()) as {
    targetType?: string;
    targetId?: string;
    emoji?: string;
  };
  const target = parseBody(body);
  if (!target) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  getDb()
    .delete(contentReactions)
    .where(
      and(
        eq(contentReactions.userId, user.id),
        eq(contentReactions.targetType, target.targetType),
        eq(contentReactions.targetId, target.targetId),
        eq(contentReactions.emoji, target.emoji),
      ),
    )
    .run();

  return NextResponse.json({ ok: true });
}
