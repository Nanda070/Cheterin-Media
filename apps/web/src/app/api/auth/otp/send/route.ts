import { NextResponse } from "next/server";
import { sendRegistrationOtp } from "@/lib/auth/email-otp";

export const runtime = "nodejs";

export async function POST(request: Request) {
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
}
