"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Drop = {
  id: string;
  publicId: string;
  title: string;
  episode: number;
  startsAt: string;
  status: string;
  roomCode: string | null;
  reward: number | null;
  attendees: string[];
  rewardTotal: number | null;
  attendance: { sentAt: string | null; attempts: number; lastError: string | null; givenUp: boolean; count: number } | null;
};
type Room = {
  code: string;
  title: string;
  episode: number;
  guestLink: string;
  members: Array<{ memberId: string; nickname: string }>;
};
type Member = { username: string; displayName: string | null; badge: string; checkedAt: string | null };
type Overview = { drops: Drop[]; rooms: Room[]; members: Member[] };

const card = "rounded-2xl border border-white/[.08] bg-white/[.03] p-4";
const btn = "rounded-lg border border-white/[.12] px-2.5 py-1 text-xs hover:bg-white/[.06] disabled:opacity-50";
const input = "rounded-lg border border-white/[.12] bg-transparent px-2 py-1 text-sm";

function fmt(iso: string) {
  return new Date(iso).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function ValqauymPanel() {
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/valqauym/panel", { cache: "no-store" });
    if (res.ok) setData((await res.json()) as Overview);
    else setMsg("Нет доступа");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(body: Record<string, unknown>, ok = "Готово") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/valqauym/panel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; guestLink?: string };
      setMsg(res.ok ? (json.guestLink ? `${ok}: ${json.guestLink}` : ok) : `Ошибка: ${json.error ?? res.status}`);
      await load();
    } finally {
      setBusy(false);
    }
  }

  function titleForm(e: FormEvent<HTMLFormElement>) {
    const f = new FormData(e.currentTarget);
    return {
      title: String(f.get("title") || ""),
      slug: String(f.get("slug") || ""),
      shikimoriId: Number(f.get("shikimoriId")),
      episode: Number(f.get("episode") || 1),
      startsAt: f.get("startsAt") ? new Date(String(f.get("startsAt"))).toISOString() : "",
      reward: f.get("reward") ? Number(f.get("reward")) : null,
    };
  }

  const titleFields = (
    <>
      <input name="title" required placeholder="Название" className={input} />
      <input name="slug" required placeholder="slug" className={input} />
      <input name="shikimoriId" required type="number" placeholder="Shikimori ID" className={`${input} w-32`} />
      <input name="episode" type="number" min={1} defaultValue={1} className={`${input} w-20`} />
    </>
  );

  if (!data) return <p className="text-sm text-[var(--muted)]">{msg ?? "Загрузка…"}</p>;

  return (
    <div className="space-y-6">
      {msg ? <p className="break-all text-sm text-[var(--accent)]">{msg}</p> : null}

      <section className={card}>
        <h2 className="mb-3 font-semibold">Drop Night Val Qauym</h2>
        <form
          className="mb-4 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = titleForm(e);
            void act({ action: "drop_create", ...v }, "Drop Night создан");
          }}
        >
          {titleFields}
          <input name="startsAt" required type="datetime-local" className={input} />
          <input name="reward" type="number" min={0} placeholder="Монет на человека" className={`${input} w-40`} />
          <button disabled={busy} className={btn}>Создать</button>
        </form>
        <ul className="space-y-3">
          {data.drops.map((d) => (
            <li key={d.id} className="border-t border-white/[.06] pt-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <a href={`/drop/${d.publicId}`} className="font-medium hover:underline">
                  {d.title} · {d.episode} серия
                </a>
                <span className="text-[var(--muted)]">{fmt(d.startsAt)} · {d.status}</span>
                {d.status === "scheduled" ? (
                  <input
                    type="datetime-local"
                    defaultValue={toLocalInput(d.startsAt)}
                    className={input}
                    onBlur={(e) => {
                      const next = new Date(e.currentTarget.value).toISOString();
                      if (next !== d.startsAt) void act({ action: "drop_reschedule", dropId: d.id, startsAt: next }, "Перенесён");
                    }}
                  />
                ) : null}
                {d.status === "scheduled" || d.status === "live" ? (
                  <button disabled={busy} className={btn} onClick={() => void act({ action: "drop_cancel", dropId: d.id }, "Отменён")}>
                    Отменить
                  </button>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[var(--muted)]">
                <span>Досмотрели: {d.attendees.length ? d.attendees.join(", ") : "—"}</span>
                <span>· Монет на человека:</span>
                <input
                  type="number"
                  min={0}
                  defaultValue={d.reward ?? ""}
                  className={`${input} w-24`}
                  onBlur={(e) => {
                    const v = e.currentTarget.value === "" ? null : Number(e.currentTarget.value);
                    if (v !== d.reward) void act({ action: "drop_reward", dropId: d.id, reward: v }, "Сумма сохранена");
                  }}
                />
                {d.rewardTotal != null ? <span>· На вечер: {d.rewardTotal}</span> : null}
                {d.attendance ? (
                  <span>
                    · Отправка:{" "}
                    {d.attendance.sentAt
                      ? `отправлено ${fmt(d.attendance.sentAt)} (${d.attendance.count})`
                      : d.attendance.givenUp
                        ? "не удалось за 24 ч"
                        : `ждёт повтора (${d.attendance.attempts})`}
                  </span>
                ) : null}
                {d.attendance ? (
                  <button disabled={busy} className={btn} onClick={() => void act({ action: "attendance_resend", dropId: d.id }, "Поставлено в отправку")}>
                    Отправить ещё раз
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className="mb-3 font-semibold">Комнаты Val Qauym</h2>
        <form
          className="mb-4 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const { title, slug, shikimoriId, episode } = titleForm(e);
            void act({ action: "room_create", title, slug, shikimoriId, episode }, "Комната создана");
          }}
        >
          {titleFields}
          <button disabled={busy} className={btn}>Создать</button>
        </form>
        <ul className="space-y-3">
          {data.rooms.map((r) => (
            <li key={r.code} className="border-t border-white/[.06] pt-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{r.title} · {r.episode} серия</span>
                <button className={btn} onClick={() => void navigator.clipboard?.writeText(r.guestLink).then(() => setMsg("Ссылка скопирована"))}>
                  Гостевая ссылка
                </button>
                <button disabled={busy} className={btn} onClick={() => void act({ action: "room_close", code: r.code }, "Комната закрыта")}>
                  Закрыть
                </button>
              </div>
              <ul className="mt-2 flex flex-wrap gap-2">
                {r.members.map((m) => (
                  <li key={m.memberId} className="flex items-center gap-1 text-[var(--muted)]">
                    {m.nickname}
                    <button disabled={busy} className={btn} onClick={() => void act({ action: "room_mute", code: r.code, memberId: m.memberId }, "Заглушён")}>
                      заглушить
                    </button>
                    <button disabled={busy} className={btn} onClick={() => void act({ action: "room_kick", code: r.code, memberId: m.memberId }, "Выгнан")}>
                      выгнать
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className="mb-3 font-semibold">Скрыть комментарий до проверки</h2>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void act({ action: "comment_hold", commentId: String(f.get("commentId") || "") }, "Скрыт, ушёл модераторам");
          }}
        >
          <input name="commentId" required placeholder="ID комментария" className={`${input} w-72`} />
          <button disabled={busy} className={btn}>Скрыть</button>
        </form>
        <p className="mt-2 text-xs text-[var(--muted)]">Только комментарии участников Val Qauym. Решение принимает модератор ChetMedia.</p>
      </section>

      <section className={card}>
        <h2 className="mb-3 font-semibold">Участники Val Qauym на ChetMedia ({data.members.length})</h2>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {data.members.map((m) => (
            <li key={m.username}>
              <a href={`/u/${m.username}`} className="hover:underline">{m.displayName || m.username}</a>
              <span className="text-[var(--muted)]"> · {m.badge}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
