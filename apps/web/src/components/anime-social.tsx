"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CommentBody, type CommentQuote } from "@/components/comment-body";
import { ValqauymHoldButton } from "@/components/valqauym-hold-button";

type Comment = {
  id: string;
  body: string;
  username: string;
  displayName: string | null;
  createdAt: string | Date;
  isSpoiler?: boolean;
  quoteOfId?: string | null;
  quote?: CommentQuote | null;
  vqHoldable?: boolean;
};

export function AnimeSocial({
  shikimoriId,
  slug,
  loggedIn,
  currentUsername,
}: {
  shikimoriId: number;
  slug: string;
  title: string;
  poster?: string | null;
  loggedIn: boolean;
  currentUsername?: string | null;
}) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const [avg, setAvg] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [reported, setReported] = useState<Record<string, boolean>>({});
  const [quoteOf, setQuoteOf] = useState<Comment | null>(null);

  const reload = useCallback(async () => {
    const [cRes, rRes] = await Promise.all([
      fetch(`/api/comments?shikimoriId=${shikimoriId}`),
      fetch(`/api/ratings?shikimoriId=${shikimoriId}`),
    ]);
    if (cRes.ok) {
      const data = await cRes.json();
      setComments(data.items || []);
    }
    if (rRes.ok) {
      const data = await rRes.json();
      setAvg(data.average);
      setCount(data.count || 0);
      setScore(data.mine);
    }
  }, [shikimoriId]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void reload();
    });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function sendComment() {
    if (!loggedIn) return;
    const res = await fetch("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shikimoriId,
        slug,
        body: text,
        quoteOfId: quoteOf?.id || null,
      }),
    });
    if (res.ok) {
      setText("");
      setQuoteOf(null);
      await reload();
    } else setMsg("Нужен вход для комментария");
  }

  async function saveScore(value: number) {
    if (!loggedIn) {
      setMsg("Нужен вход для оценки");
      return;
    }
    await fetch("/api/ratings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shikimoriId, score: value }),
    });
    setScore(value);
    await reload();
  }

  async function reportComment(commentId: string) {
    if (!loggedIn) {
      setMsg("Нужен вход, чтобы пожаловаться");
      return;
    }
    const res = await fetch("/api/comments/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commentId }),
    });
    if (res.ok) {
      setReported((prev) => ({ ...prev, [commentId]: true }));
      setMsg("Жалоба отправлена");
    } else {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      setMsg(data.message || "Не удалось отправить жалобу");
    }
  }

  function startQuote(c: Comment) {
    setQuoteOf(c);
    setText((prev) => {
      const mention = `@${c.username} `;
      if (prev.includes(mention) || prev.startsWith(`@${c.username}`)) return prev;
      return `${mention}${prev}`;
    });
  }

  return (
    <section className="page-wrap grid gap-6 py-8 lg:grid-cols-2">
      <div className="card-panel p-5">
        <h2 className="section-title">
          <span className="section-bar" />
          Оценка
        </h2>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Средняя ChetMedia: {avg ? avg.toFixed(1) : "—"} ({count})
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => void saveScore(n)}
              className={`h-9 w-9 rounded-full border text-sm font-bold ${
                score === n
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--card-border)] text-[var(--muted)]"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        {!loggedIn ? (
          <p className="mt-4 text-sm text-[var(--muted)]">
            <Link href="/login" className="text-[var(--accent)] hover:underline">
              Войди
            </Link>
            , чтобы поставить оценку.
          </p>
        ) : null}
        {msg ? <p className="mt-3 text-sm text-[var(--accent)]">{msg}</p> : null}
      </div>

      <div className="card-panel p-5">
        <h2 className="section-title">
          <span className="section-bar" />
          Комментарии
        </h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Цитата и @упоминание — уведомление в колокольчик
        </p>
        <div className="mt-4 space-y-3">
          {comments.length ? (
            comments.map((c) => {
              const own = currentUsername && c.username === currentUsername;
              const canReport = loggedIn && !own;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-[var(--card-border)] bg-[#ffffff06] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/u/${encodeURIComponent(c.username)}`}
                      className="text-xs font-bold text-[var(--accent)] hover:underline"
                    >
                      @{c.username}
                    </Link>
                    <div className="flex shrink-0 items-center gap-2">
                      {loggedIn ? (
                        <button
                          type="button"
                          className="text-[11px] text-[var(--muted)] transition hover:text-[var(--accent)]"
                          onClick={() => startQuote(c)}
                        >
                          Цитировать
                        </button>
                      ) : null}
                      {canReport ? (
                        <button
                          type="button"
                          className="text-[11px] text-[var(--muted)] transition hover:text-[var(--danger)]"
                          disabled={reported[c.id]}
                          onClick={() => void reportComment(c.id)}
                        >
                          {reported[c.id] ? "Отправлено" : "Жалоба"}
                        </button>
                      ) : null}
                      {c.vqHoldable ? <ValqauymHoldButton commentId={c.id} /> : null}
                    </div>
                  </div>
                  <CommentBody body={c.body} isSpoiler={c.isSpoiler} quote={c.quote} />
                </div>
              );
            })
          ) : (
            <p className="text-sm text-[var(--muted)]">Пока тихо — будь первым.</p>
          )}
        </div>
        {loggedIn ? (
          <div className="mt-4 space-y-2">
            {quoteOf ? (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-[var(--card-border)] bg-[#ffffff06] px-3 py-2">
                <div>
                  <p className="text-[11px] font-semibold text-[var(--accent)]">
                    Цитата @{quoteOf.username}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-[var(--muted)]">
                    {quoteOf.body}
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
              className="input min-h-24"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Твой комментарий… Можно @username"
            />
            <button type="button" className="btn btn-primary" onClick={() => void sendComment()}>
              Отправить
            </button>
          </div>
        ) : (
          <p className="mt-4 text-sm text-[var(--muted)]">
            <Link href="/login" className="text-[var(--accent)] hover:underline">
              Войди
            </Link>
            , чтобы комментировать.
          </p>
        )}
      </div>
    </section>
  );
}
