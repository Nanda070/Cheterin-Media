import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  DEFAULT_PLAYER_KEYBINDS,
  parsePlayerKeybinds,
  type PlayerKeyAction,
} from "@/lib/player/keybinds";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const binds = parsePlayerKeybinds(user.playerKeybinds);
  return NextResponse.json({ keybinds: binds, defaults: DEFAULT_PLAYER_KEYBINDS });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }
  let body: { keybinds?: Record<string, string> };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const incoming = body.keybinds;
  if (!incoming || typeof incoming !== "object") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const merged = { ...DEFAULT_PLAYER_KEYBINDS };
  for (const [k, v] of Object.entries(incoming)) {
    if (typeof v === "string" && v.trim() && k in DEFAULT_PLAYER_KEYBINDS) {
      merged[k as PlayerKeyAction] = v.trim().slice(0, 80);
    }
  }
  getDb()
    .update(users)
    .set({ playerKeybinds: JSON.stringify(merged), updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();
  return NextResponse.json({ ok: true, keybinds: merged });
}
