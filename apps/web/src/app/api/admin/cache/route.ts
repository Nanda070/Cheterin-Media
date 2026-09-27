import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enqueueJob } from "@/lib/jobs/queue";
import { adminCachePostBodySchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Admin: enqueue catalog refresh / warmup jobs. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "Только для админов" }, { status: 403 });
  }

  const parsed = await parseJsonBody(req, adminCachePostBodySchema);
  if (!parsed.ok) return parsed.response;
  const action = parsed.data.action;

  if (action === "refresh_catalog") {
    const id = enqueueJob("catalog_refresh");
    return NextResponse.json({
      ok: true,
      id,
      message: "Задача обновления каталога поставлена в очередь",
    });
  }

  if (action === "warm_ongoing") {
    const id = enqueueJob("catalog_warmup");
    return NextResponse.json({
      ok: true,
      id,
      message: "Задача прогрева онгоингов поставлена в очередь",
    });
  }

  return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
}
