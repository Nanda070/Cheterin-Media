import { NextResponse } from "next/server";

/** Adult image proxy retired with the dedicated 18+ catalog. */
export async function GET() {
  return NextResponse.json({ error: "gone" }, { status: 410 });
}
