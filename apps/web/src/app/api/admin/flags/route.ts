import { NextResponse } from "next/server";
import {
  FEATURE_FLAG_KEYS,
  getAllFeatureFlags,
  setFeatureFlag,
  setFeatureFlagRollout,
} from "@/lib/features/flags";
import { getCurrentUser } from "@/lib/auth/session";
import {
  adminFlagsPatchBodySchema,
  adminFlagsPostBodySchema,
  parseJsonBody,
} from "@/lib/validation";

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

  const parsed = await parseJsonBody(req, adminFlagsPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const { key, enabled } = parsed.data;

  if (!FEATURE_FLAG_KEYS.includes(key)) {
    return NextResponse.json({ error: "unknown_flag" }, { status: 400 });
  }

  setFeatureFlag(key, enabled, gate.user.id);
  return NextResponse.json({ ok: true, flags: getAllFeatureFlags() });
}

export async function PATCH(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  const parsed = await parseJsonBody(req, adminFlagsPatchBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  if (!FEATURE_FLAG_KEYS.includes(body.key)) {
    return NextResponse.json({ error: "unknown_flag" }, { status: 400 });
  }

  if (typeof body.enabled === "boolean") {
    setFeatureFlag(body.key, body.enabled, gate.user.id);
  }
  if (typeof body.rolloutPercent === "number") {
    setFeatureFlagRollout(body.key, body.rolloutPercent, gate.user.id);
  }

  return NextResponse.json({ ok: true, flags: getAllFeatureFlags() });
}
