import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { deletePasskey, listUserPasskeys } from "@/lib/auth/webauthn";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const passkeys = listUserPasskeys(gate.user.id).map((p) => ({
    id: p.id,
    deviceName: p.deviceName,
    createdAt: p.createdAt.toISOString(),
  }));
  return NextResponse.json({ passkeys });
}

export async function DELETE(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;

  let id = "";
  try {
    const body = (await req.json()) as { id?: string };
    id = String(body.id || "").trim();
  } catch {
    id = new URL(req.url).searchParams.get("id")?.trim() || "";
  }
  if (!id) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const ok = deletePasskey(gate.user.id, id);
  if (!ok) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
