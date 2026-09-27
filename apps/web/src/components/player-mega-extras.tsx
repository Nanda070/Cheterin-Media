"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SourceTrustBadge } from "@/components/source-trust-badge";
import type { ProviderTrust } from "@/lib/watch/source-trust-shared";
import { trustLevelLabel } from "@/lib/watch/source-trust-shared";

const PROVIDER_LABEL: Record<string, string> = {
  anilibria: "AniLibria",
  alloha: "Alloha",
  collaps: "Collaps",
  kodik: "Kodik",
  animevost: "AnimeVost",
};

/** Player tools behind a single «Ещё» control — not a default chrome button row. */
export function PlayerMegaExtras({
  slug,
  episode,
}: {
  slug: string;
  episode: number;
}) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [dualSubs, setDualSubs] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [trust, setTrust] = useState<ProviderTrust[]>([]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        setDualSubs(localStorage.getItem("chm_dual_subs") === "1");
      } catch {
        /* ignore */
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void fetch("/api/watch/source-trust", { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { providers?: ProviderTrust[] } | null) => {
        if (data?.providers) setTrust(data.providers);
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onPointer(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  async function saveBookmark() {
    const res = await fetch("/api/player/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, episode, seconds, note }),
    });
    setMsg(res.ok ? `Закладка сохранена @ ${seconds}с` : "Не удалось сохранить");
  }

  async function copyLink() {
    const url = `${window.location.origin}/watch/${encodeURIComponent(slug)}/${episode}?t=${seconds}`;
    try {
      await navigator.clipboard.writeText(url);
      setMsg("Ссылка со временем скопирована");
    } catch {
      setMsg(url);
    }
  }

  async function reportRebuffer() {
    await fetch("/api/player/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "rebuffer",
        slug,
        episode,
        rebufferCount: 1,
        rebufferMs: 500,
      }),
    });
    setMsg("Буферизация отмечена для саппорта");
  }

  async function markBad() {
    await fetch("/api/mega", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "bad_episode", slug, episode }),
    });
    setMsg("Серия помечена как проблемная");
  }

  function toggleDualSubs() {
    setDualSubs((v) => {
      const next = !v;
      try {
        localStorage.setItem("chm_dual_subs", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      setMsg(
        next
          ? "Двойные субтитры RU+EN включены (если есть дорожки)"
          : "Двойные субтитры выкл",
      );
      return next;
    });
  }

  return (
    <div ref={rootRef} className="page-wrap relative mt-2 mb-1 flex justify-end">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-[var(--muted)] transition-colors hover:bg-white/5 hover:text-[var(--fg)]"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden className="text-base leading-none tracking-widest">
          ⋯
        </span>
        Ещё
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Дополнительно"
          className="absolute right-0 top-full z-30 mt-1 w-[min(100%,22rem)] rounded-lg border border-white/10 bg-[var(--bg-elevated,var(--bg))] p-3 shadow-xl backdrop-blur-md"
          style={{ background: "color-mix(in srgb, var(--bg) 92%, black)" }}
        >
          <div className="space-y-3 text-sm">
            <div>
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">
                Закладка
              </p>
              <div className="flex gap-2">
                <label className="flex shrink-0 items-center gap-1 text-xs text-[var(--muted)]">
                  сек
                  <input
                    type="number"
                    min={0}
                    className="w-16 rounded-md border border-white/10 bg-transparent px-1.5 py-1.5 text-[var(--fg)]"
                    value={seconds}
                    onChange={(e) => setSeconds(Number(e.target.value) || 0)}
                  />
                </label>
                <input
                  className="min-w-0 flex-1 rounded-md border border-white/10 bg-transparent px-2 py-1.5 text-[var(--fg)] placeholder:text-[var(--muted)]"
                  placeholder="Заметка"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-md bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/15"
                  onClick={() => void saveBookmark()}
                >
                  Сохранить
                </button>
                <button
                  type="button"
                  className="rounded-md bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/15"
                  onClick={() => void copyLink()}
                >
                  Копировать ссылку
                </button>
              </div>
            </div>

            <div className="border-t border-white/10 pt-3">
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">
                Плеер
              </p>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  className={`rounded-md px-2.5 py-1.5 text-left text-xs ${
                    dualSubs
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "hover:bg-white/5"
                  }`}
                  onClick={toggleDualSubs}
                >
                  Двойные субтитры RU+EN
                </button>
                <p className="px-2.5 py-1 text-[11px] text-[var(--muted)]">
                  Сравнение озвучек A|B — кнопка под плеером (таймкод общий).
                </p>
              </div>
            </div>

            <div className="border-t border-white/10 pt-3">
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">
                Доверие источников (7д)
              </p>
              {trust.length ? (
                <ul className="space-y-1.5 px-1">
                  {trust.map((p) => (
                    <li
                      key={p.provider}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="inline-flex items-center gap-2">
                        <SourceTrustBadge level={p.level} />
                        {PROVIDER_LABEL[p.provider] || p.provider}
                      </span>
                      <span className="tabular-nums text-[var(--muted)]">
                        {p.samples < 5
                          ? trustLevelLabel(p.level)
                          : `${p.uptime}% · ${p.samples}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-2.5 text-xs text-[var(--muted)]">
                  Пока мало проб — появится после просмотров.
                </p>
              )}
            </div>

            <div className="border-t border-white/10 pt-3">
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">
                Сообщить
              </p>
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  className="rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-white/5"
                  onClick={() => void markBad()}
                >
                  Плохая серия
                </button>
                <button
                  type="button"
                  className="rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-white/5"
                  onClick={() => void reportRebuffer()}
                >
                  Частая буферизация
                </button>
                <a
                  className="rounded-md px-2.5 py-1.5 text-xs text-[var(--muted)] hover:bg-white/5 hover:text-[var(--fg)]"
                  href={`/api/watch/why-match?slug=${encodeURIComponent(slug)}&episode=${episode}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Почему этот match?
                </a>
              </div>
            </div>

            {msg ? (
              <p
                className="border-t border-white/10 pt-2 text-xs text-[var(--accent)]"
                role="status"
              >
                {msg}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
