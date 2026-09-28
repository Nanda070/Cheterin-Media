"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveRoomMemberToken } from "@/lib/room/member-client";

export default function RoomJoinPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [ack, setAck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function join() {
    if (!ack) {
      setError("Подтвердите правила комнаты");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms/invite", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          displayName: displayName.trim() || "Гость",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        roomCode?: string;
      };
      if (!res.ok) {
        setError(data.message || data.error || "Не удалось войти");
        return;
      }
      if (data.roomCode) {
        try {
          sessionStorage.setItem(
            `chetmedia.room.nick.${data.roomCode}`,
            displayName.trim() || "Гость",
          );
        } catch {
          /* ignore */
        }
        if (typeof (data as { memberToken?: string }).memberToken === "string") {
          saveRoomMemberToken(
            data.roomCode,
            (data as { memberToken: string }).memberToken,
          );
        }
        router.push(`/room/${data.roomCode}`);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="page-wrap flex justify-center py-12">
      <div className="card-panel w-full max-w-md space-y-4 p-6">
        <h1 className="font-logo text-3xl font-black">Войти в комнату</h1>
        <p className="text-sm text-[var(--muted)]">
          Код приглашения от хоста — без Discord и регистрации. Код одноразовый или с лимитом
          использований и сроком жизни.
        </p>
        <label className="flex items-start gap-2 text-sm text-[var(--muted)]">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
            className="mt-1"
          />
          <span>
            Понимаю правила комнаты: хост управляет синцией, чат может модерироваться.{" "}
            <a href="/legal/community" className="text-[var(--accent)] hover:underline">
              Правила
            </a>
          </span>
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--muted)]">Код</span>
          <input
            className="input uppercase tracking-[0.2em]"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXXXXXX"
            maxLength={12}
            autoComplete="off"
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--muted)]">Отображаемое имя</span>
          <input
            className="input"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Гость"
            maxLength={32}
          />
        </label>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={pending || !ack || code.trim().length < 4}
          onClick={() => void join()}
        >
          {pending ? "Входим…" : "Войти"}
        </button>
        <p className="text-center text-xs text-[var(--muted)]">
          Есть постоянный код комнаты? Откройте{" "}
          <Link href="/room/" className="text-[var(--accent)] hover:underline">
            /room/КОД
          </Link>
        </p>
      </div>
    </div>
  );
}
