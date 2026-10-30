"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CommentBody, type CommentQuote } from "@/components/comment-body";
import { ReportButton } from "@/components/report-button";
import { ValqauymHoldButton } from "@/components/valqauym-hold-button";

type CommentRow = {
  id: string;
  body: string;
  createdAt: string;
  username: string;
  displayName: string | null;
  timestampSeconds?: number | null;
  isSpoiler?: boolean;
  quoteOfId?: string | null;
  quote?: CommentQuote | null;
  vqHoldable?: boolean;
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
  const [spoiler, setSpoiler] = useState(false);
  const [quoteOf, setQuoteOf] = useState<CommentRow | null>(null);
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
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void reload();
    });
    return () => {
      cancelled = true;
    };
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
          isSpoiler: spoiler,
          quoteOfId: quoteOf?.id || null,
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
      setSpoiler(false);
      setQuoteOf(null);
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

  function startQuote(c: CommentRow) {
    setQuoteOf(c);
    setBody((prev) => {
      const mention = `@${c.username} `;
      if (prev.includes(mention) || prev.startsWith(`@${c.username}`)) return prev;
      return `${mention}${prev}`;
    });
  }

  return (
    <section className="mt-8 space-y-4">
      <div>
        <h2 className="section-title">
          <span className="section-bar" />
          Комментарии к серии
        </h2>
        <p className="section-sub">
          С меткой времени — клик перематывает плеер. Цитата и @упоминание шлют
          уведомление.
        </p>
      </div>

      {loggedIn ? (
        <form onSubmit={(e) => void submit(e)} className="card-panel space-y-3 p-4">
          {quoteOf ? (
            <div className="flex items-start justify-between gap-2 rounded-lg border border-white/[.08] bg-white/[.03] px-3 py-2">
              <div>
                <p className="text-[11px] font-semibold text-[var(--accent)]">
                  Цитата @{quoteOf.username}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)]">
                  {quoteOf.isSpoiler ? "Спойлер (скрыто)" : quoteOf.body}
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 text-xs text-[var(--muted)] hover:text-white"
                onClick={() => setQuoteOf(null)}
              >
                Сбросить
              </button>
            </div>
          ) : null}
          <textarea
            className="input min-h-[88px] w-full resize-y"
            placeholder="Комментарий… Можно @username"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-4 text-sm text-[var(--muted)]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={atTime}
                  onChange={(e) => setAtTime(e.target.checked)}
                />
                Прикрепить текущее время
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={spoiler}
                  onChange={(e) => setSpoiler(e.target.checked)}
                />
                Спойлер
              </label>
            </div>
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
                <Link
                  href={`/u/${encodeURIComponent(c.username)}`}
                  className="font-semibold hover:text-[var(--accent)]"
                >
                  @{c.username}
                </Link>
                {c.isSpoiler ? (
                  <span className="rounded-md bg-white/[.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    спойлер
                  </span>
                ) : null}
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
              <div className="flex items-center gap-2">
                {loggedIn ? (
                  <button
                    type="button"
                    className="text-[11px] text-[var(--muted)] hover:text-[var(--accent)]"
                    onClick={() => startQuote(c)}
                  >
                    Цитировать
                  </button>
                ) : null}
                {loggedIn ? (
                  <ReportButton targetType="comment" targetId={c.id} compact />
                ) : null}
                {c.vqHoldable ? (
                  <ValqauymHoldButton commentId={c.id} onHeld={() => void reload()} />
                ) : null}
              </div>
            </div>
            <CommentBody body={c.body} isSpoiler={c.isSpoiler} quote={c.quote} />
          </div>
        ))}
        {!items.length ? (
          <p className="text-sm text-[var(--muted)]">Пока нет комментариев к этой серии.</p>
        ) : null}
      </div>
    </section>
  );
}
