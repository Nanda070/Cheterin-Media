import { NextResponse } from "next/server";
import { sendRegistrationOtp } from "@/lib/auth/email-otp";
import {
  OTP_SEND_IP_RATE,
  OTP_SEND_SUBNET_RATE,
  clientIpFromHeaders,
  consumeRateLimit,
  rateLimitHeaders,
  rateLimitKey,
  subnetForIp,
} from "@/lib/http/rate-limit";
import { withApiErrorBoundary } from "@/lib/observability";

export const runtime = "nodejs";

const IP_LIMITED_MESSAGE = "Слишком много запросов с этого адреса. Попробуй позже.";

export const POST = withApiErrorBoundary("/api/auth/otp/send", async (request) => {
  // IP (+ subnet) rate limit first — cheap, header-only, and independent of
  // the request body / account existence, so an attacker can't burn SMTP
  // quota by spreading requests across many emails from one address or
  // nearby block. (AUDIT-PLAN D6)
  const ip = clientIpFromHeaders(request);

  const ipRl = await consumeRateLimit(rateLimitKey("otp-send", "ip", ip), OTP_SEND_IP_RATE);
  if (!ipRl.allowed) {
    return NextResponse.json(
      { error: IP_LIMITED_MESSAGE, cooldownSec: ipRl.retryAfterSec },
      { status: 429, headers: rateLimitHeaders(ipRl) },
    );
  }

  const subnetRl = await consumeRateLimit(
    rateLimitKey("otp-send", "subnet", subnetForIp(ip)),
    OTP_SEND_SUBNET_RATE,
  );
  if (!subnetRl.allowed) {
    return NextResponse.json(
      { error: IP_LIMITED_MESSAGE, cooldownSec: subnetRl.retryAfterSec },
      { status: 429, headers: rateLimitHeaders(subnetRl) },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const email =
    body && typeof body === "object" && "email" in body
      ? String((body as { email?: unknown }).email || "")
      : "";

  // sendRegistrationOtp() responds identically for existing vs missing
  // emails (AUDIT-PLAN D6) — do not branch on `result` in a way that would
  // leak account existence here either.
  const result = await sendRegistrationOtp(email);
  if (!result.ok) {
    const rateLimited =
      typeof result.cooldownSec === "number" ||
      result.error.includes("Слишком много") ||
      result.error.includes("Подожди");
    return NextResponse.json(
      { error: result.error, cooldownSec: result.cooldownSec },
      { status: rateLimited ? 429 : 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    message: "Код отправлен на почту",
    cooldownSec: result.cooldownSec,
  });
});
