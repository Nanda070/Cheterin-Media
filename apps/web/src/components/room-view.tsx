"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RoomPlayer, type RoomPlayerHandle } from "@/components/room-player";
import { readRoomHostClaim } from "@/lib/room/host";
import {
  readRoomMemberToken,
  saveRoomMemberToken,
} from "@/lib/room/member-client";
import type { RoomHlsSource } from "@/lib/room/sources";

type Room = {
  code: string;
  title: string;
  slug: string;
  episode: number;
  playing: boolean;
  currentTime: number;
  hostName: string;
  hostId?: string | null;
  shikimoriId: number;
  syncRevision?: number;
  silentChat?: boolean;
};

type QueueItem = {
  id: string;
  slug: string;
  title: string;
  shikimoriId: number;
  episode: number;
  position: number;
};

type Message = { id: string; sender: string; body: string };
type Reaction = { id: string; sender: string; emoji: string };

const REACTION_EMOJIS = ["🔥", "😂", "👍", "❤️", "😮"] as const;

export function RoomView({
  initialRoom,
  sources,
  bridgeOk,
  initialIsHost = false,
}: {
  initialRoom: Room;
  sources: RoomHlsSource[];
  bridgeOk: boolean;
  initialIsHost?: boolean;
}) {
  const code = initialRoom.code;
  const [room, setRoom] = useState<Room>(initialRoom);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [text, setText] = useState("");
  const [sender, setSender] = useState("Гость");
  const [apiIsHost, setApiIsHost] = useState(initialIsHost);
  const [guestClaim, setGuestClaim] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [guestInvite, setGuestInvite] = useState<string | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const playerRef = useRef<RoomPlayerHandle>(null);
  const copyTimer = useRef<number | null>(null);
  const lastSyncRevision = useRef(initialRoom.syncRevision ?? 0);
  const memberTokenRef = useRef<string | null>(null);

  const isHost = useMemo(() => Boolean(apiIsHost), [apiIsHost]);

  const guestHostClaim = !room.hostId ? guestClaim : null;

  function memberPayload(): { memberToken?: string } {
    const token = memberTokenRef.current || readRoomMemberToken(code);
    return token ? { memberToken: token } : {};
  }

  async function ensureMembership(nick?: string) {
    const existing = memberTokenRef.current || readRoomMemberToken(code);
    if (existing) {
      memberTokenRef.current = existing;
      return existing;
    }
    const res = await fetch("/api/rooms/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        nickname: nick || sender || "Гость",
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { memberToken?: string; nickname?: string };
    if (data.memberToken) {
      memberTokenRef.current = data.memberToken;
      saveRoomMemberToken(code, data.memberToken);
      if (data.nickname) setSender(data.nickname);
      return data.memberToken;
    }
    return null;
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const claim = readRoomHostClaim(code);
      if (claim) {
        setGuestClaim(claim);
        setSender(claim);
      } else if (initialIsHost) {
        setSender(room.hostName);
      }
      const stored = readRoomMemberToken(code);
      if (stored) memberTokenRef.current = stored;
      void ensureMembership(claim || undefined);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, initialIsHost, room.hostName]);

  async function refresh() {
    const res = await fetch(`/api/rooms?code=${code}`);
    if (!res.ok) return;
    const data = await res.json();
    setRoom(data.room);
    setMessages(data.messages || []);
    setQueue(data.queue || []);
    setReactions(data.reactions || []);
    setApiIsHost(Boolean(data.isHost));

    const rev = Number(data.room?.syncRevision) || 0;
    if (rev !== lastSyncRevision.current) {
      lastSyncRevision.current = rev;
    }
  }

  useEffect(() => {
    const cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refresh();
    });
    let pollId: number | null = null;
    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/rooms/stream?code=${encodeURIComponent(code)}`);
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as {
            error?: string;
            room?: Room & { cinemaMode?: boolean; syncRevision?: number };
            queue?: QueueItem[];
            messages?: Message[];
            reactions?: Reaction[];
            isHost?: boolean;
          };
          if (data.error || !data.room) return;
          setRoom((prev) => ({ ...prev, ...data.room! }));
          if (data.queue) setQueue(data.queue);
          if (data.messages) setMessages(data.messages);
          if (data.reactions) {
            setReactions(data.reactions);
            const last = data.reactions[data.reactions.length - 1];
            if (last && document.fullscreenElement) {
              // Short fullscreen reaction burst
              const burst = document.createElement("div");
              burst.textContent = last.emoji;
              burst.style.cssText =
                "position:fixed;inset:0;display:grid;place-items:center;font-size:4rem;pointer-events:none;z-index:9999;animation:cm-burst .7s ease-out forwards";
              document.body.appendChild(burst);
              window.setTimeout(() => burst.remove(), 800);
            }
          }
          if (typeof data.isHost === "boolean") setApiIsHost(data.isHost);
          const rev = Number(data.room.syncRevision) || 0;
          if (rev !== lastSyncRevision.current) lastSyncRevision.current = rev;
        } catch {
          /* ignore */
        }
      };
      es.onerror = () => {
        es?.close();
        es = null;
        if (pollId == null) {
          pollId = window.setInterval(() => void refresh(), 1500);
        }
      };
    } catch {
      pollId = window.setInterval(() => void refresh(), 1500);
    }
    return () => {
      es?.close();
      if (pollId != null) window.clearInterval(pollId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  async function send() {
    if (!text.trim()) return;
    if (room.silentChat) return;
    await ensureMembership(sender);
    const res = await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, message: text, sender, ...memberPayload() }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (data.message) window.alert(data.message);
      return;
    }
    setText("");
    await refresh();
  }

  async function toggleSilent() {
    if (!isHost) return;
    await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        action: "silent",
        silentChat: !room.silentChat,
        hostName: guestHostClaim || undefined,
        sender: guestHostClaim || sender || undefined,
      }),
    });
    await refresh();
  }

  async function sync(playing: boolean, time?: number) {
    if (!isHost) return;
    const currentTime =
      typeof time === "number"
        ? time
        : (playerRef.current?.getCurrentTime() ?? room.currentTime);
    await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        playing,
        currentTime,
        hostName: guestHostClaim || undefined,
        sender: guestHostClaim || sender || undefined,
      }),
    });
    await refresh();
  }

  async function sendReaction(emoji: string) {
    await ensureMembership(sender);
    await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        action: "react",
        emoji,
        sender,
        ...memberPayload(),
      }),
    });
    await refresh();
  }

  async function queueAddCurrent() {
    if (!isHost) return;
    await ensureMembership(sender);
    await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        action: "queue_add",
        slug: room.slug,
        title: room.title,
        shikimoriId: room.shikimoriId,
        episode: room.episode,
        ...memberPayload(),
      }),
    });
    await refresh();
  }

  async function queueRemove(id: string) {
    if (!isHost) return;
    await ensureMembership(sender);
    await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        action: "queue_remove",
        queueId: id,
        ...memberPayload(),
      }),
    });
    await refresh();
  }

  async function queuePlayNext() {
    if (!isHost || !queue.length) return;
    const next = [...queue].sort((a, b) => a.position - b.position)[0];
    if (!next) return;
    const res = await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        action: "queue_play",
        hostName: guestHostClaim || undefined,
        sender: guestHostClaim || sender || undefined,
      }),
    });
    if (!res.ok) return;
    window.location.assign(
      `/watch/${next.slug}/${next.episode}?room=${encodeURIComponent(code)}`,
    );
  }

  const copyInvite = useCallback(async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
  }, []);

  async function createGuestInvite() {
    if (!isHost) return;
    setInviteBusy(true);
    try {
      const res = await fetch("/api/rooms/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode: code,
          hostName: guestHostClaim || room.hostName,
        }),
      });
      const data = (await res.json()) as { code?: string; error?: string };
      if (res.ok && data.code) {
        setGuestInvite(data.code);
        const joinUrl = `${window.location.origin}/room/join`;
        try {
          await navigator.clipboard.writeText(
            `Код: ${data.code}\nВойти: ${joinUrl}`,
          );
        } catch {
          /* ignore */
        }
      }
    } finally {
      setInviteBusy(false);
    }
  }

  return (
    <div className="page-wrap py-6 md:py-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-logo text-2xl font-black tracking-tight md:text-3xl">
            Комната {room.code}
          </h1>
          <p className="mt-1 truncate text-sm text-[var(--muted)]">
            Хост: {room.hostName} · {room.title} · серия {room.episode}
            {!isHost ? " · только хост управляет синком" : ""}
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <button
            type="button"
            className="btn btn-ghost w-full min-h-[2.75rem] !px-3 !py-2 text-center text-sm"
            onClick={() => void copyInvite()}
          >
            {copied ? "Скопировано" : "Ссылка"}
          </button>
          <button
            type="button"
            className="btn btn-ghost w-full min-h-[2.75rem] !px-3 !py-2 text-center text-sm disabled:opacity-40"
            disabled={!isHost || inviteBusy}
            title={isHost ? "Гостевой код" : "Только хост"}
            onClick={() => void createGuestInvite()}
          >
            {guestInvite ? `Код ${guestInvite}` : "Гость-код"}
          </button>
          <button
            type="button"
            className="btn btn-ghost w-full min-h-[2.75rem] !px-3 !py-2 text-center text-sm disabled:opacity-40"
            disabled={!isHost}
            title={isHost ? "Play sync" : "Только хост"}
            onClick={() => void sync(true)}
          >
            Play sync
          </button>
          <button
            type="button"
            className="btn btn-ghost w-full min-h-[2.75rem] !px-3 !py-2 text-center text-sm disabled:opacity-40"
            disabled={!isHost}
            title={isHost ? "Pause sync" : "Только хост"}
            onClick={() => void sync(false)}
          >
            Pause sync
          </button>
          <button
            type="button"
            className="btn btn-ghost w-full min-h-[2.75rem] !px-3 !py-2 text-center text-sm disabled:opacity-40"
            disabled={!isHost}
            title={isHost ? "Тихий режим: только реакции" : "Только хост"}
            onClick={() => void toggleSilent()}
          >
            {room.silentChat ? "Тихий ✓" : "Тихий"}
          </button>
          {room.slug ? (
            <Link
              href={`/anime/${room.slug}`}
              className="btn btn-ghost w-full min-h-[2.75rem] !px-3 !py-2 text-center text-sm"
            >
              <span className="hidden sm:inline">На страницу тайтла</span>
              <span className="sm:hidden">К тайтлу</span>
            </Link>
          ) : null}
          <Link
            href={`/watch/${room.slug}/${room.episode}?room=${encodeURIComponent(room.code)}`}
            className="btn btn-ghost w-full min-h-[2.75rem] !px-3 !py-2 text-center text-sm"
            target="_blank"
          >
            <span className="hidden sm:inline">На всю страницу</span>
            <span className="sm:hidden">На всю</span>
          </Link>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="rounded-full border border-white/10 bg-white/[.04] px-3 py-1.5 text-lg hover:border-[var(--accent)]/40"
            onClick={() => void sendReaction(emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
      {reactions.length ? (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {reactions.slice(-12).map((r) => (
            <span key={r.id} className="rounded-full bg-white/[.06] px-2 py-0.5">
              {r.emoji} <span className="text-[var(--muted)]">{r.sender}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)] lg:gap-5">
        <div className="min-w-0 space-y-3">
          <RoomPlayer
            ref={playerRef}
            sources={sources}
            bridgeOk={bridgeOk}
            remotePlaying={room.playing}
            remoteTime={room.currentTime}
            onSeek={isHost ? (time) => void sync(room.playing, time) : undefined}
          />
          <p className="text-xs text-[var(--muted)]">
            Статус: {room.playing ? "▶ playing" : "⏸ paused"} · t=
            {Math.floor(room.currentTime)}s · rev={room.syncRevision ?? 0}
            {isHost ? " · вы хост" : " · гость (локальный seek без синка)"}
          </p>

          <div className="card-panel p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="font-logo text-lg font-bold">Очередь</h2>
              {isHost ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-ghost !px-2 !py-1 text-xs"
                    onClick={() => void queueAddCurrent()}
                  >
                    + текущая
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary !px-2 !py-1 text-xs disabled:opacity-40"
                    disabled={!queue.length}
                    onClick={() => void queuePlayNext()}
                  >
                    Следующая
                  </button>
                </div>
              ) : null}
            </div>
            <div className="space-y-2">
              {queue.length ? (
                queue
                  .slice()
                  .sort((a, b) => a.position - b.position)
                  .map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white/[.04] px-3 py-2 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {item.title} · эп {item.episode}
                      </span>
                      {isHost ? (
                        <button
                          type="button"
                          className="text-xs text-[var(--danger)] hover:underline"
                          onClick={() => void queueRemove(item.id)}
                        >
                          убрать
                        </button>
                      ) : null}
                    </div>
                  ))
              ) : (
                <p className="text-sm text-[var(--muted)]">Очередь пуста</p>
              )}
            </div>
          </div>
        </div>

        <div className="card-panel flex min-h-[320px] flex-col p-4 lg:min-h-[420px]">
          <h2 className="font-logo text-xl font-bold">
            Чат{room.silentChat ? " · тихий режим" : ""}
          </h2>
          {room.silentChat ? (
            <p className="mt-2 text-sm text-[var(--muted)]">
              Хост включил тихий режим: только реакции, как в кино.
            </p>
          ) : null}
          <div className="mt-3 flex-1 space-y-2 overflow-auto">
            {messages.map((m) => (
              <div key={m.id} className="rounded-xl bg-[#ffffff08] px-3 py-2 text-sm">
                <span className="font-bold text-[var(--accent)]">{m.sender}</span>
                <span className="text-[var(--muted-2)]">: {m.body}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            <input
              className="input"
              value={sender}
              disabled={Boolean(room.silentChat)}
              onChange={(e) => {
                setSender(e.target.value);
              }}
              placeholder="Ник"
            />
            <div className="flex gap-2">
              <input
                className="input"
                value={text}
                disabled={Boolean(room.silentChat)}
                onChange={(e) => setText(e.target.value)}
                placeholder={room.silentChat ? "Чат выключен" : "Сообщение"}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void send();
                }}
              />
              <button
                type="button"
                className="btn btn-primary disabled:opacity-40"
                disabled={Boolean(room.silentChat)}
                onClick={() => void send()}
              >
                →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
