import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getRoomOnlineLast24h,
  sampleRoomOnline,
} from "@/lib/rooms/online-graph";

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  sampleRoomOnline();
  const points = getRoomOnlineLast24h();
  return NextResponse.json({ points, sampledAt: new Date().toISOString() });
}
