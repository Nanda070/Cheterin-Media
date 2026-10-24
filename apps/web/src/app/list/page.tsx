"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ListExportButtons } from "@/components/list-export-buttons";
import {
  DEFAULT_LIST_LABELS,
  DEFAULT_LIST_STATUSES,
  type DefaultListStatus,
} from "@/lib/lists/defaults";
import { groupCompletedFranchises } from "@/lib/lists/franchise-group";

import { posterSrc } from "@/lib/media";
type ListItem = {
  id: string;
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
  status: string;
  episodesWatched: number;
  score: number | null;
  episodeNotifications?: boolean;
};

type HistoryItem = {
  id: string;
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
  episode: number;
  seconds: number;
  updatedAt: string | Date;
};

type Category = {
  id: string;
  name: string;
  slug: string;
  isPublic: boolean;
  itemCount: number;
};

type CatItem = {
  id: string;
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
};

const CUSTOM_TAB = { id: "custom" as const, label: "Свои" };
const HISTORY_TAB = { id: "history" as const, label: "История" };
const PAGE_SIZE = 24;

function formatHistoryWhen(value: string | Date) {
  try {
    const d = typeof value === "string" ? new Date(value) : value;
    if (!Number.isFinite(d.getTime())) return "";
    return d.toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export default function ListPage() {
  const [hiddenDefaults, setHiddenDefaults] = useState<DefaultListStatus[]>([]);
  const [prefsReady, setPrefsReady] = useState(false);
  const [status, setStatus] = useState<string>("watching");
  const [items, setItems] = useState<ListItem[]>([]);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [catItems, setCatItems] = useState<CatItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  /** Selected shikimoriIds for mass edit (default list tabs only). */
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkTarget, setBulkTarget] = useState<DefaultListStatus>("completed");
  const [statusForPage, setStatusForPage] = useState(status);
  const [catForPage, setCatForPage] = useState<string | null>(activeCat);

  if (status !== statusForPage) {
    setStatusForPage(status);
    setPage(1);
    setSelectedIds([]);
  }
  if (activeCat !== catForPage) {
    setCatForPage(activeCat);
    setPage(1);
  }

  const tabs = useMemo(() => {
    const hidden = new Set(hiddenDefaults);
    const defaults = DEFAULT_LIST_STATUSES.filter((id) => !hidden.has(id)).map((id) => ({
      id,
      label: DEFAULT_LIST_LABELS[id],
    }));
    return [...defaults, HISTORY_TAB, CUSTOM_TAB];
  }, [hiddenDefaults]);

  // Read ?status= after mount to avoid SSR/client hydration mismatch.
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const q = new URLSearchParams(window.location.search).get("status");
        if (q === "history" || q === "custom") setStatus(q);
        else if (q && (DEFAULT_LIST_STATUSES as readonly string[]).includes(q)) {
          setStatus(q);
        }
      } catch {
        /* ignore */
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadCategories = useCallback(async () => {
    const res = await fetch("/api/categories");
    if (res.status === 401) {
      setError("auth");
      return;
    }
    const data = await res.json();
    setCategories(data.categories || []);
  }, []);

  useEffect(() => {
    void fetch("/api/list-preferences")
      .then(async (res) => {
        if (res.status === 401) {
          setError("auth");
          setPrefsReady(true);
          return;
        }
        const data = await res.json();
        const hidden = (data.hiddenDefaultLists || []) as DefaultListStatus[];
        setHiddenDefaults(hidden);
        setPrefsReady(true);
      })
      .catch(() => {
        setPrefsReady(true);
      });
  }, []);

  if (
    prefsReady &&
    status !== "custom" &&
    status !== "history" &&
    hiddenDefaults.includes(status as DefaultListStatus)
  ) {
    const first =
      DEFAULT_LIST_STATUSES.find((id) => !hiddenDefaults.includes(id)) || HISTORY_TAB.id;
    setStatus(first);
  }

  useEffect(() => {
    if (!prefsReady) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (status === "custom") {
        void loadCategories();
        return;
      }
      if (status === "history") {
        void fetch("/api/progress", { cache: "no-store" })
          .then(async (res) => {
            if (res.status === 401) {
              setError("auth");
              setHistoryItems([]);
              return;
            }
            const data = await res.json();
            setHistoryItems((data.items || []) as HistoryItem[]);
            // /api/progress returns [] for guests (200) — don't clear an auth gate
            // already set by list-preferences / lists.
            setError((prev) => (prev === "auth" ? "auth" : null));
          })
          .catch(() => setError((prev) => (prev === "auth" ? "auth" : "load")));
        return;
      }
      if (
        status !== "custom" &&
        hiddenDefaults.includes(status as DefaultListStatus)
      ) {
        return;
      }
      void fetch(`/api/lists?status=${status}`)
        .then(async (res) => {
          if (res.status === 401) {
            setError("auth");
            setItems([]);
            return;
          }
          const data = await res.json();
          setItems(data.items || []);
          setError(null);
        })
        .catch(() => setError("load"));
    });
    return () => {
      cancelled = true;
    };
  }, [status, loadCategories, prefsReady, hiddenDefaults]);

  useEffect(() => {
    if (!activeCat) return;
    let cancelled = false;
    void fetch(`/api/categories?id=${activeCat}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setCatItems(data.items || []);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCat]);

  const displayCatItems = useMemo(
    () => (activeCat ? catItems : []),
    [activeCat, catItems],
  );

  const visibleItems = useMemo(() => {
    if (status !== "completed") return items;
    return groupCompletedFranchises(items);
  }, [items, status]);

  const totalPages = useMemo(() => {
    const count =
      status === "custom"
        ? displayCatItems.length
        : status === "history"
          ? historyItems.length
          : visibleItems.length;
    return Math.max(1, Math.ceil(count / PAGE_SIZE));
  }, [status, displayCatItems.length, historyItems.length, visibleItems.length]);

  const safePage = Math.min(page, totalPages);

  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return visibleItems.slice(start, start + PAGE_SIZE);
  }, [visibleItems, safePage]);

  const pagedHistory = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return historyItems.slice(start, start + PAGE_SIZE);
  }, [historyItems, safePage]);

  const pagedCatItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return displayCatItems.slice(start, start + PAGE_SIZE);
  }, [displayCatItems, safePage]);

  const allTabShikiIds = useMemo(
    () => items.map((x) => x.shikimoriId),
    [items],
  );

  const effectiveBulkTarget =
    DEFAULT_LIST_STATUSES.includes(status as DefaultListStatus) &&
    bulkTarget === status
      ? (DEFAULT_LIST_STATUSES.find((s) => s !== status) ?? bulkTarget)
      : bulkTarget;
  async function toggleNotify(item: ListItem) {
    if (busyId) return;
    setBusyId(item.id);
    const next = item.episodeNotifications === false;
    try {
      const res = await fetch("/api/lists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shikimoriId: item.shikimoriId,
          episodeNotifications: next,
        }),
      });
      if (!res.ok) return;
      setItems((prev) =>
        prev.map((x) =>
          x.id === item.id ? { ...x, episodeNotifications: next } : x,
        ),
      );
    } finally {
      setBusyId(null);
    }
  }

  async function bulkNotify(enabled: boolean) {
    if (busyId || status === "custom" || status === "history") return;
    if (!DEFAULT_LIST_STATUSES.includes(status as DefaultListStatus)) return;
    setBusyId("__bulk_notify__");
    try {
      const res = await fetch("/api/lists/notify-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          episodeNotifications: enabled,
        }),
      });
      if (!res.ok) return;
      setItems((prev) =>
        prev.map((x) =>
          x.status === status ? { ...x, episodeNotifications: enabled } : x,
        ),
      );
    } finally {
      setBusyId(null);
    }
  }

  const canMassEdit =
    managing &&
    error !== "auth" &&
    status !== "custom" &&
    status !== "history" &&
    DEFAULT_LIST_STATUSES.includes(status as DefaultListStatus);

  function toggleSelectIds(ids: number[]) {
    setSelectedIds((prev) => {
      const set = new Set(prev);
      const allOn = ids.every((id) => set.has(id));
      if (allOn) {
        for (const id of ids) set.delete(id);
      } else {
        for (const id of ids) set.add(id);
      }
      return [...set];
    });
  }

  function selectAllTab() {
    setSelectedIds(allTabShikiIds);
  }

  function clearSelection() {
    setSelectedIds([]);
  }

  async function bulkEdit(action: "setStatus" | "delete", scope: "selected" | "tab") {
    if (busyId || !canMassEdit) return;
    const fromStatus = status as DefaultListStatus;
    if (scope === "selected" && !selectedIds.length) return;
    if (action === "setStatus" && effectiveBulkTarget === fromStatus) return;

    setBusyId("__bulk_edit__");
    try {
      const body =
        action === "setStatus"
          ? scope === "selected"
            ? {
                action: "setStatus" as const,
                toStatus: effectiveBulkTarget,
                shikimoriIds: selectedIds,
              }
            : {
                action: "setStatus" as const,
                toStatus: effectiveBulkTarget,
                fromStatus,
              }
          : scope === "selected"
            ? {
                action: "delete" as const,
                shikimoriIds: selectedIds,
              }
            : {
                action: "delete" as const,
                fromStatus,
              };

      const res = await fetch("/api/lists/bulk-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) return;

      if (action === "delete") {
        const removeSet =
          scope === "tab" ? new Set(allTabShikiIds) : new Set(selectedIds);
        setItems((prev) => prev.filter((x) => !removeSet.has(x.shikimoriId)));
        setSelectedIds([]);
        return;
      }

      const moveSet =
        scope === "tab" ? new Set(allTabShikiIds) : new Set(selectedIds);
      setItems((prev) =>
        prev.filter((x) => !moveSet.has(x.shikimoriId)),
      );
      setSelectedIds([]);
    } finally {
      setBusyId(null);
    }
  }

  async function removeDefault(item: ListItem & { memberIds?: string[] }) {
    if (busyId) return;
    setBusyId(item.id);
    const members =
      item.memberIds && item.memberIds.length > 1
        ? items.filter((x) => item.memberIds!.includes(x.id))
        : [item];
    try {
      for (const member of members) {
        const res = await fetch(`/api/lists?shikimoriId=${member.shikimoriId}`, {
          method: "DELETE",
        });
        if (!res.ok) return;
      }
      const removed = new Set(members.map((x) => x.id));
      setItems((prev) => prev.filter((x) => !removed.has(x.id)));
    } finally {
      setBusyId(null);
    }
  }

  async function removeCustom(item: CatItem) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/categories?itemId=${item.id}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setCatItems((prev) => prev.filter((x) => x.id !== item.id));
      void loadCategories();
    } finally {
      setBusyId(null);
    }
  }

  async function removeHistory(item: HistoryItem) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/progress?shikimoriId=${item.shikimoriId}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setHistoryItems((prev) => prev.filter((x) => x.id !== item.id));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page-wrap py-8 md:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-title !text-3xl md:!text-4xl">
            <span className="section-bar" />
            Мой список
          </h1>
          <p className="section-sub">Статусы, история просмотров и свои списки</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {error !== "auth" && status !== "history" ? <ListExportButtons compact /> : null}
          {error !== "auth" ? (
            <button
              type="button"
              className={`btn text-sm !rounded-xl ${
                managing ? "btn-primary" : "btn-ghost"
              }`}
              aria-pressed={managing}
              onClick={() => {
                setManaging((v) => !v);
                setSelectedIds([]);
              }}
            >
              {managing ? "Готово" : "Управление тайтлами"}
            </button>
          ) : null}
          <Link href="/settings?tab=lists" className="btn btn-ghost !rounded-xl text-sm">
            Управление списками
          </Link>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setStatus(tab.id);
              setActiveCat(null);
              setManaging(false);
              try {
                const url = new URL(window.location.href);
                if (tab.id === "watching") url.searchParams.delete("status");
                else url.searchParams.set("status", tab.id);
                window.history.replaceState({}, "", url.pathname + url.search);
              } catch {
                /* ignore */
              }
            }}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${
              status === tab.id
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--card-border)] text-[var(--muted)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {managing && error !== "auth" ? (
        <div className="mb-4 space-y-3">
          <p className="text-sm text-[var(--muted)]">
            Выбери тайтлы галочками для массового переноса или удаления. «Убрать» — один тайтл.
            Колокольчик — уведомления о новых сериях.
          </p>
          {canMassEdit ? (
            <div className="space-y-2 rounded-xl border border-[var(--card-border)] bg-[var(--background-second)]/40 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl text-sm"
                  disabled={!items.length || busyId === "__bulk_edit__"}
                  onClick={selectAllTab}
                >
                  Выбрать все ({items.length})
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl text-sm"
                  disabled={!selectedIds.length || busyId === "__bulk_edit__"}
                  onClick={clearSelection}
                >
                  Снять выбор
                </button>
                <span className="text-xs text-[var(--muted)]">
                  Выбрано: {selectedIds.length}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
                  Перенести в
                  <select
                    className="rounded-lg border border-[var(--card-border)] bg-[var(--background)] px-2 py-1.5 text-sm text-[var(--foreground)]"
                    value={effectiveBulkTarget}
                    onChange={(e) =>
                      setBulkTarget(e.target.value as DefaultListStatus)
                    }
                    disabled={busyId === "__bulk_edit__"}
                  >
                    {DEFAULT_LIST_STATUSES.filter((s) => s !== status).map((s) => (
                      <option key={s} value={s}>
                        {DEFAULT_LIST_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-primary !rounded-xl text-sm"
                  disabled={
                    !selectedIds.length ||
                    busyId === "__bulk_edit__" ||
                    effectiveBulkTarget === status
                  }
                  onClick={() => void bulkEdit("setStatus", "selected")}
                >
                  Перенести выбранные
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl text-sm"
                  disabled={
                    !items.length ||
                    busyId === "__bulk_edit__" ||
                    effectiveBulkTarget === status
                  }
                  onClick={() => void bulkEdit("setStatus", "tab")}
                >
                  Перенести всю вкладку
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl text-sm text-red-400 hover:text-red-300"
                  disabled={!selectedIds.length || busyId === "__bulk_edit__"}
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Удалить выбранные тайтлы (${selectedIds.length}) из списка?`,
                      )
                    ) {
                      return;
                    }
                    void bulkEdit("delete", "selected");
                  }}
                >
                  Удалить выбранные
                </button>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-[var(--card-border)] pt-2">
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl text-sm"
                  disabled={busyId === "__bulk_notify__"}
                  onClick={() => void bulkNotify(true)}
                >
                  Вкл. уведомления для вкладки
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !rounded-xl text-sm"
                  disabled={busyId === "__bulk_notify__"}
                  onClick={() => void bulkNotify(false)}
                >
                  Выкл. уведомления для вкладки
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {error === "auth" ? (
        <div className="card-panel p-6 text-sm text-[var(--muted)]">
          Нужен вход.{" "}
          <Link href="/login" className="text-[var(--accent)] hover:underline">
            Войти
          </Link>
        </div>
      ) : status === "history" ? (
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Недавние тайтлы из прогресса просмотра (episode progress).
            {managing ? " Нажми «Убрать», чтобы очистить прогресс по тайтлу." : ""}
          </p>
          {historyItems.length ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pagedHistory.map((item) => (
                  <div
                    key={item.id}
                    className="card-panel relative flex gap-3 p-3 transition hover:border-[var(--accent)]/40"
                  >
                    <Link
                      href={`/watch/${item.slug}/${item.episode}`}
                      className="flex min-w-0 flex-1 gap-3"
                      tabIndex={managing ? -1 : undefined}
                      onClick={managing ? (e) => e.preventDefault() : undefined}
                    >
                      <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--background-second)]">
                        {item.poster ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={posterSrc(item.poster)}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <p className="line-clamp-2 font-semibold">{item.title}</p>
                        <p className="mt-1 text-sm text-[var(--accent)]">
                          Эпизод {item.episode}
                        </p>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {formatHistoryWhen(item.updatedAt)}
                        </p>
                      </div>
                    </Link>
                    {managing ? (
                      <button
                        type="button"
                        className="shrink-0 self-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--muted)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-50"
                        disabled={busyId === item.id}
                        onClick={() => void removeHistory(item)}
                      >
                        Убрать
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
              <ListPagination page={safePage} totalPages={totalPages} onPage={setPage} />
            </>
          ) : (
            <p className="text-[var(--muted)]">
              Пока пусто — начни смотреть, и история появится здесь.
            </p>
          )}
        </div>
      ) : status === "custom" ? (
        <div className="space-y-6">
          {categories.length ? (
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCat(cat.id)}
                  className={`rounded-full border px-3 py-1.5 text-sm ${
                    activeCat === cat.id
                      ? "border-[var(--accent)] text-[var(--accent)]"
                      : "border-[var(--card-border)] text-[var(--muted)]"
                  }`}
                >
                  {cat.name}
                  <span className="ml-1 opacity-60">({cat.itemCount})</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[var(--muted)]">
              Нет своих списков.{" "}
              <Link href="/settings?tab=lists" className="text-[var(--accent)] hover:underline">
                Создать в кабинете
              </Link>
            </p>
          )}

          {activeCat ? (
            displayCatItems.length ? (
              <>
                <AnimeGrid
                  items={pagedCatItems.map((i) => ({
                    id: i.id,
                    slug: i.slug,
                    title: i.title,
                    poster: i.poster,
                    meta: null,
                  }))}
                  managing={managing}
                  busyId={busyId}
                  onRemove={(id) => {
                    const item = displayCatItems.find((x) => x.id === id);
                    if (item) void removeCustom(item);
                  }}
                />
                <ListPagination page={safePage} totalPages={totalPages} onPage={setPage} />
              </>
            ) : (
              <p className="text-[var(--muted)]">Список пуст.</p>
            )
          ) : categories.length ? (
            <p className="text-sm text-[var(--muted)]">Выбери список выше.</p>
          ) : null}
        </div>
      ) : items.length ? (
        <>
          <AnimeGrid
            items={pagedItems.map((item) => {
              const groupedIds = (item as { memberIds?: string[] }).memberIds;
              const members =
                Array.isArray(groupedIds) && groupedIds.length > 1
                  ? items.filter((x) => groupedIds.includes(x.id))
                  : [item];
              const memberShikiIds = members.map((m) => m.shikimoriId);
              const selected =
                memberShikiIds.length > 0 &&
                memberShikiIds.every((id) => selectedIds.includes(id));
              return {
                id: item.id,
                slug: item.slug,
                title: item.title,
                poster: item.poster,
                shikimoriId: item.shikimoriId,
                selectIds: memberShikiIds,
                selected,
                notify: item.episodeNotifications !== false,
                showNotify:
                  status === "watching" ||
                  status === "planned" ||
                  status === "rewatching",
                meta: [
                  (() => {
                    const n =
                      "groupedCount" in item && typeof item.groupedCount === "number"
                        ? item.groupedCount
                        : 1;
                    return n > 1 ? `${n} сезона` : null;
                  })() ??
                    (item.episodesWatched > 0 ? `эп ${item.episodesWatched}` : null),
                  item.score ? `★ ${item.score}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || null,
              };
            })}
            managing={managing}
            busyId={busyId}
            onRemove={(id) => {
              const item = visibleItems.find((x) => x.id === id);
              if (item) void removeDefault(item);
            }}
            onToggleNotify={(id) => {
              const item = items.find((x) => x.id === id);
              if (item) void toggleNotify(item);
            }}
            onToggleSelect={(ids) => toggleSelectIds(ids)}
          />
          <ListPagination page={safePage} totalPages={totalPages} onPage={setPage} />
        </>
      ) : (
        <p className="text-[var(--muted)]">Список пуст.</p>
      )}
    </div>
  );
}

function ListPagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  const go = (p: number) => {
    onPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="mt-8 flex items-center justify-center gap-3">
      {page > 1 ? (
        <button
          type="button"
          className="btn btn-ghost text-sm font-bold"
          onClick={() => go(page - 1)}
        >
          ← Назад
        </button>
      ) : null}
      <span className="text-sm font-semibold text-white/40">
        стр. {page} / {totalPages}
      </span>
      {page < totalPages ? (
        <button
          type="button"
          className="btn btn-ghost text-sm font-bold"
          onClick={() => go(page + 1)}
        >
          Дальше →
        </button>
      ) : null}
    </div>
  );
}

function AnimeGrid({
  items,
  managing = false,
  busyId = null,
  onRemove,
  onToggleNotify,
  onToggleSelect,
}: {
  items: Array<{
    id: string;
    slug: string;
    title: string;
    poster: string | null;
    shikimoriId?: number;
    selectIds?: number[];
    selected?: boolean;
    notify?: boolean;
    showNotify?: boolean;
    meta: string | null;
  }>;
  managing?: boolean;
  busyId?: string | null;
  onRemove?: (id: string) => void;
  onToggleNotify?: (id: string) => void;
  onToggleSelect?: (ids: number[]) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.id}
          className={`card-panel relative flex gap-3 p-3 transition hover:border-[var(--accent)]/40 ${
            item.selected ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]/30" : ""
          }`}
        >
          {managing && item.selectIds?.length && onToggleSelect ? (
            <label className="flex shrink-0 items-start pt-1">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent)]"
                checked={Boolean(item.selected)}
                disabled={busyId === "__bulk_edit__"}
                onChange={() => onToggleSelect(item.selectIds!)}
                aria-label={`Выбрать ${item.title}`}
              />
            </label>
          ) : null}
          <Link
            href={`/anime/${item.slug}`}
            className="flex min-w-0 flex-1 gap-3"
            tabIndex={managing ? -1 : undefined}
            onClick={managing ? (e) => e.preventDefault() : undefined}
          >
            <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-[var(--background-second)]">
              {item.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={posterSrc(item.poster)}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="line-clamp-2 font-semibold">{item.title}</p>
              {item.meta ? (
                <p className="mt-1 text-sm text-[var(--muted)]">{item.meta}</p>
              ) : null}
            </div>
          </Link>
          <div className="flex shrink-0 flex-col items-end justify-center gap-1.5">
            {item.showNotify ? (
              <button
                type="button"
                title={
                  item.notify
                    ? "Уведомления включены — нажми, чтобы выключить"
                    : "Уведомления выключены — нажми, чтобы включить"
                }
                className={`rounded-lg p-1.5 transition disabled:opacity-50 ${
                  item.notify
                    ? "text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                    : "text-[var(--muted)] hover:bg-white/[.06]"
                }`}
                disabled={busyId === item.id}
                onClick={() => onToggleNotify?.(item.id)}
              >
                <BellMini on={item.notify !== false} />
              </button>
            ) : null}
            {managing ? (
              <button
                type="button"
                className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--muted)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-50"
                disabled={busyId === item.id}
                onClick={() => onRemove?.(item.id)}
              >
                Убрать
              </button>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function BellMini({ on }: { on: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 9a6 6 0 1112 0c0 3.5 1.5 5 2 6H4c.5-1 2-2.5 2-6z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        opacity={on ? 1 : 0.45}
      />
      <path
        d="M10 19a2 2 0 004 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        opacity={on ? 1 : 0.45}
      />
      {!on ? (
        <path
          d="M4 4l16 16"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      ) : null}
    </svg>
  );
}
