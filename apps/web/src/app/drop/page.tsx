import Link from "next/link";
import { DropCountdown } from "@/components/drop-countdown";
import { listUpcomingDrops } from "@/lib/drops/lifecycle";

import { posterSrc } from "@/lib/media";
export const dynamic = "force-dynamic";
export const metadata = { title: "Drop Night" };

export default function DropListPage() {
  const drops = listUpcomingDrops(12);

  return (
    <div className="page-wrap py-10 md:py-14">
      <div className="mb-8 max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Premiere
        </p>
        <h1 className="font-logo mt-2 text-4xl font-black tracking-tight md:text-5xl">
          Drop Night
        </h1>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Общий старт серии: обратный отсчёт → в T=0 все заходят в комнату и смотрят вместе.
        </p>
      </div>

      {drops.length === 0 ? (
        <p className="rounded-2xl border border-white/[.07] bg-[var(--card)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          Ближайших дропов нет. Загляните позже или следите за анонсами.
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {drops.map((d) => (
            <li
              key={d.id}
              className="overflow-hidden rounded-2xl border border-white/[.07] bg-[var(--card)]"
            >
              <div className="flex gap-4 p-4">
                {d.poster ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={posterSrc(d.poster)}
                    alt=""
                    className="h-28 w-20 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div className="h-28 w-20 shrink-0 rounded-xl bg-white/[.04]" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs uppercase tracking-wide text-[var(--accent)]">
                    {d.status === "live" ? "Идёт сейчас" : "Скоро"}
                  </p>
                  <h2 className="mt-1 truncate text-lg font-bold">{d.title}</h2>
                  <p className="text-sm text-[var(--muted)]">серия {d.episode}</p>
                  <div className="mt-3">
                    <DropCountdown startsAt={d.startsAt.toISOString()} />
                  </div>
                  <Link
                    href={`/drop/${d.publicId}`}
                    className="btn btn-primary mt-3 !rounded-xl !px-3 !py-1.5 text-sm"
                  >
                    К дропу
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
