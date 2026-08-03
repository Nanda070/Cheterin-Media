"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ShortsFeed } from "@/components/shorts-feed";
import type { ShortCard } from "@/lib/shorts/serialize";

const STORAGE_KEY = "chetmedia-shorts-disclaimer-v1";

export function ShortsGate({
  initialItems,
  initialCursor,
  focusPublicId,
  siteOrigin,
}: {
  initialItems: ShortCard[];
  initialCursor: string | null;
  focusPublicId?: string | null;
  siteOrigin: string;
}) {
  const [ready, setReady] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    try {
      setAccepted(sessionStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      setAccepted(false);
    }
    setReady(true);
  }, []);

  function accept() {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
    setAccepted(true);
  }

  if (!ready) {
    return <main className="min-h-[100dvh] bg-black" />;
  }

  if (!accepted) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-black px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-white/[.08] bg-[var(--surface)] p-6 shadow-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            Дисклеймер
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-bold text-[var(--fg)]">
            Перед входом в Shorts
          </h1>
          <div className="mt-4 space-y-3 text-sm leading-relaxed text-[var(--muted)]">
            <p>
              Здесь показываются ролики из внешних источников. Они{" "}
              <span className="text-[var(--fg)]">не связаны с сервисом ChetMedia</span> и не
              модерируются нами заранее.
            </p>
            <p>
              Возможны спойлеры, контент 18+, кликбейт и видео, которые вообще не про аниме.
              Автопривязка к тайтлу каталога может работать некорректно.
            </p>
            <p>
              Если заметите неаниме-материал или ошибочную привязку — нажмите{" "}
              <span className="text-[var(--fg)]">«Жалоба»</span> на ролике: модераторы смогут
              отключить его по ID.
            </p>
          </div>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Link href="/catalog" className="btn btn-ghost text-center text-sm">
              В каталог
            </Link>
            <button type="button" className="btn btn-primary text-sm" onClick={accept}>
              Понятно, войти
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[100dvh] bg-black">
      <ShortsFeed
        initialItems={initialItems}
        initialCursor={initialCursor}
        focusPublicId={focusPublicId}
        siteOrigin={siteOrigin}
      />
    </main>
  );
}
