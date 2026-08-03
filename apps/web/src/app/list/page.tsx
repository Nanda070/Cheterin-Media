"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ListExportButtons } from "@/components/list-export-buttons";
import {
  DEFAULT_LIST_LABELS,
  DEFAULT_LIST_STATUSES,
  type DefaultListStatus,
} from "@/lib/lists/defaults";

type ListItem = {
  id: string;
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
  status: string;
  episodesWatched: number;
  score: number | null;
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

export default function ListPage() {
  const [hiddenDefaults, setHiddenDefaults] = useState<DefaultListStatus[]>([]);
  const [prefsReady, setPrefsReady] = useState(false);
  const [status, setStatus] = useState<string>("watching");
  const [items, setItems] = useState<ListItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [catItems, setCatItems] = useState<CatItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const tabs = useMemo(() => {
    const hidden = new Set(hiddenDefaults);
    const defaults = DEFAULT_LIST_STATUSES.filter((id) => !hidden.has(id)).map((id) => ({
      id,
      label: DEFAULT_LIST_LABELS[id],
    }));
    return [...defaults, CUSTOM_TAB];
  }, [hiddenDefaults]);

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

  useEffect(() => {
    if (!prefsReady) return;
    const hidden = new Set(hiddenDefaults);
    if (status !== "custom" && hidden.has(status as DefaultListStatus)) {
      const first =
        DEFAULT_LIST_STATUSES.find((id) => !hidden.has(id)) || CUSTOM_TAB.id;
      setStatus(first);
    }
  }, [prefsReady, hiddenDefaults, status]);

  useEffect(() => {
    if (!prefsReady) return;
    if (status === "custom") {
      void loadCategories();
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
  }, [status, loadCategories, prefsReady, hiddenDefaults]);

  useEffect(() => {
    if (!activeCat) {
      setCatItems([]);
      return;
    }
    void fetch(`/api/categories?id=${activeCat}`)
      .then((r) => r.json())
      .then((data) => setCatItems(data.items || []));
  }, [activeCat]);

  return (
    <div className="page-wrap py-8 md:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="section-title !text-3xl md:!text-4xl">
            <span className="section-bar" />
            Мой список
          </h1>
          <p className="section-sub">Статусы и свои списки в одном месте</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {error !== "auth" ? <ListExportButtons compact /> : null}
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

      {error === "auth" ? (
        <div className="card-panel p-6 text-sm text-[var(--muted)]">
          Нужен вход.{" "}
          <Link href="/login" className="text-[var(--accent)] hover:underline">
            Войти
          </Link>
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
            catItems.length ? (
              <AnimeGrid
                items={catItems.map((i) => ({
                  id: i.id,
                  slug: i.slug,
                  title: i.title,
                  poster: i.poster,
                  meta: null,
                }))}
              />
            ) : (
              <p className="text-[var(--muted)]">Список пуст.</p>
            )
          ) : categories.length ? (
            <p className="text-sm text-[var(--muted)]">Выбери список выше.</p>
          ) : null}
        </div>
      ) : items.length ? (
        <AnimeGrid
          items={items.map((item) => ({
            id: item.id,
            slug: item.slug,
            title: item.title,
            poster: item.poster,
            meta: `эп ${item.episodesWatched}${item.score ? ` · ★ ${item.score}` : ""}`,
          }))}
        />
      ) : (
        <p className="text-[var(--muted)]">Список пуст.</p>
      )}
    </div>
  );
}

function AnimeGrid({
  items,
}: {
  items: Array<{ id: string; slug: string; title: string; poster: string | null; meta: string | null }>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <Link
          key={item.id}
          href={`/anime/${item.slug}`}
          className="card-panel flex gap-3 p-3 transition hover:border-[var(--accent)]/40"
        >
          <div className="h-24 w-16 overflow-hidden rounded-lg bg-[var(--background-second)]">
            {item.poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.poster} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
          <div>
            <p className="font-semibold">{item.title}</p>
            {item.meta ? <p className="mt-1 text-sm text-[var(--muted)]">{item.meta}</p> : null}
          </div>
        </Link>
      ))}
    </div>
  );
}
