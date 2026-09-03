"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const MOODS = [
  { id: "cozy", label: "Уют / романтика" },
  { id: "action", label: "Экшен" },
  { id: "dark", label: "Тёмное / триллер" },
  { id: "funny", label: "Комедия" },
  { id: "epic", label: "Эпическое фэнтези" },
] as const;

export function MoodPicker() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareLink, setShareLink] = useState<string | null>(null);

  async function pick(mood: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/mood?mood=${encodeURIComponent(mood)}`);
      const data = (await res.json()) as { slug?: string; error?: string };
      if (!res.ok || !data.slug) {
        setError(data.error || "Не удалось подобрать");
        return;
      }
      router.push(`/anime/${data.slug}`);
    } catch {
      setError("Сеть недоступна");
    } finally {
      setBusy(false);
    }
  }

  async function shareSession() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/vibe/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayLabel: "Хост" }),
      });
      if (!res.ok) throw new Error("create_failed");
      const data = (await res.json()) as { code?: string };
      if (data.code) {
        setShareLink(`${window.location.origin}/vibe/${data.code}`);
      }
    } catch {
      setError("Не удалось создать сессию");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card-panel p-5">
      <h2 className="font-logo text-xl font-bold">Случайное по настроению</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Пара кликов — тайтл из каталога.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {MOODS.map((m) => (
          <button
            key={m.id}
            type="button"
            className="btn btn-ghost text-sm"
            disabled={busy}
            onClick={() => void pick(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="mt-4 border-t border-white/[.06] pt-4">
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={busy}
          onClick={() => void shareSession()}
        >
          Поделиться vibe-сессией
        </button>
        {shareLink ? (
          <p className="mt-2 text-sm">
            <Link href={shareLink.replace(/^https?:\/\/[^/]+/, "")} className="text-[var(--accent)] hover:underline">
              {shareLink}
            </Link>
          </p>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
