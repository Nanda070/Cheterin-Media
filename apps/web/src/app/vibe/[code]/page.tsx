"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useState } from "react";

const MOODS = [
  { id: "cozy", label: "Уют" },
  { id: "action", label: "Экшен" },
  { id: "dark", label: "Тёмное" },
  { id: "funny", label: "Комедия" },
  { id: "epic", label: "Эпик" },
] as const;

export default function VibeSessionPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = use(params);
  const code = rawCode.toUpperCase();
  const router = useRouter();
  const [members, setMembers] = useState<Array<{ displayLabel: string; moodVote: string | null }>>(
    [],
  );
  const [mood, setMood] = useState<string | null>(null);
  const [result, setResult] = useState<{ slug?: string; title?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState("");

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/vibe/${encodeURIComponent(code)}`);
    if (!res.ok) {
      setError("Сессия не найдена или истекла");
      return;
    }
    const data = (await res.json()) as {
      session?: { mood?: string; resultSlug?: string; resultTitle?: string };
      members?: Array<{ displayLabel: string; moodVote: string | null }>;
    };
    setMembers(data.members || []);
    setMood(data.session?.mood || null);
    if (data.session?.resultSlug) {
      setResult({ slug: data.session.resultSlug, title: data.session.resultTitle || undefined });
    }
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refresh();
    });
    const t = setInterval(() => void refresh(), 8000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [refresh]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/vibe/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", displayLabel: label || undefined }),
      });
      if (!res.ok) throw new Error("join_failed");
      await refresh();
    } catch {
      setError("Не удалось присоединиться");
    } finally {
      setBusy(false);
    }
  }

  async function vote(moodId: string) {
    setBusy(true);
    try {
      await fetch(`/api/vibe/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "vote", moodVote: moodId }),
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function resolveSession() {
    setBusy(true);
    try {
      const res = await fetch(`/api/vibe/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resolve" }),
      });
      const data = (await res.json()) as { slug?: string; title?: string };
      if (data.slug) {
        setResult(data);
        router.push(`/anime/${data.slug}`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-wrap max-w-lg py-10">
      <h1 className="font-logo text-3xl font-black">Vibe-сессия</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Код: <span className="font-mono text-[var(--accent)]">{code}</span>
      </p>

      <div className="card-panel mt-6 space-y-4 p-5">
        <label className="block space-y-1 text-sm">
          <span className="text-[var(--muted)]">Как тебя показать</span>
          <input
            className="input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="ник…"
            maxLength={40}
          />
        </label>
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={busy}
          onClick={() => void join()}
        >
          Присоединиться
        </button>
      </div>

      <div className="mt-6">
        <p className="text-sm font-semibold text-[var(--muted-2)]">Голос за настроение</p>
        {mood ? (
          <p className="mt-1 text-sm text-[var(--accent)]">Лидирует: {mood}</p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="btn btn-ghost text-sm"
              disabled={busy}
              onClick={() => void vote(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-primary !rounded-xl mt-4 text-sm"
          disabled={busy}
          onClick={() => void resolveSession()}
        >
          Подобрать тайтл
        </button>
      </div>

      {members.length ? (
        <ul className="mt-6 space-y-1 text-sm text-[var(--muted)]">
          {members.map((m, i) => (
            <li key={`${m.displayLabel}-${i}`}>
              @{m.displayLabel}
              {m.moodVote ? ` · ${m.moodVote}` : ""}
            </li>
          ))}
        </ul>
      ) : null}

      {result?.slug ? (
        <p className="mt-4 text-sm">
          Результат:{" "}
          <Link href={`/anime/${result.slug}`} className="text-[var(--accent)] hover:underline">
            {result.title || result.slug}
          </Link>
        </p>
      ) : null}

      {error ? <p className="mt-4 text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
