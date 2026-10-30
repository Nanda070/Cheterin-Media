"use client";

import { useState } from "react";

/** «Скрыть до проверки» — Val Qauym panel users only; server re-checks access and scope. */
export function ValqauymHoldButton({ commentId, onHeld }: { commentId: string; onHeld?: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function hold() {
    if (!window.confirm("Скрыть комментарий до проверки модератором ChetMedia?")) return;
    setState("busy");
    try {
      const res = await fetch("/api/valqauym/panel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "comment_hold", commentId }),
      });
      setState(res.ok ? "done" : "error");
      if (res.ok) onHeld?.();
    } catch {
      setState("error");
    }
  }

  return (
    <button
      type="button"
      className="text-[11px] text-[var(--muted)] transition hover:text-[#ff4655] disabled:opacity-60"
      disabled={state === "busy" || state === "done"}
      onClick={() => void hold()}
    >
      {state === "done" ? "Скрыт до проверки" : state === "error" ? "Не удалось" : "Скрыть до проверки"}
    </button>
  );
}
