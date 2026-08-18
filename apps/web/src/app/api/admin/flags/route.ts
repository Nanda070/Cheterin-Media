import { NextResponse } from "next/server";
import {
  FEATURE_FLAG_KEYS,
  getAllFeatureFlags,
  setFeatureFlag,
  setFeatureFlagRollout,
  type FeatureFlagKey,
} from "@/lib/features/flags";
import { getCurrentUser } from "@/lib/auth/session";

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.isAdmin) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  return NextResponse.json({ flags: getAllFeatureFlags() });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  let body: { key?: string; enabled?: boolean };
  try {
    body = (await req.json()) as { key?: string; enabled?: boolean };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const key = (body.key || "").trim() as FeatureFlagKey;
  if (!FEATURE_FLAG_KEYS.includes(key)) {
    return NextResponse.json({ error: "unknown_flag" }, { status: 400 });
  }
  if (typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  setFeatureFlag(key, body.enabled, gate.user.id);
  return NextResponse.json({ ok: true, flags: getAllFeatureFlags() });
}

export async function PATCH(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  let body: { key?: string; enabled?: boolean; rolloutPercent?: number };
  try {
    body = (await req.json()) as { key?: string; enabled?: boolean; rolloutPercent?: number };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const key = (body.key || "").trim() as FeatureFlagKey;
  if (!FEATURE_FLAG_KEYS.includes(key)) {
    return NextResponse.json({ error: "unknown_flag" }, { status: 400 });
  }

  if (typeof body.enabled === "boolean") {
    setFeatureFlag(key, body.enabled, gate.user.id);
  }
  if (typeof body.rolloutPercent === "number" && Number.isFinite(body.rolloutPercent)) {
    setFeatureFlagRollout(key, body.rolloutPercent, gate.user.id);
  }

  return NextResponse.json({ ok: true, flags: getAllFeatureFlags() });
}
