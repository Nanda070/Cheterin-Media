import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  challengeCompletions,
  editorialChallenges,
  userLists,
} from "@/lib/db/schema";

export async function GET() {
  const user = await getCurrentUser();
  const challenge = getDb()
    .select()
    .from(editorialChallenges)
    .orderBy(desc(editorialChallenges.createdAt))
    .limit(1)
    .get();
  if (!challenge) return NextResponse.json({ challenge: null });

  let completed = false;
  if (user) {
    completed = Boolean(
      getDb()
        .select()
        .from(challengeCompletions)
        .where(
          and(
            eq(challengeCompletions.challengeId, challenge.id),
            eq(challengeCompletions.userId, user.id),
          ),
        )
        .get(),
    );
  }

  return NextResponse.json({
    challenge: {
      id: challenge.id,
      title: challenge.title,
      description: challenge.description,
      weekKey: challenge.weekKey,
      targetSlug: challenge.targetSlug,
      badgeLabel: challenge.badgeLabel,
      completed,
    },
  });
}

export async function POST() {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const challenge = getDb()
    .select()
    .from(editorialChallenges)
    .orderBy(desc(editorialChallenges.createdAt))
    .limit(1)
    .get();
  if (!challenge) return NextResponse.json({ error: "no_challenge" }, { status: 404 });

  if (challenge.targetSlug) {
    const list = getDb()
      .select()
      .from(userLists)
      .where(
        and(eq(userLists.userId, user.id), eq(userLists.slug, challenge.targetSlug)),
      )
      .get();
    if (!list || (list.status !== "completed" && list.status !== "watching")) {
      return NextResponse.json(
        { error: "not_eligible", message: "Добавь тайтл в «Смотрю» или «Просмотрено»" },
        { status: 400 },
      );
    }
  }

  const existing = getDb()
    .select()
    .from(challengeCompletions)
    .where(
      and(
        eq(challengeCompletions.challengeId, challenge.id),
        eq(challengeCompletions.userId, user.id),
      ),
    )
    .get();
  if (!existing) {
    getDb()
      .insert(challengeCompletions)
      .values({
        id: crypto.randomUUID(),
        challengeId: challenge.id,
        userId: user.id,
        createdAt: new Date(),
      })
      .run();
  }

  return NextResponse.json({
    ok: true,
    badgeLabel: challenge.badgeLabel,
    badgeId: `challenge_${challenge.weekKey}`,
  });
}
