"use client";

import { useCallback, useEffect, useState } from "react";

const STATUS_LABEL: Record<string, string> = {
  open: "Открыт",
  in_progress: "В работе",
  resolved: "Решён",
  closed: "Закрыт",
};

type Ticket = {
  id: string;
  publicId: string;
  subject: string;
  body: string;
  status: string;
  createdAt: string;
};

export function SupportTicketForm() {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/support/tickets");
      if (!res.ok) return;
      const data = (await res.json()) as { tickets?: Ticket[] };
      setTickets(data.tickets || []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, body }),
      });
      const data = (await res.json()) as { error?: string; publicId?: string };
      if (!res.ok) {
        setError(
          data.error === "too_short"
            ? "Тема от 3 символов, текст от 10"
            : data.error || "Ошибка",
        );
        return;
      }
      setSubject("");
      setBody("");
      setMsg(`Тикет ${data.publicId || ""} отправлен`);
      await load();
    } catch {
      setError("Сеть недоступна");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-white/[.06] bg-white/[.02] px-4 py-4">
      <p className="mb-1 text-[13px] font-medium tracking-wide text-[var(--muted)]">
        Обращение в поддержку
      </p>
      <p className="mb-3 text-sm text-[var(--muted)]">
        Опишите проблему — попадёт в очередь админки как тикет.
      </p>
      <label className="mb-2 block space-y-1 text-sm">
        <span className="text-[var(--muted)]">Тема</span>
        <input
          className="input"
          value={subject}
          maxLength={160}
          onChange={(e) => setSubject(e.target.value)}
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-[var(--muted)]">Сообщение</span>
        <textarea
          className="input min-h-[100px]"
          value={body}
          maxLength={4000}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      {msg ? <p className="mt-2 text-sm text-[var(--success)]">{msg}</p> : null}
      {error ? <p className="mt-2 text-sm text-[var(--danger)]">{error}</p> : null}
      <button
        type="button"
        className="btn btn-primary mt-3"
        disabled={busy}
        onClick={() => void submit()}
      >
        {busy ? "…" : "Отправить"}
      </button>
      {tickets.length > 0 ? (
        <ul className="mt-4 space-y-2 border-t border-white/[.06] pt-3">
          {tickets.slice(0, 5).map((t) => (
            <li key={t.id} className="text-sm">
              <span className="font-medium">{t.subject}</span>
              <span className="ml-2 text-xs text-[var(--muted)]">
                {STATUS_LABEL[t.status] || t.status}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
