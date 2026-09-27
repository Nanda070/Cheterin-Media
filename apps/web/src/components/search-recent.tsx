"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  clearSearchHistory,
  getSearchHistory,
  removeSearchHistoryItem,
} from "@/lib/search/history";

export function SearchRecent({ loggedIn }: { loggedIn: boolean }) {
  const [local, setLocal] = useState<string[]>([]);
  const [server, setServer] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setLocal(getSearchHistory());
    });
    if (!loggedIn) return () => {
      cancelled = true;
    };
    void fetch("/api/search/history")
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { items?: string[] };
      })
      .then((data) => {
        if (!cancelled && data?.items?.length) setServer(data.items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [loggedIn]);

  const merged = [...server, ...local].filter((q, i, arr) => {
    const key = q.toLowerCase();
    return arr.findIndex((x) => x.toLowerCase() === key) === i;
  }).slice(0, 12);

  if (!merged.length) return null;

  async function clearAll() {
    clearSearchHistory();
    setLocal([]);
    setServer([]);
    if (!loggedIn) return;
    try {
      await fetch("/api/search/history", { method: "DELETE" });
    } catch {
      /* local already cleared */
    }
  }

  async function removeOne(q: string) {
    removeSearchHistoryItem(q);
    setLocal(getSearchHistory());
    setServer((prev) => prev.filter((x) => x.toLowerCase() !== q.toLowerCase()));
    if (!loggedIn) return;
    try {
      await fetch(`/api/search/history?q=${encodeURIComponent(q)}`, {
        method: "DELETE",
      });
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-[var(--muted)]">Недавние запросы</p>
        <button
          type="button"
          className="text-xs text-[var(--muted)] hover:text-[var(--accent)]"
          onClick={() => {
            void clearAll();
          }}
        >
          Очистить
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {merged.map((q) => (
          <span key={q} className="inline-flex items-center gap-1">
            <Link
              href={`/search?q=${encodeURIComponent(q)}`}
              className="catalog-chip"
            >
              {q}
            </Link>
            <button
              type="button"
              className="text-xs text-white/30 hover:text-[var(--danger)]"
              aria-label={`Удалить ${q}`}
              onClick={() => {
                void removeOne(q);
              }}
            >
              ×
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
