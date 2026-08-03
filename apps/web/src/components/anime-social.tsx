"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Comment = {
  id: string;
  body: string;
  username: string;
  displayName: string | null;
  createdAt: string | Date;
};

export function AnimeSocial({
  shikimoriId,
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

  async function reload() {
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
  }

  useEffect(() => {
    void reload();
  }, [shikimoriId]);

  async function sendComment() {
    if (!loggedIn) return;
    const res = await fetch("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shikimoriId, body: text }),
    });
    if (res.ok) {
      setText("");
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
                    <p className="text-xs font-bold text-[var(--accent)]">@{c.username}</p>
                    {canReport ? (
                      <button
                        type="button"
                        className="shrink-0 text-[11px] text-[var(--muted)] transition hover:text-[var(--danger)]"
                        disabled={reported[c.id]}
                        onClick={() => void reportComment(c.id)}
                      >
                        {reported[c.id] ? "Отправлено" : "Жалоба"}
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-[var(--muted-2)]">{c.body}</p>
                </div>
              );
            })
          ) : (
            <p className="text-sm text-[var(--muted)]">Пока тихо — будь первым.</p>
          )}
        </div>
        {loggedIn ? (
          <div className="mt-4 space-y-2">
            <textarea
              className="input min-h-24"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Твой комментарий…"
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
