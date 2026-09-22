import { NextResponse } from "next/server";
import { getProviderTrustSummary } from "@/lib/watch/source-trust";

export const dynamic = "force-dynamic";

/** Public provider trust / uptime for watch UI (7д SLA samples). */
export async function GET() {
  const providers = getProviderTrustSummary();
  return NextResponse.json({
    windowDays: 7,
    providers,
  });
}
