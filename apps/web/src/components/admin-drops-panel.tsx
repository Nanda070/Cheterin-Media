"use client";

import { useCallback, useEffect, useState } from "react";

type DropRow = {
  id: string;
  publicId: string;
  title: string;
  slug: string;
  shikimoriId: number;
  episode: number;
  poster: string | null;
  startsAt: string;
  roomCode: string | null;
  status: string;
};

export function AdminDropsPanel() {
  const [drops, setDrops] = useState<DropRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: "",
    slug: "",
    shikimoriId: "",
    episode: "1",
    poster: "",
    startsAt: "",
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/drops");
    if (!res.ok) {
      setError("Не удалось загрузить");
      return;
    }
    const data = (await res.json()) as { drops: DropRow[] };
    setDrops(data.drops || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/drops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          slug: form.slug,
          shikimoriId: Number(form.shikimoriId),
          episode: Number(form.episode) || 1,
          poster: form.poster || undefined,
          startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Ошибка");
        return;
      }
      setForm({
        title: "",
        slug: "",
        shikimoriId: "",
        episode: "1",
        poster: "",
        startsAt: "",
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function act(id: string, action: "cancel" | "end") {
    await fetch("/api/admin/drops", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    await load();
  }

  return (
    <div className="mt-6 space-y-8">
      <section className="rounded-2xl border border-white/[.07] bg-[var(--card)] p-5">
        <h2 className="text-lg font-bold">Новый дроп</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Без лишних запросов к bridge — только метаданные и комната в T≈0.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {(
            [
              ["title", "Название", "text"],
              ["slug", "Slug (watch)", "text"],
              ["shikimoriId", "Shikimori / anime id", "number"],
              ["episode", "Серия", "number"],
              ["poster", "Poster URL", "url"],
              ["startsAt", "Старт (локальное)", "datetime-local"],
            ] as const
          ).map(([key, label, type]) => (
            <label key={key} className="block space-y-1 text-sm">
              <span className="text-[var(--muted)]">{label}</span>
              <input
                className="input"
                type={type}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
              />
            </label>
          ))}
        </div>
        {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}
        <button
          type="button"
          className="btn btn-primary mt-4"
          disabled={busy}
          onClick={() => void create()}
        >
          Запланировать
        </button>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Расписание</h2>
        {drops.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Пусто</p>
        ) : (
          <ul className="space-y-2">
            {drops.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[.06] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {d.title}{" "}
                    <span className="text-sm font-normal text-[var(--muted)]">
                      · ep.{d.episode} · {d.status}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {new Date(d.startsAt).toLocaleString("ru-RU")} · /drop/{d.publicId}
                    {d.roomCode ? ` · room ${d.roomCode}` : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  {d.status === "scheduled" || d.status === "live" ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost !px-2 !py-1 text-xs"
                        onClick={() => void act(d.id, "end")}
                      >
                        Завершить
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost !px-2 !py-1 text-xs text-[var(--danger)]"
                        onClick={() => void act(d.id, "cancel")}
                      >
                        Отменить
                      </button>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
