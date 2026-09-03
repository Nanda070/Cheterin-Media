"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Challenge = {
  id: string;
  title: string;
  description: string | null;
  targetSlug: string | null;
  badgeLabel: string;
  completed: boolean;
};

export function WeeklyChallengeCard() {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/challenge");
      if (!res.ok) return;
      const data = (await res.json()) as { challenge?: Challenge | null };
      setChallenge(data.challenge || null);
    })();
  }, []);

  if (!challenge) return null;

  async function complete() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/challenge", { method: "POST" });
      const data = (await res.json()) as { error?: string; message?: string; badgeLabel?: string };
      if (!res.ok) {
        setMsg(data.message || data.error || "Не удалось");
        return;
      }
      setChallenge((c) => (c ? { ...c, completed: true } : c));
      setMsg(`Бейдж: ${data.badgeLabel || "Челлендж недели"}`);
    } catch {
      setMsg("Ошибка сети");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page-wrap mt-8">
      <div className="rounded-2xl border border-white/[.08] bg-white/[.03] p-4 sm:p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          Челлендж недели
        </p>
        <h2 className="mt-1 font-logo text-xl font-bold">{challenge.title}</h2>
        {challenge.description ? (
          <p className="mt-1 text-sm text-[var(--muted)]">{challenge.description}</p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {challenge.targetSlug ? (
            <Link
              href={`/watch/${challenge.targetSlug}/1`}
              className="btn btn-ghost !rounded-xl text-sm"
            >
              Открыть тайтл
            </Link>
          ) : null}
          {challenge.completed ? (
            <span className="text-sm text-[var(--success)]">Бейдж получен · {challenge.badgeLabel}</span>
          ) : (
            <button
              type="button"
              className="btn btn-primary !rounded-xl text-sm"
              disabled={busy}
              onClick={() => void complete()}
            >
              {busy ? "…" : "Отметить выполненным"}
            </button>
          )}
        </div>
        {msg ? <p className="mt-2 text-sm text-[var(--accent)]">{msg}</p> : null}
      </div>
    </section>
  );
}
