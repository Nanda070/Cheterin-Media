import { NextResponse } from "next/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { createSession, getRequestClientMeta } from "@/lib/auth/session";
import { finishPasskeyLogin } from "@/lib/auth/webauthn";
import {
  LOGIN_IP_RATE,
  clientIpFromHeaders,
  consumeRateLimit,
  rateLimitHeaders,
} from "@/lib/http/rate-limit";
import { withApiErrorBoundary } from "@/lib/observability";

export const dynamic = "force-dynamic";

export const POST = withApiErrorBoundary("/api/auth/passkey/login/verify", async (req) => {
  const ip = clientIpFromHeaders(req);
  const rl = await consumeRateLimit(`passkey:login:verify:ip:${ip}`, LOGIN_IP_RATE);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: rateLimitHeaders(rl) },
    );
  }

  let body: {
    challengeId?: string;
    response?: AuthenticationResponseJSON;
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

  const result = await finishPasskeyLogin({
    challengeId,
    response: body.response,
  });

  if (!result.ok) {
    const status =
      result.error === "challenge_expired"
        ? 410
        : result.error === "account_unavailable"
          ? 403
          : 400;
    return NextResponse.json({ error: result.error }, { status });
  }

  const meta = await getRequestClientMeta();
  await createSession(result.userId, meta);
  return NextResponse.json({ ok: true });
});
