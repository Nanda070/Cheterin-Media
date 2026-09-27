"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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

function discordPreview(form: {
  title: string;
  startsAt: string;
  publicId?: string;
}) {
  const when = form.startsAt
    ? new Date(form.startsAt).toLocaleString("ru-RU")
    : "скоро";
  const href = form.publicId
    ? `https://chetmedia.com/drop/${form.publicId}`
    : "https://chetmedia.com/drop/…";
  return `Drop Night: **${form.title || "Без названия"}**\nСтарт: ${when}\n${href}`;
}

export function AdminDropsPanel() {
  const [drops, setDrops] = useState<DropRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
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
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const preview = useMemo(
    () =>
      discordPreview({
        title: form.title,
        startsAt: form.startsAt,
      }),
    [form.title, form.startsAt],
  );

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
      setStep(1);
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

  const canPreview =
    form.title.trim().length > 1 &&
    form.slug.trim().length > 1 &&
    Number(form.shikimoriId) > 0 &&
    Boolean(form.startsAt);

  return (
    <div className="mt-6 space-y-8">
      <section className="rounded-2xl border border-white/[.07] bg-[var(--card)] p-5">
        <h2 className="text-lg font-bold">Мастер Drop Night</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Шаг {step}/2 — {step === 1 ? "метаданные" : "превью Discord перед публикацией"}
        </p>

        {step === 1 ? (
          <>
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
              disabled={!canPreview}
              onClick={() => setStep(2)}
            >
              Дальше — превью Discord
            </button>
          </>
        ) : (
          <>
            <div className="mt-4 rounded-xl border border-[#5865F2]/35 bg-[#5865F2]/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8ea1ff]">
                Превью поста в Discord
              </p>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-relaxed text-white/90">
                {preview}
              </pre>
              <p className="mt-3 text-xs text-[var(--muted)]">
                Реальный пост уйдёт в webhook при старте дропа (статус live). Сейчас
                только планирование.
              </p>
            </div>
            {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setStep(1)}
              >
                Назад
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void create()}
              >
                {busy ? "…" : "Запланировать"}
              </button>
            </div>
          </>
        )}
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
