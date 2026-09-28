import { NextResponse } from "next/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { requireMutableUser } from "@/lib/auth/session";
import { finishPasskeyRegistration } from "@/lib/auth/webauthn";
import {
  LOGIN_IP_RATE,
  clientIpFromHeaders,
  consumeRateLimit,
  rateLimitHeaders,
} from "@/lib/http/rate-limit";
import { withApiErrorBoundary } from "@/lib/observability";

export const dynamic = "force-dynamic";

export const POST = withApiErrorBoundary("/api/auth/passkey/register/verify", async (req) => {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;

  const ip = clientIpFromHeaders(req);
  const rl = await consumeRateLimit(`passkey:register:verify:ip:${ip}`, LOGIN_IP_RATE);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: rateLimitHeaders(rl) },
    );
  }

  let body: {
    challengeId?: string;
    response?: RegistrationResponseJSON;
    deviceName?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const challengeId = String(body.challengeId || "").trim();
  if (!challengeId || !body.response) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const result = await finishPasskeyRegistration({
    userId: gate.user.id,
    challengeId,
    response: body.response,
    deviceName: body.deviceName ? String(body.deviceName) : undefined,
  });

  if (!result.ok) {
    const status =
      result.error === "challenge_expired"
        ? 410
        : result.error === "already_registered"
          ? 409
          : 400;
    return NextResponse.json({ error: result.error }, { status });
  }

  return NextResponse.json({ ok: true, id: result.id });
});
