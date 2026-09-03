"use client";

import { useState } from "react";

export function DmcaTicketForm() {
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setMsg(null);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/legal/dmca", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fd.get("email"),
          claimant: fd.get("claimant"),
          workTitle: fd.get("workTitle"),
          urls: fd.get("urls"),
          details: fd.get("details"),
        }),
      });
      const data = (await res.json()) as { error?: string; id?: string };
      if (!res.ok) {
        setError(data.error || "Не удалось отправить");
        return;
      }
      setTicketId(data.id || null);
      setMsg("Заявка принята. Статус можно проверить по ID ниже. Email-инструкция по-прежнему действует.");
      e.currentTarget.reset();
    } catch {
      setError("Сеть недоступна");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3 rounded-2xl border border-[var(--card-border)] bg-[#ffffff06] p-4">
      <p className="text-sm font-semibold text-white">Онлайн-заявка DMCA</p>
      <input className="input" name="email" type="email" required placeholder="Email" />
      <input className="input" name="claimant" required placeholder="Правообладатель / представитель" />
      <input className="input" name="workTitle" required placeholder="Название произведения" />
      <textarea className="input min-h-[80px]" name="urls" required placeholder="URL страниц ChetMedia" />
      <textarea className="input min-h-[80px]" name="details" placeholder="Дополнительно" />
      <button type="submit" className="btn btn-primary text-sm" disabled={pending}>
        Отправить заявку
      </button>
      {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
      {ticketId ? (
        <p className="text-xs text-[var(--muted)]">
          ID заявки: <code>{ticketId}</code>
        </p>
      ) : null}
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </form>
  );
}
