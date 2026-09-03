"use client";

import { useState } from "react";

/** Standalone player extras bar (MVP without deep WatchPlayer hooks). */
export function PlayerMegaExtras({
  slug,
  episode,
}: {
  slug: string;
  episode: number;
}) {
  const [note, setNote] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [dualSubs, setDualSubs] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function saveBookmark() {
    const res = await fetch("/api/player/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, episode, seconds, note }),
    });
    setMsg(res.ok ? `Закладка @ ${seconds}с` : "Не удалось сохранить");
  }

  async function copyLink() {
    const url = `${window.location.origin}/watch/${encodeURIComponent(slug)}/${episode}?t=${seconds}`;
    try {
      await navigator.clipboard.writeText(url);
      setMsg("Ссылка ?t= скопирована");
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
    setMsg("Rebuffer отмечен для саппорта");
  }

  async function markBad() {
    await fetch("/api/mega", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "bad_episode", slug, episode }),
    });
    setMsg("Серия помечена как проблемная");
  }

  return (
    <div className="page-wrap mt-3 flex flex-wrap items-center gap-2 text-xs">
      <label className="flex items-center gap-1 text-[var(--muted)]">
        сек
        <input
          type="number"
          min={0}
          className="w-16 rounded-md border border-white/10 bg-transparent px-1 py-0.5"
          value={seconds}
          onChange={(e) => setSeconds(Number(e.target.value) || 0)}
        />
      </label>
      <input
        className="min-w-[8rem] flex-1 rounded-md border border-white/10 bg-transparent px-2 py-1"
        placeholder="Заметка"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="button" className="rounded-md bg-white/10 px-2 py-1" onClick={() => void saveBookmark()}>
        Закладка
      </button>
      <button type="button" className="rounded-md bg-white/10 px-2 py-1" onClick={() => void copyLink()}>
        ?t= + буфер
      </button>
      <button
        type="button"
        className={`rounded-md px-2 py-1 ${dualSubs ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-white/10"}`}
        onClick={() => {
          setDualSubs((v) => !v);
          try {
            localStorage.setItem("chm_dual_subs", dualSubs ? "0" : "1");
          } catch {
            /* ignore */
          }
          setMsg(dualSubs ? "Двойные субтитры выкл" : "Двойные субтитры RU+EN (если есть дорожки)");
        }}
      >
        RU+EN субы
      </button>
      <button type="button" className="rounded-md bg-white/10 px-2 py-1" onClick={() => void reportRebuffer()}>
        Rebuffer
      </button>
      <button type="button" className="rounded-md bg-white/10 px-2 py-1" onClick={() => void markBad()}>
        Плохая серия
      </button>
      <a
        className="rounded-md bg-white/10 px-2 py-1"
        href={`/api/watch/why-match?slug=${encodeURIComponent(slug)}&episode=${episode}`}
        target="_blank"
        rel="noreferrer"
      >
        Почему этот match?
      </a>
      {msg ? <span className="text-[var(--accent)]">{msg}</span> : null}
    </div>
  );
}
