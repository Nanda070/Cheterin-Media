"use client";

import { useEffect, useState } from "react";
import { SettingsCard } from "@/components/settings-ui";

type Diff = {
  added?: number;
  updated?: number;
  unmatched?: number;
  skipped?: number;
  snapshotId?: string;
};

export function XmlListsImport({
  onFeedback,
  onDiff,
}: {
  onFeedback?: (message: string, error?: boolean) => void;
  onDiff?: (diff: Diff) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File) {
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const xml = await file.text();
      const res = await fetch("/api/lists/import-xml", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xml }),
      });
      const data = (await res.json()) as Diff & { error?: string; message?: string };
      if (!res.ok) {
        const err = data.message || data.error || "Импорт не удался";
        setError(err);
        onFeedback?.(err, true);
        return;
      }
      const summary = `Добавлено: ${data.added ?? 0}, обновлено: ${data.updated ?? 0}, не найдено: ${data.unmatched ?? 0}`;
      setMsg(summary);
      onFeedback?.(summary);
      onDiff?.(data);
    } catch {
      setError("Ошибка сети");
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title="Импорт Shikimori / MAL XML"
      description="Загрузите XML-экспорт списков с Shikimori или MyAnimeList. Статусы мапятся, записи upsert."
    >
      <div className="space-y-3">
        <label className="btn btn-primary flex w-full !rounded-xl !px-4 !py-2.5 text-sm">
          {busy ? "…" : "Выбрать XML"}
          <input
            type="file"
            accept=".xml,text/xml,application/xml"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
              e.target.value = "";
            }}
          />
        </label>
        {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </div>
    </SettingsCard>
  );
}

type Snapshot = { id: string; source: string; label: string; createdAt: string };
type Unmatched = {
  id: string;
  source: string;
  rawTitle: string;
  status: string | null;
  score: number | null;
};

export function ImportDiffPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [unmatched, setUnmatched] = useState<Unmatched[]>([]);
  const [busy, setBusy] = useState(false);
  const [matchQuery, setMatchQuery] = useState<Record<string, string>>({});
  const [searchHits, setSearchHits] = useState<
    Record<string, { slug: string; title: string; poster?: string | null }[]>
  >({});
  const [feedback, setFeedback] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/lists/import-diff");
    if (!res.ok) return;
    const data = (await res.json()) as { snapshots?: Snapshot[]; unmatched?: Unmatched[] };
    setSnapshots(data.snapshots || []);
    setUnmatched(data.unmatched || []);
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  async function rollback(id: string) {
    if (!confirm("Откатить списки к состоянию до этого импорта?")) return;
    setBusy(true);
    try {
      const res = await fetch("/api/lists/import-diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rollback", snapshotId: id }),
      });
      const data = (await res.json()) as { restored?: number; error?: string };
      if (!res.ok) {
        setFeedback(data.error || "Откат не удался");
        return;
      }
      setFeedback(`Восстановлено записей: ${data.restored ?? 0}`);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function searchFor(id: string, q: string) {
    setMatchQuery((p) => ({ ...p, [id]: q }));
    if (q.trim().length < 2) {
      setSearchHits((p) => ({ ...p, [id]: [] }));
      return;
    }
    const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}&limit=6`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      results?: { slug: string; title: string; poster?: string | null }[];
    };
    setSearchHits((p) => ({ ...p, [id]: data.results || [] }));
  }

  async function matchRow(
    unmatchedId: string,
    hit: { slug: string; title: string; poster?: string | null },
    status: string | null,
    score: number | null,
  ) {
    setBusy(true);
    try {
      // Resolve shikimori id from slug tail digits when possible.
      const m = /-(\d+)$/.exec(hit.slug);
      const shikimoriId = m ? Number(m[1]) : NaN;
      if (!Number.isFinite(shikimoriId)) {
        setFeedback("Не удалось определить id тайтла — выберите другой результат");
        return;
      }
      const res = await fetch("/api/lists/import-diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "match",
          unmatchedId,
          shikimoriId,
          slug: hit.slug,
          title: hit.title,
          poster: hit.poster ?? null,
          status: status || "planned",
          score,
        }),
      });
      if (!res.ok) {
        setFeedback("Сопоставление не удалось");
        return;
      }
      setFeedback(`Сопоставлено: ${hit.title}`);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function dismiss(id: string) {
    setBusy(true);
    try {
      await fetch("/api/lists/import-diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dismiss", unmatchedId: id }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!snapshots.length && !unmatched.length) {
    return (
      <SettingsCard
        title="После импорта"
        description="Здесь появятся diff, откат к снимку и ручное сопоставление ненайденных тайтлов."
      >
        <p className="text-sm text-[var(--muted)]">Пока нет снимков импорта.</p>
      </SettingsCard>
    );
  }

  return (
    <div className="space-y-5">
      {feedback ? <p className="text-sm text-[var(--accent)]">{feedback}</p> : null}
      {snapshots.length ? (
        <SettingsCard
          title="Версии списков (откат)"
          description="Снимок перед импортом. Откат заменяет текущие списки на состояние снимка."
        >
          <ul className="space-y-2">
            {snapshots.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--card-border)] px-3 py-2 text-sm"
              >
                <span>
                  {s.label}{" "}
                  <span className="text-[var(--muted)]">
                    · {new Date(s.createdAt).toLocaleString("ru-RU")}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-ghost !rounded-lg !px-3 !py-1.5 text-xs"
                  disabled={busy}
                  onClick={() => void rollback(s.id)}
                >
                  Откатить
                </button>
              </li>
            ))}
          </ul>
        </SettingsCard>
      ) : null}

      {unmatched.length ? (
        <SettingsCard
          title="Не найдено в каталоге"
          description="Сопоставьте вручную или отклоните."
        >
          <ul className="space-y-4">
            {unmatched.map((u) => (
              <li key={u.id} className="space-y-2 rounded-xl border border-[var(--card-border)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{u.rawTitle}</p>
                  <button
                    type="button"
                    className="text-xs text-[var(--muted)] hover:underline"
                    disabled={busy}
                    onClick={() => void dismiss(u.id)}
                  >
                    Скрыть
                  </button>
                </div>
                <input
                  className="input"
                  placeholder="Поиск в каталоге…"
                  value={matchQuery[u.id] || ""}
                  onChange={(e) => void searchFor(u.id, e.target.value)}
                />
                {(searchHits[u.id] || []).length ? (
                  <ul className="space-y-1">
                    {(searchHits[u.id] || []).map((hit) => (
                      <li key={hit.slug}>
                        <button
                          type="button"
                          className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5"
                          disabled={busy}
                          onClick={() => void matchRow(u.id, hit, u.status, u.score)}
                        >
                          {hit.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </SettingsCard>
      ) : null}
    </div>
  );
}
