"use client";

import { useCallback, useEffect, useState } from "react";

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

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/drops/${encodeURIComponent(publicId)}/lobby`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      lobby?: { open?: boolean; msLeft?: number };
      messages?: LobbyMsg[];
      votes?: Record<string, number>;
    };
    setOpen(Boolean(data.lobby?.open));
    setMsLeft(Number(data.lobby?.msLeft) || 0);
    setMessages(data.messages || []);
    setVotes(data.votes || {});
  }, [publicId]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refresh();
    });
    const id = window.setInterval(() => void refresh(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [refresh]);

  useEffect(() => {
    const start = new Date(startsAt).getTime();
    const tick = () => {
      const left = start - Date.now();
      const lobbyOpen = left > 0 && left <= 10 * 60 * 1000;
      setOpen(lobbyOpen);
      setMsLeft(Math.max(0, left));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [startsAt]);

  if (!open) return null;

  const mins = Math.floor(msLeft / 60000);
  const secs = Math.floor((msLeft % 60000) / 1000);

  async function sendChat() {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      await fetch(`/api/drops/${encodeURIComponent(publicId)}/lobby`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "chat", message: body, sender }),
      });
      setText("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function vote(choice: string) {
    setBusy(true);
    try {
      await fetch(`/api/drops/${encodeURIComponent(publicId)}/lobby`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "vote", choice, sender }),
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 max-w-xl space-y-4 rounded-2xl border border-[var(--accent)]/30 bg-black/50 p-5 backdrop-blur">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent)]">
          Лобби · {mins}:{String(secs).padStart(2, "0")}
        </p>
        <p className="mt-1 text-sm text-[var(--muted-2)]">
          Чат и голосование за ~10 минут до старта. В T=0 — в комнату как обычно.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-xs"
          disabled={busy}
          onClick={() => void vote("keep")}
        >
          Оставить: {title} · эп.{episode} ({votes.keep || 0})
        </button>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-xs"
          disabled={busy}
          onClick={() => void vote(`ep:${Math.max(1, episode + 1)}`)}
        >
          Эп. {episode + 1} ({votes[`ep:${episode + 1}`] || 0})
        </button>
      </div>

      <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-black/30 p-3 text-sm">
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

      <div className="flex flex-wrap gap-2">
        <input
          className="input max-w-[8rem]"
          value={sender}
          onChange={(e) => setSender(e.target.value.slice(0, 24))}
          placeholder="Ник"
        />
        <input
          className="input min-w-0 flex-1"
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
          disabled={busy}
          onClick={() => void sendChat()}
        >
          Отправить
        </button>
      </div>
    </div>
  );
}
