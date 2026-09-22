import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { beginPasskeyRegistration } from "@/lib/auth/webauthn";
import {
  LOGIN_IP_RATE,
  clientIpFromHeaders,
  rateLimitHeaders,
  consumeRateLimit,
} from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;

  const ip = clientIpFromHeaders(req);
  const rl = await consumeRateLimit(`passkey:register:options:ip:${ip}`, LOGIN_IP_RATE);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: rateLimitHeaders(rl) },
    );
  }

  const { challengeId, options } = await beginPasskeyRegistration(gate.user);
  return NextResponse.json({ challengeId, options });
}
