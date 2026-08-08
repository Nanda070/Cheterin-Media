"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ReportButton } from "@/components/report-button";

type CommentRow = {
  id: string;
  body: string;
  createdAt: string;
  username: string;
  displayName: string | null;
  timestampSeconds?: number | null;
};

function formatTime(sec: number) {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function EpisodeComments({
  shikimoriId,
  episode,
  slug,
  loggedIn,
}: {
  shikimoriId: number;
  episode: number;
  slug: string;
  loggedIn: boolean;
}) {
  const [items, setItems] = useState<CommentRow[]>([]);
  const [body, setBody] = useState("");
  const [atTime, setAtTime] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const q = new URLSearchParams({
      shikimoriId: String(shikimoriId),
      episode: String(episode),
    });
    const res = await fetch(`/api/comments?${q.toString()}`);
    if (!res.ok) return;
    const data = (await res.json()) as { items?: CommentRow[] };
    setItems(data.items || []);
  }, [shikimoriId, episode]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text || text.length < 2) return;
    setBusy(true);
    setError(null);
    try {
      let timestampSeconds: number | undefined;
      if (atTime) {
        const video = document.querySelector("video");
        if (video && video.currentTime > 0) {
          timestampSeconds = Math.floor(video.currentTime);
        }
      }
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shikimoriId,
          episode,
          slug,
          body: text,
          timestampSeconds,
        }),
      });
      if (res.status === 401) {
        setError("Нужен вход");
        return;
      }
      if (!res.ok) {
        setError("Не удалось отправить");
        return;
      }
      setBody("");
      await reload();
    } finally {
      setBusy(false);
    }
  }

  function seek(seconds: number) {
    window.dispatchEvent(
      new CustomEvent("chetmedia:seek", { detail: { seconds } }),
    );
  }

  return (
    <section className="mt-8 space-y-4">
      <div>
        <h2 className="section-title">
          <span className="section-bar" />
          Комментарии к серии
        </h2>
        <p className="section-sub">С меткой времени — клик перематывает плеер</p>
      </div>

      {loggedIn ? (
        <form onSubmit={(e) => void submit(e)} className="card-panel space-y-3 p-4">
          <textarea
            className="input min-h-[88px] w-full resize-y"
            placeholder="Комментарий…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
              <input
                type="checkbox"
                checked={atTime}
                onChange={(e) => setAtTime(e.target.checked)}
              />
              Прикрепить текущее время
            </label>
            <button type="submit" className="btn btn-primary text-sm" disabled={busy}>
              {busy ? "…" : "Отправить"}
            </button>
          </div>
          {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        </form>
      ) : (
        <p className="text-sm text-[var(--muted)]">
          <Link href="/login" className="text-[var(--accent)] hover:underline">
            Войди
          </Link>
          , чтобы оставить комментарий.
        </p>
      )}

      <div className="space-y-2">
        {items.map((c) => (
          <div key={c.id} className="card-panel p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-semibold">@{c.username}</span>
                {typeof c.timestampSeconds === "number" && c.timestampSeconds >= 0 ? (
                  <button
                    type="button"
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    onClick={() => seek(c.timestampSeconds!)}
                  >
                    {formatTime(c.timestampSeconds)}
                  </button>
                ) : null}
              </div>
              {loggedIn ? (
                <ReportButton targetType="comment" targetId={c.id} compact />
              ) : null}
            </div>
            <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--muted-2)]">{c.body}</p>
          </div>
        ))}
        {!items.length ? (
          <p className="text-sm text-[var(--muted)]">Пока нет комментариев к этой серии.</p>
        ) : null}
      </div>
    </section>
  );
}
