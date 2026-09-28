"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { saveRoomHostClaim } from "@/lib/room/host";
import { saveRoomMemberToken } from "@/lib/room/member-client";

function NewRoomForm() {
  const sp = useSearchParams();
  const router = useRouter();
  const [hostName, setHostName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function createRoom() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: sp.get("slug"),
          title: sp.get("title"),
          shikimoriId: Number(sp.get("id")),
          episode: Number(sp.get("episode") || 1),
          hostName: hostName || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Ошибка");
        return;
      }
      // Guest rooms have no hostId — claim this tab as host for sync PATCH.
      if (!data.hostId && data.code) {
        saveRoomHostClaim(data.code, data.hostName || hostName.trim() || "Гость");
      }
      if (data.code && typeof data.memberToken === "string" && data.memberToken) {
        saveRoomMemberToken(data.code, data.memberToken);
      }
      router.push(`/room/${data.code}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="page-wrap flex justify-center py-12">
      <div className="card-panel w-full max-w-md space-y-4 p-6">
        <h1 className="font-logo text-3xl font-black">Watch Party</h1>
        <p className="text-sm text-[var(--muted)]">
          {sp.get("title") || "Аниме"} · серия {sp.get("episode") || 1}
        </p>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--muted)]">Ник для гостя (если не вошёл)</span>
          <input
            className="input"
            value={hostName}
            onChange={(e) => setHostName(e.target.value)}
            placeholder="Гость"
          />
        </label>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={pending}
          onClick={() => void createRoom()}
        >
          {pending ? "Создаём…" : "Создать комнату"}
        </button>
        <p className="text-center text-xs text-[var(--muted)]">
          Есть гостевой код?{" "}
          <Link href="/room/join" className="text-[var(--accent)] hover:underline">
            Войти по коду
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function NewRoomPage() {
  return (
    <Suspense fallback={<div className="page-wrap py-12 text-[var(--muted)]">Загрузка…</div>}>
      <NewRoomForm />
    </Suspense>
  );
}
