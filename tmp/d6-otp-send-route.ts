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

export const runtime = "nodejs";

const IP_LIMITED_MESSAGE = "╨í╨╗╨╕╤ê╨║╨╛╨╝ ╨╝╨╜╨╛╨│╨╛ ╨╖╨░╨┐╤Ç╨╛╤ü╨╛╨▓ ╤ü ╤ì╤é╨╛╨│╨╛ ╨░╨┤╤Ç╨╡╤ü╨░. ╨ƒ╨╛╨┐╤Ç╨╛╨▒╤â╨╣ ╨┐╨╛╨╖╨╢╨╡.";

export async function POST(request: Request) {
  // IP (+ subnet) rate limit first ΓÇö cheap, header-only, and independent of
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
    return NextResponse.json({ error: "╨¥╨╡╨║╨╛╤Ç╤Ç╨╡╨║╤é╨╜╤ï╨╣ JSON" }, { status: 400 });
  }

  const email =
    body && typeof body === "object" && "email" in body
      ? String((body as { email?: unknown }).email || "")
      : "";

  // sendRegistrationOtp() responds identically for existing vs missing
  // emails (AUDIT-PLAN D6) ΓÇö do not branch on `result` in a way that would
  // leak account existence here either.
  const result = await sendRegistrationOtp(email);
  if (!result.ok) {
    const rateLimited =
      typeof result.cooldownSec === "number" ||
      result.error.includes("╨í╨╗╨╕╤ê╨║╨╛╨╝ ╨╝╨╜╨╛╨│╨╛") ||
      result.error.includes("╨ƒ╨╛╨┤╨╛╨╢╨┤╨╕");
    return NextResponse.json(
      { error: result.error, cooldownSec: result.cooldownSec },
      { status: rateLimited ? 429 : 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    message: "╨Ü╨╛╨┤ ╨╛╤é╨┐╤Ç╨░╨▓╨╗╨╡╨╜ ╨╜╨░ ╨┐╨╛╤ç╤é╤â",
    cooldownSec: result.cooldownSec,
  });
}
