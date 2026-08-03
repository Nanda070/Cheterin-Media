import { NextResponse } from "next/server";
import { anilibriaSlug, fetchAnicliOngoing } from "@/lib/anicli/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const ongoing = await fetchAnicliOngoing();
  if (!ongoing.length) {
    return NextResponse.json(
      { error: "empty", message: "Каталог временно недоступен" },
      { status: 503 },
    );
  }

  const pick = ongoing[Math.floor(Math.random() * ongoing.length)]!;
  const slug = anilibriaSlug(pick);

  return NextResponse.json({
    slug,
    title: pick.title || pick.title_en || null,
  });
}
