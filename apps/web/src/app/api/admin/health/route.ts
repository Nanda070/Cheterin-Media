import { NextResponse } from "next/server";
import { getAdminHealth } from "@/lib/admin/health";
import { getCurrentUser } from "@/lib/auth/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const health = await getAdminHealth();
  return NextResponse.json(health);
}
