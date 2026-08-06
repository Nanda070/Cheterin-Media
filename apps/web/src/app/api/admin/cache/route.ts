import { NextResponse } from "next/server";
import { fetchAnicliOngoing } from "@/lib/anicli/client";
import { fetchUnifiedCatalogCached as fetchUnifiedCatalog } from "@/lib/catalog/fetch-unified";
import { rememberCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getCurrentUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Admin: refresh bridge catalog cache / warm ongoing. */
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
    const { results, meta } = await fetchUnifiedCatalog({
      page: 1,
      limit: 48,
      refresh: true,
    });
    if (results.length) rememberCatalogSnapshot(results, meta);
    const total =
      typeof (meta as { total?: number } | undefined)?.total === "number"
        ? (meta as { total: number }).total
        : results.length;
    return NextResponse.json({
      ok: true,
      catalogTotal: total,
      message: `Каталог обновлён · ${total} тайтлов`,
    });
  }

  if (action === "warm_ongoing") {
    const ongoing = await fetchAnicliOngoing();
    return NextResponse.json({
      ok: true,
      ongoingCount: ongoing.length,
      message: `Онгоинги прогреты · ${ongoing.length} шт`,
    });
  }

  return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
}
