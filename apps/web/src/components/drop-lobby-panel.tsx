"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type LobbyMsg = { id: string; sender: string; body: string; createdAt: string };

export function DropLobbyPanel({
  publicId,
  startsAt,
  title,
  episode,
}: {
  publicId: string;
  startsAt: string;
  title: string;
  episode: number;
}) {
  const [open, setOpen] = useState(false);
  const [msLeft, setMsLeft] = useState(0);
  const [messages, setMessages] = useState<LobbyMsg[]>([]);
  const [votes, setVotes] = useState<Record<string, number>>({});
  const [text, setText] = useState("");
  const [sender, setSender] = useState("Гость");
  const [busy, setBusy] = useState(false);
  const [myVote, setMyVote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const openRef = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("chetmedia_drop_nick");
      if (saved) queueMicrotask(() => setSender(saved.slice(0, 24)));
      const v = window.localStorage.getItem(`chetmedia_drop_vote_${publicId}`);
      if (v) queueMicrotask(() => setMyVote(v));
    } catch {
      /* storage unavailable */
    }
  }, [publicId]);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/drops/${encodeURIComponent(publicId)}/lobby`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      lobby?: { open?: boolean; msLeft?: number };
      messages?: LobbyMsg[];
      votes?: Record<string, number>;
    };
    setMessages(data.messages || []);
    setVotes(data.votes || {});
  }, [publicId]);

  useEffect(() => {
    let cancelled = false;
    // Poll only while the lobby window is open and the tab is visible.
    const poll = () => {
      if (cancelled || !openRef.current || document.hidden) return;
      void refresh().catch(() => {});
    };
    const id = window.setInterval(poll, 5000);
    const onVisible = () => poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const start = new Date(startsAt).getTime();
    const tick = () => {
      const left = start - Date.now();
      const lobbyOpen = left > 0 && left <= 10 * 60 * 1000;
      if (lobbyOpen && !openRef.current) void refresh().catch(() => {});
      openRef.current = lobbyOpen;
      setOpen(lobbyOpen);
      setMsLeft(Math.max(0, left));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [startsAt, refresh]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  if (!open) return null;

  const mins = Math.floor(msLeft / 60000);
  const secs = Math.floor((msLeft % 60000) / 1000);

  async function post(payload: Record<string, unknown>): Promise<boolean> {
    setError(null);
    try {
      const res = await fetch(`/api/drops/${encodeURIComponent(publicId)}/lobby`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, sender }),
      });
      if (!res.ok) {
        setError(
          res.status === 429
            ? "Слишком часто. Подождите немного."
            : res.status === 400
              ? "Лобби уже закрыто или сообщение некорректно."
              : "Не удалось отправить.",
        );
        return false;
      }
      return true;
    } catch {
      setError("Нет связи с сервером.");
      return false;
    }
  }

  async function sendChat() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      try {
        window.localStorage.setItem("chetmedia_drop_nick", sender);
      } catch {
        /* ignore */
      }
      if (await post({ action: "chat", message: body })) {
        setText("");
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function vote(choice: string) {
    if (busy) return;
    setBusy(true);
    try {
      if (await post({ action: "vote", choice })) {
        setMyVote(choice);
        try {
          window.localStorage.setItem(`chetmedia_drop_vote_${publicId}`, choice);
        } catch {
          /* ignore */
        }
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const nextChoice = `ep:${Math.max(1, episode + 1)}`;
  const voteBtn = (choice: string) =>
    `btn !rounded-xl !px-3 !py-1.5 text-xs ${myVote === choice ? "btn-primary" : "btn-ghost"}`;

  return (
    <div className="mt-6 max-w-xl space-y-4 rounded-2xl border border-[var(--accent)]/30 bg-black/50 p-5 backdrop-blur">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
          Лобби · {mins}:{String(secs).padStart(2, "0")}
        </p>
        <p className="mt-1 text-sm text-[var(--muted-2)]">
          Проголосовало: {Object.values(votes).reduce((a, b) => a + b, 0)}. Чат и голосование за ~10 минут до старта. В T=0 — в комнату как обычно.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={voteBtn("keep")}
          aria-pressed={myVote === "keep"}
          disabled={busy}
          onClick={() => void vote("keep")}
        >
          Оставить: {title} · эп.{episode} ({votes.keep || 0})
        </button>
        <button
          type="button"
          className={voteBtn(nextChoice)}
          aria-pressed={myVote === nextChoice}
          disabled={busy}
          onClick={() => void vote(nextChoice)}
        >
          Эп. {episode + 1} ({votes[`ep:${episode + 1}`] || 0})
        </button>
      </div>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Чат лобби"
        className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-black/30 p-3 text-sm">
        {messages.length === 0 ? (
          <p className="text-[var(--muted)]">Пока тихо — напишите первым.</p>
        ) : (
          messages.map((m) => (
            <p key={m.id}>
              <span className="font-medium text-[var(--accent)]">{m.sender}</span>
              <span className="text-[var(--muted)]">: </span>
              {m.body}
            </p>
          ))
        )}
      </div>

      {error ? (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <input
          className="input max-w-[8rem]"
          aria-label="Ник (для гостей)"
          value={sender}
          onChange={(e) => setSender(e.target.value.slice(0, 24))}
          placeholder="Ник"
        />
        <input
          className="input min-w-0 flex-1"
          aria-label="Сообщение в лобби"
          maxLength={400}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Сообщение в лобби…"
          onKeyDown={(e) => {
            if (e.key === "Enter") void sendChat();
          }}
        />
        <button
          type="button"
          className="btn btn-primary !rounded-xl !px-4"
          disabled={busy || !text.trim()}
          onClick={() => void sendChat()}
        >
          Отправить
        </button>
      </div>
    </div>
  );
}
