import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { setNotifyPrefs } from "@/lib/notify/quiet-hours";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }
  let body: {
    notifyMuted?: boolean;
    notifyDigestEnabled?: boolean;
    notifyQuietStartMin?: number | null;
    notifyQuietEndMin?: number | null;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  setNotifyPrefs(user.id, {
    notifyMuted: typeof body.notifyMuted === "boolean" ? body.notifyMuted : undefined,
    notifyDigestEnabled:
      typeof body.notifyDigestEnabled === "boolean" ? body.notifyDigestEnabled : undefined,
    notifyQuietStartMin:
      body.notifyQuietStartMin === null || typeof body.notifyQuietStartMin === "number"
        ? body.notifyQuietStartMin
        : undefined,
    notifyQuietEndMin:
      body.notifyQuietEndMin === null || typeof body.notifyQuietEndMin === "number"
        ? body.notifyQuietEndMin
        : undefined,
  });
  return NextResponse.json({ ok: true });
}
