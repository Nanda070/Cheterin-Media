"use client";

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
      {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
