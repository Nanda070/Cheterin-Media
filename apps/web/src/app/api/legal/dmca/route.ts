import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { dmcaTickets } from "@/lib/db/schema";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";

export async function POST(req: Request) {
  if (
    !(await allowRateLimit(`dmca:${clientIpFromHeaders(req)}`, {
      max: 8,
      windowMs: 60 * 60 * 1000,
    }))
  ) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: {
    email?: string;
    claimant?: string;
    workTitle?: string;
    urls?: string;
    details?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const email = String(body.email || "").trim().slice(0, 200);
  const claimant = String(body.claimant || "").trim().slice(0, 200);
  const workTitle = String(body.workTitle || "").trim().slice(0, 300);
  const urls = String(body.urls || "").trim().slice(0, 2000);
  const details = String(body.details || "").trim().slice(0, 4000);
  if (!email.includes("@") || !claimant || !workTitle || !urls) {
    return NextResponse.json({ error: "fields_required" }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const now = new Date();
  getDb()
    .insert(dmcaTickets)
    .values({
      id,
      email,
      claimant,
      workTitle,
      urls,
      details: details || null,
      status: "open",
      createdAt: now,
      updatedAt: now,
      resolvedBy: null,
    })
    .run();

  return NextResponse.json({ ok: true, id, status: "open" });
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "id_required" }, { status: 400 });
  const hit = getDb()
    .select({
      id: dmcaTickets.id,
      status: dmcaTickets.status,
      workTitle: dmcaTickets.workTitle,
      createdAt: dmcaTickets.createdAt,
      updatedAt: dmcaTickets.updatedAt,
    })
    .from(dmcaTickets)
    .where(eq(dmcaTickets.id, id))
    .get();
  if (!hit) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({
    id: hit.id,
    status: hit.status,
    workTitle: hit.workTitle,
    createdAt: hit.createdAt,
    updatedAt: hit.updatedAt,
  });
}
