import { NextResponse } from "next/server";
import { absoluteUrl } from "@/lib/site-url";

/**
 * Backward-compatible entrypoint for old links. The login UI lives outside
 * `/api` so users do not mistake the Telegram widget for an API response.
 */
export async function GET() {
  return NextResponse.redirect(absoluteUrl("/auth/telegram"));
}
