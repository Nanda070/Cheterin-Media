"use client";

import { useState, useSyncExternalStore } from "react";

const KEY = "chetmedia_age16_ok";

function readAgeOk(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeAgeOk(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

export function AgeConfirmGate({
  needsConfirm,
  children,
}: {
  needsConfirm: boolean;
  children: React.ReactNode;
}) {
  const storedOk = useSyncExternalStore(subscribeAgeOk, readAgeOk, () => false);
  const [sessionOk, setSessionOk] = useState(false);
  const ok = !needsConfirm || storedOk || sessionOk;

  if (ok) return <>{children}</>;
  return (
    <div className="card-panel mx-auto my-10 max-w-md p-6 text-center">
      <h2 className="font-logo text-2xl font-bold">Подтверждение возраста</h2>
      <p className="mt-3 text-sm text-[var(--muted)]">
        У тайтла указан жанр «Хентай». По условиям сервиса сайт рассчитан на 16+.
      </p>
      <button
        type="button"
        className="btn btn-primary mt-5 min-h-12 px-6 text-base"
        data-tv-focus
        autoFocus
        onClick={() => {
          try {
            localStorage.setItem(KEY, "1");
          } catch {
            /* ignore */
          }
          setSessionOk(true);
        }}
      >
        Мне есть 16 лет
      </button>
    </div>
  );
}
