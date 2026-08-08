"use client";

import { useState } from "react";
import { REPORT_REASONS, type ReportTargetType } from "@/lib/reports/reasons";

export function ReportButton({
  targetType,
  targetId,
  compact = false,
}: {
  targetType: ReportTargetType;
  targetId: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          details: details.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
        already?: boolean;
      };
      if (res.status === 401) {
        setError("Нужен вход");
        return;
      }
      if (!res.ok) {
        setError(data.message || data.error || "Ошибка");
        return;
      }
      setDone(true);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <span className="text-[11px] text-[var(--muted)]">
        Жалоба отправлена
      </span>
    );
  }

  return (
    <div className="relative inline-block">
      <button
        type="button"
        className={
          compact
            ? "text-[11px] text-[var(--muted)] transition hover:text-[var(--danger)]"
            : "btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs"
        }
        onClick={() => setOpen((v) => !v)}
      >
        Жалоба
      </button>
      {open ? (
        <div className="absolute right-0 z-40 mt-1 w-64 rounded-xl border border-white/[.08] bg-[#141414] p-3 shadow-xl">
          <p className="mb-2 text-xs font-semibold">Причина</p>
          <select
            className="input w-full text-sm"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          >
            {REPORT_REASONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <textarea
            className="input mt-2 min-h-[64px] w-full resize-y text-sm"
            placeholder="Комментарий (необязательно)"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={500}
          />
          {error ? (
            <p className="mt-2 text-xs text-[var(--danger)]">{error}</p>
          ) : null}
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              className="text-xs text-[var(--muted)]"
              onClick={() => setOpen(false)}
            >
              Отмена
            </button>
            <button
              type="button"
              className="btn btn-primary !rounded-lg !px-2.5 !py-1 text-xs"
              disabled={busy}
              onClick={() => void submit()}
            >
              Отправить
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
