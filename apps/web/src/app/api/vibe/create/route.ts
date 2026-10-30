import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { vibeSessionMembers, vibeSessions } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

function makeCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const limited = await enforceWriteLimit(req, "vibe:create", WRITE_LIMIT.vibeCreate, user?.id ?? null);
  if (limited) return limited;
  let body: { displayLabel?: string; mood?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    body = {};
  }
  const db = getDb();
  const now = new Date();
  const code = makeCode();
  const id = crypto.randomUUID();
  const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  db.insert(vibeSessions)
    .values({
      id,
      code,
      hostUserId: user?.id || null,
      mood: body.mood || null,
      payloadJson: null,
      resultSlug: null,
      resultTitle: null,
      expiresAt,
      createdAt: now,
    })
    .run();
  const label = body.displayLabel?.trim() || user?.username || "Гость";
  db.insert(vibeSessionMembers)
    .values({
      id: crypto.randomUUID(),
      sessionId: id,
      userId: user?.id || null,
      displayLabel: label.slice(0, 40),
      moodVote: body.mood || null,
      joinedAt: now,
    })
    .run();
  return NextResponse.json({ ok: true, code });
}
