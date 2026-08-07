import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getFriendsWatchingFeed } from "@/lib/social/activity";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const items = getFriendsWatchingFeed(user.id);
  return NextResponse.json({ items });
}
