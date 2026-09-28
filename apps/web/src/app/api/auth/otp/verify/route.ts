import { NextResponse } from "next/server";
import { checkRegistrationOtp } from "@/lib/auth/email-otp";
import { withApiErrorBoundary } from "@/lib/observability";

export const runtime = "nodejs";

/**
 * Optional preview check. Registration still consumes the OTP in registerAction.
 */
export const POST = withApiErrorBoundary("/api/auth/otp/verify", async (request) => {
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
  const code =
    body && typeof body === "object" && "code" in body
      ? String((body as { code?: unknown }).code || "")
      : "";

  const result = checkRegistrationOtp(email, code);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ ok: true, message: "Код верный" });
});
