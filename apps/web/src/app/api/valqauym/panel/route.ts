import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody } from "@/lib/validation";
import { getValqauymAdmin, panelOverview, runPanelAction } from "@/lib/valqauym/panel";

export const dynamic = "force-dynamic";

const title = z.string().trim().min(1).max(200);
const slug = z.string().trim().min(1).max(300);
const shikimoriId = z.number().int().positive();
const episode = z.number().int().min(1).max(10_000);
const id = z.string().trim().min(1).max(64);
const code = z.string().trim().min(4).max(12);
const startsAt = z.string().trim().min(1).max(40);
const reward = z.number().int().min(0).max(1_000_000).nullable();

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("drop_create"), title, slug, shikimoriId, episode, startsAt, reward: reward.optional() }),
  z.object({ action: z.literal("drop_reschedule"), dropId: id, startsAt }),
  z.object({ action: z.literal("drop_cancel"), dropId: id }),
  z.object({ action: z.literal("drop_reward"), dropId: id, reward }),
  z.object({ action: z.literal("attendance_resend"), dropId: id }),
  z.object({ action: z.literal("room_create"), title, slug, shikimoriId, episode }),
  z.object({ action: z.literal("room_mute"), code, memberId: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal("room_kick"), code, memberId: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal("room_close"), code }),
  z.object({ action: z.literal("comment_hold"), commentId: id }),
]);

const NO_STORE = { "Cache-Control": "no-store" };

/** 404 (not 403) so the panel's existence is not advertised to everyone else. */
function hidden() {
  return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
}

export async function GET() {
  const admin = await getValqauymAdmin();
  if (!admin) return hidden();
  return NextResponse.json(panelOverview(), { headers: NO_STORE });
}

export async function POST(req: Request) {
  const admin = await getValqauymAdmin();
  if (!admin) return hidden();
  const parsed = await parseJsonBody(req, bodySchema);
  if (!parsed.ok) return parsed.response;
  const r = runPanelAction(admin, parsed.data);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status, headers: NO_STORE });
  return NextResponse.json(r, { headers: NO_STORE });
}
