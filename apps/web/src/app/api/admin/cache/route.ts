import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { enqueueJob } from "@/lib/jobs/queue";

export const dynamic = "force-dynamic";

/** Admin: enqueue catalog refresh / warmup jobs. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "Только для админов" }, { status: 403 });
  }

  let body: { action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const action = String(body.action || "");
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
