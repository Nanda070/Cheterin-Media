import Link from "next/link";
import { anilibriaSlug, fetchAnicliOngoing } from "@/lib/anicli/client";
import { filterAdultCards } from "@/lib/anime/adult";
import { ensureAbsolutePoster } from "@/lib/media";

export const metadata = { title: "Расписание" };

const DAYS = ["?", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];

export default async function SchedulePage() {
  const ongoing = filterAdultCards(await fetchAnicliOngoing(), false);

  const byDay = new Map<number, typeof ongoing>();
  for (const item of ongoing) {
    const day = Number(item.publish_day?.value || 0);
    const list = byDay.get(day) || [];
    list.push(item);
    byDay.set(day, list);
  }

  const today = new Date().getDay(); // 0 Sun
  const todayKey = today === 0 ? 7 : today;
  const todayCount = (byDay.get(todayKey) || []).length;
  const weekCount = ongoing.length;

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl md:!text-4xl">
        <span className="section-bar" />
        Расписание
      </h1>
      <p className="section-sub">Онгоинги AniLibria</p>

      <div className="mt-6 flex flex-wrap gap-2">
        <a
          href="#today"
          className="rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-semibold text-[var(--accent)]"
        >
          Сегодня · {todayCount}
        </a>
        <a
          href="#week"
          className="rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1.5 text-sm font-semibold text-[var(--muted)] hover:text-white"
        >
          На этой неделе · {weekCount}
        </a>
      </div>

      {!ongoing.length ? (
        <div className="card-panel p-6 text-sm text-[var(--muted)]">
          Сервис видео временно недоступен
        </div>
      ) : (
        <div className="space-y-6">
          <section id="today" className="scroll-mt-24">
            <h2 className="mb-4 font-logo text-xl font-bold">
              {DAYS[todayKey] || "Сегодня"}
              <span className="ml-2 text-sm text-[var(--accent)]">· сегодня</span>
            </h2>
            {(byDay.get(todayKey) || []).length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(byDay.get(todayKey) || []).map((item) => (
                  <Link
                    key={`today-${item.id}`}
                    href={`/anime/${anilibriaSlug(item)}`}
                    className="flex gap-3 rounded-xl border border-[var(--card-border)] bg-[#ffffff06] p-3 hover:border-[var(--accent)]/40"
                  >
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--background-second)]">
                      {item.poster ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={ensureAbsolutePoster(item.poster) || item.poster}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-semibold">{item.title}</p>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {item.title_en || "AniLibria"}
                        {item.episodes_total ? ` · ${item.episodes_total} эп` : ""}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">Сегодня выходов нет.</p>
            )}
          </section>

          <section id="week" className="scroll-mt-24">
            <h2 className="mb-4 font-logo text-xl font-bold">На этой неделе</h2>
          </section>

          {[1, 2, 3, 4, 5, 6, 7, 0].map((day) => {
            const items = byDay.get(day) || [];
            if (!items.length && day === 0) return null;
            if (!items.length) return null;
            return (
              <section key={day} className="card-panel p-5">
                <h2 className="font-logo text-xl font-bold">
                  {DAYS[day] || "Без дня"}
                  {day === todayKey ? (
                    <span className="ml-2 text-sm text-[var(--accent)]">· сегодня</span>
                  ) : null}
                </h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => (
                    <Link
                      key={item.id}
                      href={`/anime/${anilibriaSlug(item)}`}
                      className="flex gap-3 rounded-xl border border-[var(--card-border)] bg-[#ffffff06] p-3 hover:border-[var(--accent)]/40"
                    >
                      <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--background-second)]">
                        {item.poster ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={ensureAbsolutePoster(item.poster) || item.poster}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-sm font-semibold">{item.title}</p>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {item.title_en || "AniLibria"}
                          {item.episodes_total ? ` · ${item.episodes_total} эп` : ""}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
