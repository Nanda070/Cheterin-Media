import { NextResponse } from "next/server";
import { beginPasskeyLogin } from "@/lib/auth/webauthn";
import {
  LOGIN_IP_RATE,
  clientIpFromHeaders,
  consumeRateLimit,
  rateLimitHeaders,
} from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = clientIpFromHeaders(req);
  const rl = await consumeRateLimit(`passkey:login:options:ip:${ip}`, LOGIN_IP_RATE);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: rateLimitHeaders(rl) },
    );
  }

  let loginHint: string | undefined;
  try {
    const body = (await req.json()) as { login?: string };
    loginHint = body.login ? String(body.login) : undefined;
  } catch {
    /* empty body OK — discoverable credential flow */
  }

  const { challengeId, options } = await beginPasskeyLogin(loginHint);
  return NextResponse.json({ challengeId, options });
}
