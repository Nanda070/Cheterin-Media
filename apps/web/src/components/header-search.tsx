"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  clearSearchHistory,
  getSearchHistory,
  pushSearchHistory,
  removeSearchHistoryItem,
} from "@/lib/search/history";
import { readFranchiseCollapseClient } from "@/lib/search/franchise-pref";
import type { SearchSuggestion } from "@/lib/search/rank";

import { posterSrc } from "@/lib/media";
type HeaderSearchProps = {
  compact?: boolean;
};

const DEBOUNCE_MS = 180;
const MIN_QUERY = 2;

export function HeaderSearch({ compact = false }: HeaderSearchProps) {
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const trimmed = query.trim();
  const liveMode = trimmed.length >= MIN_QUERY;

  const refresh = useCallback(() => {
    setHistory(getSearchHistory());
  }, []);

  useEffect(() => {
    const cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) refresh();
    });
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const filteredHistory = useMemo(() => {
    const q = trimmed.toLowerCase();
    if (!q) return history;
    return history.filter((item) => item.toLowerCase().includes(q));
  }, [history, trimmed]);

  // Live suggestions when typing (≥2 chars)
  useEffect(() => {
    if (!liveMode) {
      abortRef.current?.abort();
      return;
    }

    const handle = window.setTimeout(() => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setLoading(true);
      const franchise = readFranchiseCollapseClient() ? "collapse" : "flat";
      void fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}&limit=8&franchise=${franchise}`,
        { signal: ac.signal, cache: "no-store" },
      )
        .then(async (res) => {
          if (!res.ok) throw new Error("search failed");
          const data = (await res.json()) as { results?: SearchSuggestion[] };
          setSuggestions(Array.isArray(data.results) ? data.results : []);
          setActiveIndex(-1);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setSuggestions([]);
        })
        .finally(() => {
          if (!ac.signal.aborted) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(handle);
      abortRef.current?.abort();
    };
  }, [liveMode, trimmed]);

  const historyItems = !liveMode ? filteredHistory : [];
  const suggestionItems = liveMode ? suggestions : [];
  const showHistory = open && !liveMode && historyItems.length > 0;
  const showSuggestions =
    open && liveMode && (suggestionItems.length > 0 || loading);
  const showDropdown = showHistory || showSuggestions;

  const optionCount = liveMode ? suggestionItems.length : historyItems.length;

  const goSearch = useCallback(
    (raw: string) => {
      const q = raw.trim();
      if (!q) return;
      pushSearchHistory(q);
      refresh();
      setQuery(q);
      setOpen(false);
      router.push(`/search?q=${encodeURIComponent(q)}`);
    },
    [refresh, router],
  );

  const goAnime = useCallback(
    (item: SearchSuggestion) => {
      pushSearchHistory(trimmed || item.title);
      refresh();
      setOpen(false);
      router.push(`/anime/${item.slug}`);
    },
    [refresh, router, trimmed],
  );

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (liveMode && activeIndex >= 0 && suggestionItems[activeIndex]) {
      goAnime(suggestionItems[activeIndex]!);
      return;
    }
    if (!liveMode && activeIndex >= 0 && historyItems[activeIndex]) {
      goSearch(historyItems[activeIndex]!);
      return;
    }
    goSearch(query);
  };

  const onRemove = (item: string, event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    removeSearchHistoryItem(item);
    void fetch(`/api/search/history?q=${encodeURIComponent(item)}`, {
      method: "DELETE",
    }).catch(() => undefined);
    refresh();
  };

  const onClearAll = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    clearSearchHistory();
    setHistory([]);
    void fetch("/api/search/history", { method: "DELETE" }).catch(() => undefined);
    refresh();
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      (event.target as HTMLInputElement).blur();
      return;
    }

    if (!showDropdown || optionCount === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((i) => (i + 1) % optionCount);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((i) => (i <= 0 ? optionCount - 1 : i - 1));
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      if (liveMode) {
        const item = suggestionItems[activeIndex];
        if (item) goAnime(item);
      } else {
        const item = historyItems[activeIndex];
        if (item) goSearch(item);
      }
    }
  };

  return (
    <div ref={rootRef} className="relative min-w-0 w-full flex-1 md:max-w-[480px]">
      <form action="/search" method="get" onSubmit={onSubmit} className="min-w-0 w-full">
        <label className={`search-pill${compact ? " search-pill-compact" : ""}`}>
          <SearchIcon />
          <input
            name="anime-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(-1);
              setOpen(true);
            }}
            onFocus={() => {
              refresh();
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            placeholder={compact ? "Поиск…" : "Поиск аниме…"}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 ? `${listId}-opt-${activeIndex}` : undefined
            }
          />
          <input type="hidden" name="q" value={query} />
        </label>
      </form>

      {showHistory ? (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-[900] overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[#121212] shadow-[0_16px_40px_rgba(0,0,0,.55)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-white/[.06] px-3.5 py-2">
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
              Недавние
            </span>
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs text-[var(--muted)] transition hover:text-[var(--foreground)]"
            >
              Очистить
            </button>
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {historyItems.map((item, index) => (
              <li key={item} role="option" aria-selected={activeIndex === index} className="group flex items-center">
                <button
                  type="button"
                  id={`${listId}-opt-${index}`}
                  className={`flex min-w-0 flex-1 items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition ${
                    activeIndex === index
                      ? "bg-white/[.08] text-[var(--foreground)]"
                      : "text-[var(--muted-2)] hover:bg-white/[.05] hover:text-[var(--foreground)]"
                  }`}
                  onClick={() => goSearch(item)}
                  onMouseEnter={() => setActiveIndex(index)}
                >
                  <HistoryIcon />
                  <span className="truncate">{item}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Удалить «${item}»`}
                  onClick={(e) => onRemove(item, e)}
                  className="mr-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--muted)] opacity-70 transition hover:bg-white/[.08] hover:text-[var(--foreground)] hover:opacity-100 group-hover:opacity-100"
                >
                  <CloseIcon />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showSuggestions ? (
        <div
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-[900] overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[#121212] shadow-[0_16px_40px_rgba(0,0,0,.55)]"
        >
          {loading && suggestionItems.length === 0 ? (
            <div className="px-3.5 py-3 text-sm text-[var(--muted)]">Ищем…</div>
          ) : (
            <ul className="max-h-[min(70vh,28rem)] overflow-y-auto py-1">
              {suggestionItems.map((item, index) => {
                const isLead = index === 0;
                const active = activeIndex === index;
                return (
                  <li key={item.slug} role="option" aria-selected={active}>
                    <button
                      type="button"
                      id={`${listId}-opt-${index}`}
                      onClick={() => goAnime(item)}
                      onMouseEnter={() => setActiveIndex(index)}
                      className={`flex w-full items-center gap-3 text-left transition ${
                        isLead ? "px-3.5 py-3" : "px-3.5 py-2"
                      } ${
                        active
                          ? "bg-white/[.08]"
                          : "hover:bg-white/[.05]"
                      } ${isLead ? "border-b border-white/[.06]" : ""}`}
                    >
                      <SuggestionPoster
                        src={posterSrc(item.poster) ?? null}
                        alt=""
                        lead={isLead}
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate font-medium text-[var(--foreground)] ${
                            isLead ? "text-[0.975rem]" : "text-sm"
                          }`}
                        >
                          {item.title}
                          {item.seasonBadge ? (
                            <span className="ml-2 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                              {item.seasonBadge}
                            </span>
                          ) : null}
                        </span>
                        {item.titleEn && item.titleEn !== item.title ? (
                          <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                            {item.titleEn}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SuggestionPoster({
  src,
  alt,
  lead,
}: {
  src: string | null;
  alt: string;
  lead: boolean;
}) {
  const size = lead ? "h-14 w-10" : "h-11 w-8";
  if (!src) {
    return (
      <span
        className={`${size} shrink-0 rounded-md bg-white/[.06]`}
        aria-hidden
      />
    );
  }
  return (
    <span className={`${size} relative shrink-0 overflow-hidden rounded-md bg-white/[.06]`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- suggestion URLs are provider-hosted and not in next/image config. */}
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-cover"
        loading="lazy"
        decoding="async"
      />
    </span>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="shrink-0 text-[var(--muted)]">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className="shrink-0 text-[var(--muted)]">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" />
      <path d="M12 8v4.5l3 1.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
