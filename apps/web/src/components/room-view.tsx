"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RoomPlayer, type RoomPlayerHandle } from "@/components/room-player";
import { useRoomSync, type RoomSyncPayload } from "@/lib/room/use-room-sync";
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
  provider?: string | null;
  voice?: string | null;
  queueOpen?: boolean;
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
  const [debug, setDebug] = useState(false);
  const [mediaKey, setMediaKey] = useState<string | null>(null);
  const playerRef = useRef<RoomPlayerHandle>(null);
  const copyTimer = useRef<number | null>(null);
  const memberTokenRef = useRef<string | null>(null);
  const router = useRouter();
  const loadedMedia = useRef({ slug: initialRoom.slug, episode: initialRoom.episode });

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

  const applyPayload = useCallback((data: RoomSyncPayload) => {
    const d = data as RoomSyncPayload & {
      room?: Room;
      messages?: Message[];
      queue?: QueueItem[];
      reactions?: Reaction[];
    };
    if (d.room) setRoom((prev) => ({ ...prev, ...d.room! }));
    if (d.messages) setMessages(d.messages);
    if (d.queue) setQueue(d.queue);
    if (d.reactions) {
      setReactions(d.reactions);
      const last = d.reactions[d.reactions.length - 1];
      if (last && document.fullscreenElement) {
        const burst = document.createElement("div");
        burst.textContent = last.emoji;
        burst.style.cssText =
          "position:fixed;inset:0;display:grid;place-items:center;font-size:4rem;pointer-events:none;z-index:9999;animation:cm-burst .7s ease-out forwards";
        document.body.appendChild(burst);
        window.setTimeout(() => burst.remove(), 800);
      }
    }
    if (typeof d.isHost === "boolean") setApiIsHost(d.isHost);
  }, []);

  const getVideo = useCallback(() => playerRef.current?.getVideo() ?? null, []);

  const syncApi = useRoomSync({
    code,
    isHost,
    getVideo,
    mediaKey,
    onPayload: applyPayload,
    onRemoteState: (st) => {
      // A9: the host moved to another episode/title -> re-resolve sources.
      if (
        st.slug !== loadedMedia.current.slug ||
        st.episode !== loadedMedia.current.episode
      ) {
        loadedMedia.current = { slug: st.slug, episode: st.episode };
        router.refresh();
      }
    },
  });
  const { refresh, report } = syncApi;

  useEffect(() => {
    queueMicrotask(() =>
      setDebug(new URLSearchParams(window.location.search).has("debug")),
    );
  }, []);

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
      body: JSON.stringify({ code, message: text, ...memberPayload() }),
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
      }),
    });
    await refresh();
  }

  async function sync(playing: boolean) {
    if (!isHost) return;
    const v = playerRef.current?.getVideo();
    if (v) {
      if (playing) await v.play().catch(() => undefined);
      else v.pause();
    }
    await report({ playing });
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
            {!isHost ? " · управляет хост" : ""}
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
            isHost={isHost}
            remotePlaying={syncApi.state?.playing ?? room.playing}
            pinned={{
              provider: syncApi.state?.provider ?? room.provider ?? null,
              voice: syncApi.state?.voice ?? room.voice ?? null,
            }}
            onMediaKey={setMediaKey}
            onSourceChosen={(pick) => void report({ provider: pick.provider, voice: pick.voice })}
            needsGesture={!isHost && syncApi.needsGesture}
            onJoin={syncApi.joinNow}
            showReturn={!isHost && (syncApi.localPaused || Math.abs(syncApi.driftSec) > 3)}
            onReturn={syncApi.syncToHost}
          />
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--muted)]">
            <span>{syncApi.state?.playing ?? room.playing ? "▶ играет" : "⏸ пауза"}</span>
            <span>
              {syncApi.connection === "live"
                ? "● онлайн"
                : syncApi.connection === "poll"
                  ? "◐ переподключение…"
                  : syncApi.connection === "offline"
                    ? "○ нет сети"
                    : "… подключение"}
            </span>
            {syncApi.latencyMs != null ? <span>{syncApi.latencyMs} мс</span> : null}
            {isHost ? (
              <span>вы хост</span>
            ) : (
              <>
                <span>
                  {Math.abs(syncApi.driftSec) < 1
                    ? "синхронно"
                    : `рассинхрон ${syncApi.driftSec > 0 ? "+" : ""}${syncApi.driftSec.toFixed(1)} с`}
                </span>
                <span className={syncApi.hostOnline ? "" : "text-amber-300"}>
                  {syncApi.hostOnline ? "хост в сети" : "хост офлайн"}
                </span>
              </>
            )}
            {debug ? (
              <span>
                rev={syncApi.state?.syncRevision ?? room.syncRevision ?? 0}/
                {syncApi.state?.chatRevision ?? 0}
              </span>
            ) : null}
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
