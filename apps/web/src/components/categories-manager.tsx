"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ConfirmDialog, PromptDialog } from "@/components/site-dialog";
import {
  DEFAULT_LIST_LABELS,
  DEFAULT_LIST_STATUSES,
  type DefaultListStatus,
} from "@/lib/lists/defaults";

type Category = {
  id: string;
  name: string;
  slug: string;
  isPublic: boolean;
  itemCount: number;
};

type Item = {
  id: string;
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
};

type DefaultPref = {
  id: DefaultListStatus;
  label: string;
  hidden: boolean;
};

type ManagerProps = {
  /** Which blocks to render. Default: both. */
  showDefaults?: boolean;
  showCategories?: boolean;
  /** Hide local h2s when a parent SectionHead is used. */
  hideTitles?: boolean;
};

export function CategoriesManager({
  showDefaults = true,
  showCategories = true,
  hideTitles = false,
}: ManagerProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [defaults, setDefaults] = useState<DefaultPref[]>(
    DEFAULT_LIST_STATUSES.map((id) => ({
      id,
      label: DEFAULT_LIST_LABELS[id],
      hidden: false,
    })),
  );
  const [name, setName] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renameTarget, setRenameTarget] = useState<Category | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Category | null>(null);

  const load = useCallback(async () => {
    const [catRes, prefRes] = await Promise.all([
      fetch("/api/categories"),
      fetch("/api/list-preferences"),
    ]);
    if (!catRes.ok || !prefRes.ok) {
      setError("Не удалось загрузить списки");
      return;
    }
    const catData = await catRes.json();
    const prefData = await prefRes.json();
    setCategories(catData.categories || []);
    if (Array.isArray(prefData.defaults)) setDefaults(prefData.defaults);
    setError(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    void fetch(`/api/categories?id=${selected}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setItems(data.items || []);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const visibleItems = selected ? items : [];

  async function createCategory() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), isPublic }),
      });
      if (!res.ok) {
        setError("Не удалось создать");
        return;
      }
      setName("");
      setIsPublic(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function togglePublic(cat: Category) {
    await fetch("/api/categories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cat.id, isPublic: !cat.isPublic }),
    });
    await load();
  }

  async function rename(cat: Category, nextName: string) {
    const next = nextName.trim();
    if (!next) return;
    await fetch("/api/categories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cat.id, name: next }),
    });
    setRenameTarget(null);
    await load();
  }

  async function remove(cat: Category) {
    await fetch(`/api/categories?id=${cat.id}`, { method: "DELETE" });
    if (selected === cat.id) setSelected(null);
    setRemoveTarget(null);
    await load();
  }

  async function removeItem(itemId: string) {
    await fetch(`/api/categories?itemId=${itemId}`, { method: "DELETE" });
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    await load();
  }

  async function hideDefault(id: DefaultListStatus) {
    setBusy(true);
    try {
      const res = await fetch("/api/list-preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hide: id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          data.error === "keep_one_default"
            ? "Оставь хотя бы один стандартный список"
            : "Не удалось скрыть",
        );
        return;
      }
      if (Array.isArray(data.defaults)) setDefaults(data.defaults);
      setError(null);
    } finally {
      setBusy(false);
    }
  }

  async function showDefault(id: DefaultListStatus) {
    setBusy(true);
    try {
      const res = await fetch("/api/list-preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ show: id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError("Не удалось восстановить");
        return;
      }
      if (Array.isArray(data.defaults)) setDefaults(data.defaults);
      setError(null);
    } finally {
      setBusy(false);
    }
  }

  async function restoreAllDefaults() {
    setBusy(true);
    try {
      const res = await fetch("/api/list-preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restoreDefaults: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError("Не удалось восстановить");
        return;
      }
      if (Array.isArray(data.defaults)) setDefaults(data.defaults);
      setError(null);
    } finally {
      setBusy(false);
    }
  }

  const anyHidden = defaults.some((d) => d.hidden);
  const both = showDefaults && showCategories;

  return (
    <section className={hideTitles ? "space-y-5" : "space-y-8"}>
      <PromptDialog
        open={Boolean(renameTarget)}
        title="Переименовать категорию"
        defaultValue={renameTarget?.name || ""}
        confirmLabel="Сохранить"
        onCancel={() => setRenameTarget(null)}
        onConfirm={(value) => {
          if (renameTarget) void rename(renameTarget, value);
        }}
      />
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Удалить категорию?"
        message={removeTarget ? `Удалить «${removeTarget.name}»?` : ""}
        confirmLabel="Удалить"
        danger
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => {
          if (removeTarget) void remove(removeTarget);
        }}
      />
      {showDefaults ? (
      <div className="space-y-5">
        <div
          className={`flex flex-wrap items-end gap-3 ${
            hideTitles ? "justify-end" : "justify-between"
          }`}
        >
          {!hideTitles ? (
            <div>
              <h2 className="font-logo text-2xl font-extrabold tracking-tight">Стандартные списки</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Скрыть вкладки в «Мой список». Аниме в списках и «В список» на странице тайтла
                остаются — только навигация.
              </p>
            </div>
          ) : null}
          {anyHidden ? (
            <button
              type="button"
              className="btn btn-ghost !rounded-xl text-sm"
              disabled={busy}
              onClick={() => void restoreAllDefaults()}
            >
              Восстановить все
            </button>
          ) : null}
        </div>

        <ul className="space-y-2">
          {defaults.map((d) => (
            <li
              key={d.id}
              className={`flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2.5 ${
                d.hidden
                  ? "border-[var(--card-border)] bg-[#ffffff02] opacity-70"
                  : "border-[var(--card-border)] bg-[#ffffff04]"
              }`}
            >
              <div className="min-w-0 flex-1">
                <span className="font-semibold">{d.label}</span>
                <span className="ml-2 text-xs text-[var(--muted)]">
                  {d.hidden ? "скрыт в списке" : "стандартный"}
                </span>
              </div>
              {d.hidden ? (
                <button
                  type="button"
                  className="btn btn-ghost !px-2 !py-1 text-xs"
                  disabled={busy}
                  onClick={() => void showDefault(d.id)}
                >
                  Показать
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-ghost !px-2 !py-1 text-xs text-[var(--danger)]"
                  disabled={busy}
                  onClick={() => void hideDefault(d.id)}
                >
                  Скрыть
                </button>
              )}
            </li>
          ))}
        </ul>

        {error && !showCategories ? (
          <p className="text-sm text-[var(--danger)]">{error}</p>
        ) : null}
      </div>
      ) : null}

      {both ? <div className="h-px bg-white/[.06]" /> : null}

      {showCategories ? (
      <div className="space-y-5">
        {!hideTitles ? (
          <div>
            <h2 className="font-logo text-2xl font-extrabold tracking-tight">Мои списки</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Свои подборки аниме. Публичные видны на профиле.
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 space-y-2 text-sm">
            <span className="text-[var(--muted)]">Название</span>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={64}
              placeholder="Например: Иссекай"
            />
          </label>
          <label className="flex items-center gap-2 pb-2.5 text-sm text-[var(--muted)]">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Публичная
          </label>
          <button
            type="button"
            className="btn btn-primary !rounded-xl !px-4 !py-2.5 text-sm"
            disabled={busy || !name.trim()}
            onClick={() => void createCategory()}
          >
            Создать
          </button>
        </div>

        {categories.length ? (
          <ul className="space-y-2">
            {categories.map((cat) => (
              <li
                key={cat.id}
                className={`flex flex-wrap items-center gap-2 rounded-2xl border px-3 py-2.5 ${
                  selected === cat.id
                    ? "border-[var(--accent)]/50 bg-[var(--accent-soft)]"
                    : "border-[var(--card-border)] bg-[#ffffff04]"
                }`}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => setSelected(selected === cat.id ? null : cat.id)}
                >
                  <span className="font-semibold">{cat.name}</span>
                  <span className="ml-2 text-xs text-[var(--muted)]">
                    {cat.itemCount} · {cat.isPublic ? "публичная" : "приватная"}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !px-2 !py-1 text-xs"
                  onClick={() => void togglePublic(cat)}
                >
                  {cat.isPublic ? "Скрыть" : "В публичные"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !px-2 !py-1 text-xs"
                  onClick={() => setRenameTarget(cat)}
                >
                  Переименовать
                </button>
                <button
                  type="button"
                  className="btn btn-ghost !px-2 !py-1 text-xs text-[var(--danger)]"
                  onClick={() => setRemoveTarget(cat)}
                >
                  Удалить
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--muted)]">Пока нет своих списков — создай первый.</p>
        )}

        {selected && visibleItems.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {visibleItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--card-border)] bg-[#ffffff04] p-2"
              >
                <div className="h-14 w-10 overflow-hidden rounded-md bg-[var(--background-second)]">
                  {item.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.poster} alt="" className="h-full w-full object-cover" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/anime/${item.slug}`}
                    className="line-clamp-2 text-sm font-semibold hover:text-[var(--accent)]"
                  >
                    {item.title}
                  </Link>
                </div>
                <button
                  type="button"
                  className="text-xs text-[var(--muted)] hover:text-[var(--danger)]"
                  onClick={() => void removeItem(item.id)}
                >
                  Убрать
                </button>
              </div>
            ))}
          </div>
        ) : selected ? (
          <p className="text-sm text-[var(--muted)]">
            Пусто. Добавляй аниме со страницы тайтла или из списка.
          </p>
        ) : null}

        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </div>
      ) : null}
    </section>
  );
}
