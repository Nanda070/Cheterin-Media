import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DropJoinPanel } from "@/components/drop-join-panel";
import { DropLobbyPanel } from "@/components/drop-lobby-panel";
import { getDb } from "@/lib/db";
import { dropNights } from "@/lib/db/schema";
import { syncDropLifecycle } from "@/lib/drops/lifecycle";

import { posterSrc } from "@/lib/media";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ publicId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { publicId } = await params;
  const row = getDb()
    .select()
    .from(dropNights)
    .where(eq(dropNights.publicId, publicId))
    .get();
  if (!row) return { title: "Drop Night" };
  return { title: `${row.title} · Drop Night` };
}

export default async function DropDetailPage({ params }: Props) {
  const { publicId } = await params;
  syncDropLifecycle();
  const drop = getDb()
    .select()
    .from(dropNights)
    .where(eq(dropNights.publicId, publicId))
    .get();
  if (!drop || drop.status === "cancelled") notFound();

  return (
    <div className="relative overflow-hidden">
      {drop.poster ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-cover bg-center opacity-30 blur-2xl"
          style={{ backgroundImage: `url(${JSON.stringify(posterSrc(drop.poster))})` }}
        />
      ) : null}

      <div className="page-wrap relative py-10 md:py-14">
        <Link
          href="/drop"
          className="text-sm text-white/50 transition hover:text-white/80"
        >
          ← Все дропы
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-[220px_1fr]">
          {drop.poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={posterSrc(drop.poster)}
              alt=""
              className="mx-auto h-auto w-48 rounded-2xl object-cover shadow-2xl lg:w-full"
            />
          ) : (
            <div className="h-64 rounded-2xl bg-white/[.04]" />
          )}

          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
              Drop Night
            </p>
            <h1 className="font-logo mt-2 text-4xl font-black tracking-tight md:text-5xl">
              {drop.title}
            </h1>
            <p className="mt-2 text-[var(--muted)]">
              серия {drop.episode}
              {drop.status === "ended" ? " · завершён" : ""}
            </p>

            <DropJoinPanel
              publicId={drop.publicId}
              startsAt={drop.startsAt.toISOString()}
              status={drop.status}
              title={drop.title}
              episode={drop.episode}
            />
            {drop.status === "scheduled" ? (
              <DropLobbyPanel
                publicId={drop.publicId}
                startsAt={drop.startsAt.toISOString()}
                title={drop.title}
                episode={drop.episode}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
