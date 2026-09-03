"use client";

import { useCallback, useState, type FormEvent } from "react";

export function AdminResolveSandbox() {
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [episode, setEpisode] = useState("1");
  const [shikimoriId, setShikimoriId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);

  const resolve = useCallback(async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    const q = new URLSearchParams();
    if (slug.trim()) q.set("slug", slug.trim());
    if (title.trim()) q.set("title", title.trim());
    q.set("episode", episode || "1");
    if (shikimoriId.trim()) q.set("shikimori_id", shikimoriId.trim());
    if (!slug.trim() && !title.trim()) {
      setError("Укажи slug или title");
      setBusy(false);
      return;
    }
    try {
      const res = await fetch(`/api/admin/resolve?${q.toString()}`);
      const data = (await res.json()) as Record<string, unknown> & { error?: string };
      if (!res.ok) throw new Error(String(data.error || "Ошибка"));
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }, [slug, title, episode, shikimoriId]);

  return (
    <section className="mt-8 space-y-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
      <div>
        <h2 className="font-logo text-lg font-bold">Resolve sandbox</h2>
        <p className="text-sm text-[var(--muted)]">
          Пересборка источников — raw JSON, провайдеры, scores.
        </p>
      </div>
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => void resolve(e)}>
        <label className="block space-y-1 text-sm">
          <span className="text-[var(--muted)]">Slug</span>
          <input className="input" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-[var(--muted)]">Title</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-[var(--muted)]">Эпизод</span>
          <input
            className="input"
            type="number"
            min={1}
            value={episode}
            onChange={(e) => setEpisode(e.target.value)}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="text-[var(--muted)]">Shikimori ID</span>
          <input
            className="input"
            value={shikimoriId}
            onChange={(e) => setShikimoriId(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="btn btn-primary !rounded-xl sm:col-span-2 lg:col-span-4"
          disabled={busy}
        >
          {busy ? "…" : "Resolve"}
        </button>
      </form>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {result ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-md bg-white/[.06] px-2 py-1">
              found: {String(result.found)}
            </span>
            {Array.isArray(result.providers)
              ? (result.providers as string[]).map((p) => (
                  <span key={p} className="rounded-md bg-[var(--accent-soft)] px-2 py-1 text-[var(--accent)]">
                    {p}
                  </span>
                ))
              : null}
          </div>
          <pre className="max-h-96 overflow-auto rounded-xl bg-black/40 p-3 text-xs text-white/80">
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      ) : null}
    </section>
  );
}
