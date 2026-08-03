import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { buildListsExport, listsExportToCsv } from "@/lib/lists/export";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const format = new URL(req.url).searchParams.get("format") || "json";
  const payload = buildListsExport(user.id);
  if (!payload) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const stamp = payload.exportedAt.slice(0, 10);
  const base = `chetmedia-lists-${payload.username}-${stamp}`;

  if (format === "csv") {
    const csv = listsExportToCsv(payload);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format !== "json") {
    return NextResponse.json({ error: "bad_format" }, { status: 400 });
  }

  const body = JSON.stringify(payload, null, 2);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
