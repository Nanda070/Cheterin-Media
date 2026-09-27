"use client";

import { useEffect, useState } from "react";

type Challenge = {
  id: string;
  title: string;
  description: string | null;
  weekKey: string;
  targetSlug: string | null;
  badgeLabel: string;
};

export function AdminChallengePanel() {
  const [current, setCurrent] = useState<Challenge | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetSlug, setTargetSlug] = useState("");
  const [badgeLabel, setBadgeLabel] = useState("Челлендж недели");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/challenge");
    if (!res.ok) return;
    const data = (await res.json()) as { challenge?: Challenge | null };
    setCurrent(data.challenge || null);
    if (data.challenge) {
      setTitle(data.challenge.title);
      setDescription(data.challenge.description || "");
      setTargetSlug(data.challenge.targetSlug || "");
      setBadgeLabel(data.challenge.badgeLabel || "Челлендж недели");
    }
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          targetSlug: targetSlug.trim() || null,
          badgeLabel: badgeLabel.trim() || "Челлендж недели",
        }),
      });
      if (!res.ok) throw new Error("fail");
      setMsg("Сохранено");
      await load();
    } catch {
      setMsg("Ошибка");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-white/[.08] bg-white/[.02] p-4">
        <h2 className="font-semibold">Челлендж недели</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Пользователи получают бейдж после завершения (просмотр тайтла / отметка).
        </p>
        {current ? (
          <p className="mt-2 text-xs text-[var(--muted)]">
            Активен: {current.weekKey} · {current.title}
          </p>
        ) : null}
        <div className="mt-4 space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="text-[var(--muted)]">Заголовок</span>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-[var(--muted)]">Описание</span>
            <textarea
              className="input min-h-20"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-[var(--muted)]">Slug тайтла (опц.)</span>
            <input
              className="input"
              value={targetSlug}
              onChange={(e) => setTargetSlug(e.target.value)}
              placeholder="naruto"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-[var(--muted)]">Бейдж</span>
            <input
              className="input"
              value={badgeLabel}
              onChange={(e) => setBadgeLabel(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary !rounded-xl"
            disabled={busy || !title.trim()}
            onClick={() => void save()}
          >
            {busy ? "…" : "Опубликовать неделю"}
          </button>
          {msg ? <p className="text-sm text-[var(--accent)]">{msg}</p> : null}
        </div>
      </div>
    </section>
  );
}
