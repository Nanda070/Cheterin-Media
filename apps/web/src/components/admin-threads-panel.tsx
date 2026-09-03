"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";

export type AdminThreadRow = {
  publicId: string;
  title: string;
  description: string;
  authorUsername: string;
  status: string;
  pinned: boolean;
  publishedAt: string;
};

export function AdminThreadsPanel({
  initialItems = [],
}: {
  initialItems?: AdminThreadRow[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialItems.length > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/threads?all=1");
        const data = (await res.json()) as { items?: AdminThreadRow[] };
        if (!res.ok || cancelled) return;
        setItems(data.items || []);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialItems.length]);

  const allSelected = items.length > 0 && selected.size === items.length;

  const selectedIds = useMemo(() => [...selected], [selected]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(items.map((x) => x.publicId)));
  }

  function runBulk(action: "delete" | "hide" | "publish" | "pin" | "unpin") {
    if (!selectedIds.length) return;
    if (action === "delete" && !confirm(`Удалить ${selectedIds.length} пост(ов)?`)) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/threads/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publicIds: selectedIds, action }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Ошибка");
          return;
        }
        setSelected(new Set());
        router.refresh();
        // Optimistic local update
        setItems((prev) => {
          if (action === "delete") {
            return prev.filter((x) => !selectedIds.includes(x.publicId));
          }
          return prev.map((x) => {
            if (!selectedIds.includes(x.publicId)) return x;
            if (action === "hide") return { ...x, status: "hidden" };
            if (action === "publish") return { ...x, status: "published" };
            if (action === "pin") return { ...x, pinned: true };
            if (action === "unpin") return { ...x, pinned: false };
            return x;
          });
        });
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  async function patchOne(
    publicId: string,
    patch: { pinned?: boolean; status?: "published" | "hidden" },
  ) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch(`/api/threads/${publicId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setError(data.error || "Ошибка");
          return;
        }
        setItems((prev) =>
          prev.map((x) => (x.publicId === publicId ? { ...x, ...patch } : x)),
        );
        router.refresh();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost text-sm" onClick={toggleAll} disabled={pending}>
          {allSelected ? "Снять все" : "Выбрать все"}
        </button>
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={pending || !selectedIds.length}
          onClick={() => runBulk("pin")}
        >
          Закрепить
        </button>
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={pending || !selectedIds.length}
          onClick={() => runBulk("unpin")}
        >
          Открепить
        </button>
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={pending || !selectedIds.length}
          onClick={() => runBulk("hide")}
        >
          Скрыть
        </button>
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={pending || !selectedIds.length}
          onClick={() => runBulk("publish")}
        >
          Показать
        </button>
        <button
          type="button"
          className="btn btn-ghost text-sm text-red-300"
          disabled={pending || !selectedIds.length}
          onClick={() => runBulk("delete")}
        >
          Удалить
        </button>
        <span className="text-xs text-white/40">выбрано: {selectedIds.length}</span>
      </div>

      {error ? <p className="text-sm text-red-400">{error}</p> : null}

      <div className="overflow-x-auto rounded-2xl border border-white/[.08]">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-white/[.06] text-xs uppercase tracking-wide text-white/45">
            <tr>
              <th className="px-3 py-2 w-10" />
              <th className="px-3 py-2">Пост</th>
              <th className="px-3 py-2">Статус</th>
              <th className="px-3 py-2">Действия</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.publicId} className="border-b border-white/[.04]">
                <td className="px-3 py-3">
                  <input
                    type="checkbox"
                    checked={selected.has(row.publicId)}
                    onChange={() => toggle(row.publicId)}
                  />
                </td>
                <td className="px-3 py-3">
                  <Link
                    href={`/threads/${row.publicId}`}
                    className="font-medium text-white hover:underline"
                  >
                    {row.pinned ? "📌 " : ""}
                    {row.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-white/40">
                    @{row.authorUsername} · {new Date(row.publishedAt).toLocaleString("ru-RU")}
                  </p>
                </td>
                <td className="px-3 py-3 text-white/60">
                  {row.status}
                  {row.pinned ? " · pin" : ""}
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-xs text-white/70 hover:bg-white/[.06]"
                      disabled={pending}
                      onClick={() => patchOne(row.publicId, { pinned: !row.pinned })}
                    >
                      {row.pinned ? "Открепить" : "Закрепить"}
                    </button>
                    <button
                      type="button"
                      className="rounded-md px-2 py-1 text-xs text-white/70 hover:bg-white/[.06]"
                      disabled={pending}
                      onClick={() =>
                        patchOne(row.publicId, {
                          status: row.status === "hidden" ? "published" : "hidden",
                        })
                      }
                    >
                      {row.status === "hidden" ? "Показать" : "Скрыть"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!items.length ? (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-white/40">
                  Нет постов
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
