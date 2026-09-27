"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AdminResolveSandbox } from "@/components/admin-resolve-sandbox";

type MatchResult = {
  shikimoriId: number;
  title: string;
  poster: string | null;
  slug: string;
  kodikId?: string | null;
  anilibriaId?: string | null;
};

type OverrideRow = {
  shikimoriId: number;
  anilibriaId: string | null;
  kodikId: string | null;
  allohaId: string | null;
  collapsId: string | null;
  notes: string | null;
  updatedAt: string | Date;
};

export function AdminMatchingPanel() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MatchResult[]>([]);
  const [overrides, setOverrides] = useState<OverrideRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [pinBusy, setPinBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const loadOverrides = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/matching");
      const data = (await res.json()) as {
        overrides?: OverrideRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Ошибка");
      setOverrides(data.overrides || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void loadOverrides();
    });
    return () => {
      cancelled = true;
    };
  }, [loadOverrides]);

  async function search(e?: FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/matching?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as {
        results?: MatchResult[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Ошибка поиска");
      setResults(data.results || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }

  async function pin(
    item: MatchResult,
    provider: "kodik" | "anilibria",
  ) {
    const key = `${item.shikimoriId}-${provider}`;
    setPinBusy(key);
    setError(null);
    setMsg(null);
    try {
      const body: {
        shikimoriId: number;
        kodikId?: string | null;
        anilibriaId?: string | null;
      } = { shikimoriId: item.shikimoriId };
      if (provider === "kodik") {
        if (!item.kodikId) throw new Error("Нет Kodik id у результата");
        body.kodikId = item.kodikId;
      } else {
        if (!item.anilibriaId) throw new Error("Нет AniLibria id у результата");
        body.anilibriaId = item.anilibriaId;
      }
      const res = await fetch("/api/admin/matching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Не удалось закрепить");
      setMsg(
        provider === "kodik"
          ? `Kodik закреплён для #${item.shikimoriId}`
          : `AniLibria закреплена для #${item.shikimoriId}`,
      );
      await loadOverrides();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
    } finally {
      setPinBusy(null);
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <form onSubmit={(e) => void search(e)} className="flex flex-wrap gap-2">
          <input
            className="input max-w-md flex-1"
            type="search"
            placeholder="Поиск тайтла…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          <button
            type="submit"
            className="btn btn-primary !rounded-xl"
            disabled={busy || query.trim().length < 2}
          >
            Найти
          </button>
        </form>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}

        <div className="space-y-2">
          {results.map((r) => (
            <div
              key={r.shikimoriId}
              className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] px-4 py-3"
            >
              {r.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={r.poster}
                  alt=""
                  className="h-14 w-10 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <div className="h-14 w-10 shrink-0 rounded-lg bg-white/[.06]" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{r.title}</p>
                <p className="text-xs text-[var(--muted)]">
                  shiki #{r.shikimoriId}
                  {r.kodikId ? ` · kd ${r.kodikId}` : ""}
                  {r.anilibriaId ? ` · al ${r.anilibriaId}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-xs"
                  disabled={!r.kodikId || pinBusy === `${r.shikimoriId}-kodik`}
                  onClick={() => void pin(r, "kodik")}
                >
                  Pin Kodik
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-xs"
                  disabled={
                    !r.anilibriaId || pinBusy === `${r.shikimoriId}-anilibria`
                  }
                  onClick={() => void pin(r, "anilibria")}
                >
                  Pin AniLibria
                </button>
              </div>
            </div>
          ))}
          {!busy && query.trim().length >= 2 && results.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Ничего не найдено</p>
          ) : null}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="section-title !text-xl">
          <span className="section-bar" />
          Текущие оверрайды
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
          <table className="w-full min-w-[520px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.06] text-xs uppercase tracking-wider text-[var(--muted)]">
                <th className="px-4 py-3 font-medium">Shiki</th>
                <th className="px-4 py-3 font-medium">Kodik</th>
                <th className="px-4 py-3 font-medium">AniLibria</th>
                <th className="px-4 py-3 font-medium">Заметки</th>
              </tr>
            </thead>
            <tbody>
              {overrides.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[var(--muted)]">
                    Пока пусто
                  </td>
                </tr>
              ) : (
                overrides.map((o) => (
                  <tr
                    key={o.shikimoriId}
                    className="border-b border-white/[.04] last:border-0 hover:bg-white/[.02]"
                  >
                    <td className="px-4 py-3 font-medium">#{o.shikimoriId}</td>
                    <td className="px-4 py-3 text-[var(--muted-2)]">
                      {o.kodikId || "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--muted-2)]">
                      {o.anilibriaId || "—"}
                    </td>
                    <td className="px-4 py-3 text-[var(--muted)]">
                      {o.notes || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      <AdminResolveSandbox />
    </div>
  );
}
