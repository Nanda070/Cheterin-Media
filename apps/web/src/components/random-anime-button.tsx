"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

export function RandomAnimeButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(id);
  }, [toast]);

  const onClick = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    setToast(null);
    try {
      const res = await fetch("/api/random", { cache: "no-store" });
      const data = (await res.json()) as { slug?: string; message?: string };
      if (!res.ok || !data.slug) {
        setToast(data.message || "Каталог временно недоступен");
        return;
      }
      router.push(`/anime/${data.slug}`);
    } catch {
      setToast("Каталог временно недоступен");
    } finally {
      setLoading(false);
    }
  }, [loading, router]);

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={loading}
        className="icon-btn disabled:opacity-50"
        title="Рандом"
        aria-label="Рандом"
      >
        {loading ? <SpinnerIcon /> : <DiceIcon />}
      </button>
      {toast ? (
        <div
          role="status"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-[900] max-w-[min(90vw,22rem)] -translate-x-1/2 rounded-xl border border-[var(--card-border)] bg-[#121212]/95 px-4 py-2.5 text-center text-sm text-[var(--foreground)] shadow-lg backdrop-blur-md md:bottom-6"
        >
          {toast}
        </div>
      ) : null}
    </>
  );
}

function DiceIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3" stroke="currentColor" strokeWidth="2" />
      <circle cx="8.5" cy="8.5" r="1.35" fill="currentColor" />
      <circle cx="15.5" cy="15.5" r="1.35" fill="currentColor" />
      <circle cx="12" cy="12" r="1.35" fill="currentColor" />
      <circle cx="8.5" cy="15.5" r="1.35" fill="currentColor" />
      <circle cx="15.5" cy="8.5" r="1.35" fill="currentColor" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="animate-spin">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" opacity="0.25" />
      <path d="M20 12a8 8 0 0 0-8-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
