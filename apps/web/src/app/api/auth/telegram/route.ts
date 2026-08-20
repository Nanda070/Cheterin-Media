import { NextResponse } from "next/server";
import { absoluteUrl } from "@/lib/site-url";

/** Old Login Widget entry — Telegram no longer logs users into site accounts. */
export async function GET() {
  return NextResponse.redirect(absoluteUrl("/settings?tab=links"));
}
