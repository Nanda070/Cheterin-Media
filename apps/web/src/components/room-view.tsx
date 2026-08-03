"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RoomPlayer, type RoomPlayerHandle } from "@/components/room-player";
import { readRoomHostClaim, saveRoomHostClaim } from "@/lib/room/host";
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
};

type Message = { id: string; sender: string; body: string };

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
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [sender, setSender] = useState("Гость");
  const [apiIsHost, setApiIsHost] = useState(initialIsHost);
  const [guestClaim, setGuestClaim] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const playerRef = useRef<RoomPlayerHandle>(null);
  const copyTimer = useRef<number | null>(null);

  const isHost = useMemo(() => {
    if (apiIsHost) return true;
    if (room.hostId) return false;
    return Boolean(guestClaim && guestClaim === room.hostName);
  }, [apiIsHost, room.hostId, room.hostName, guestClaim]);

  const guestHostClaim = !room.hostId ? guestClaim : null;

  useEffect(() => {
    const claim = readRoomHostClaim(code);
    if (claim) {
      setGuestClaim(claim);
      setSender(claim);
    } else if (initialIsHost) {
      setSender(room.hostName);
    }
  }, [code, initialIsHost, room.hostName]);

  async function refresh() {
    const res = await fetch(`/api/rooms?code=${code}`);
    if (!res.ok) return;
    const data = await res.json();
    setRoom(data.room);
    setMessages(data.messages || []);
    setApiIsHost(Boolean(data.isHost));
  }

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 1500);
    return () => window.clearInterval(id);
  }, [code]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  async function send() {
    if (!text.trim()) return;
    await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, message: text, sender }),
    });
    setText("");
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
            {Math.floor(room.currentTime)}s
            {isHost ? " · вы хост" : " · гость (локальный seek без синка)"}
          </p>
        </div>

        <div className="card-panel flex min-h-[320px] flex-col p-4 lg:min-h-[420px]">
          <h2 className="font-logo text-xl font-bold">Чат</h2>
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
              onChange={(e) => {
                const v = e.target.value;
                setSender(v);
                // Guest room: matching host nick restores host claim in this tab
                if (!room.hostId && v.trim() === room.hostName) {
                  saveRoomHostClaim(code, v.trim());
                  setGuestClaim(v.trim());
                }
              }}
              placeholder="Ник"
            />
            <div className="flex gap-2">
              <input
                className="input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Сообщение"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void send();
                }}
              />
              <button type="button" className="btn btn-primary" onClick={() => void send()}>
                →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
