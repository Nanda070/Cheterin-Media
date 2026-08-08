"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DropCountdown } from "@/components/drop-countdown";

export function DropJoinPanel({
  publicId,
  startsAt,
  status,
  title,
  episode,
}: {
  publicId: string;
  startsAt: string;
  status: string;
  title: string;
  episode: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(
    status === "live" || new Date(startsAt).getTime() <= Date.now(),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setLive(status === "live" || new Date(startsAt).getTime() <= Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [startsAt, status]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/drops/${encodeURIComponent(publicId)}/join`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        watchUrl?: string;
        roomUrl?: string;
      };
      if (!res.ok) {
        setError(data.error || "Не удалось войти");
        return;
      }
      if (data.watchUrl) {
        router.push(data.watchUrl);
        return;
      }
      if (data.roomUrl) router.push(data.roomUrl);
    } finally {
      setBusy(false);
    }
  }

  if (status === "ended") {
    return (
      <p className="mt-8 text-sm text-[var(--muted)]">
        Этот дроп уже завершён. Смотрите серию {episode} обычным способом.
      </p>
    );
  }

  return (
    <div className="mt-8 max-w-md space-y-4 rounded-2xl border border-white/[.08] bg-black/40 p-5 backdrop-blur">
      <div>
        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">Старт</p>
        <DropCountdown startsAt={startsAt} />
        <p className="mt-1 text-xs text-[var(--muted)]">
          {new Date(startsAt).toLocaleString("ru-RU", {
            day: "numeric",
            month: "long",
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Europe/Moscow",
          })}{" "}
          (МСК)
        </p>
      </div>
      <p className="text-sm text-[var(--muted-2)]">
        {live
          ? `Дроп «${title}» открыт — заходите в общую комнату.`
          : "Можно зайти в лобби заранее. Воспроизведение синхронизирует хост в T=0."}
      </p>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button
        type="button"
        className="btn btn-primary w-full"
        disabled={busy}
        onClick={() => void join()}
      >
        {busy ? "Входим…" : live ? "Смотреть вместе" : "В лобби дропа"}
      </button>
    </div>
  );
}
