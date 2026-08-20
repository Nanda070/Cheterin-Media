import { NextResponse } from "next/server";
import { absoluteUrl } from "@/lib/site-url";

/** Login Widget callback retired — bind Telegram via bot /start link in settings. */
export async function GET() {
  return NextResponse.redirect(absoluteUrl("/settings?tab=links"));
}
