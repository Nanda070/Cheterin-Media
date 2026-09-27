import { eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { IMPERSONATE_COOKIE } from "@/lib/auth/impersonation";
import { getActorUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  adminImpersonatePostBodySchema,
  parseJsonBody,
} from "@/lib/validation";

export async function POST(req: Request) {
  const admin = await getActorUser();
  if (!admin?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(req, adminImpersonatePostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const cookieStore = await cookies();

  if (body.clear) {
    const prev = cookieStore.get(IMPERSONATE_COOKIE)?.value;
    cookieStore.delete(IMPERSONATE_COOKIE);
    if (prev) {
      writeAdminAudit({
        actorId: admin.id,
        actorUsername: admin.username,
        action: "impersonate_exit",
        target: prev,
      });
    }
    return NextResponse.json({ ok: true, cleared: true });
  }

  const username = String(body.username || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  if (!username) {
    return NextResponse.json({ error: "username_required" }, { status: 400 });
  }

  const target = getDb()
    .select()
    .from(users)
    .where(sql`lower(${users.username}) = ${username}`)
    .get();
  if (!target) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (target.id === admin.id) {
    return NextResponse.json({ error: "cannot_impersonate_self" }, { status: 400 });
  }

  cookieStore.set(IMPERSONATE_COOKIE, target.username, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 4,
  });

  writeAdminAudit({
    actorId: admin.id,
    actorUsername: admin.username,
    action: "impersonate_ro",
    target: target.username,
    details: "read-only",
  });

  return NextResponse.json({
    ok: true,
    username: target.username,
    href: `/u/${encodeURIComponent(target.username)}`,
    note: "read-only — пароль и настройки недоступны",
  });
}

export async function GET() {
  const admin = await getActorUser();
  if (!admin?.isAdmin) {
    return NextResponse.json({ active: false });
  }
  const cookieStore = await cookies();
  const username = cookieStore.get(IMPERSONATE_COOKIE)?.value || null;
  if (!username) return NextResponse.json({ active: false });
  const target = getDb()
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.username, username))
    .get();
  return NextResponse.json({
    active: Boolean(target),
    username: target?.username || null,
    adminUsername: admin.username,
  });
}
