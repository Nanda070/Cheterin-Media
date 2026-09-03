"use client";

import { useState } from "react";

function minutesToTime(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return "";
  const clamped = Math.max(0, Math.min(1439, Math.floor(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function timeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

type Props = {
  notifyDigestEnabled: boolean;
  notifyQuietStartMin: number | null;
  notifyQuietEndMin: number | null;
  telegramOn: boolean;
  discordOn: boolean;
  browserOn: boolean;
  onFeedback?: (message: string, error?: boolean) => void;
};

export function SettingsDigestTile({
  notifyDigestEnabled: initialDigest,
  notifyQuietStartMin: initialStart,
  notifyQuietEndMin: initialEnd,
  telegramOn,
  discordOn,
  browserOn,
  onFeedback,
}: Props) {
  const [digest, setDigest] = useState(initialDigest);
  const [start, setStart] = useState(minutesToTime(initialStart));
  const [end, setEnd] = useState(minutesToTime(initialEnd));
  const [busy, setBusy] = useState(false);

  async function save(patch: {
    notifyDigestEnabled?: boolean;
    notifyQuietStartMin?: number | null;
    notifyQuietEndMin?: number | null;
  }) {
    setBusy(true);
    try {
      const res = await fetch("/api/settings/notify-prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        onFeedback?.("Не удалось сохранить уведомления", true);
        return false;
      }
      onFeedback?.("Настройки уведомлений сохранены");
      return true;
    } catch {
      onFeedback?.("Ошибка сети", true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const channels = [
    { on: telegramOn, label: "Telegram" },
    { on: discordOn, label: "Discord" },
    { on: browserOn, label: "Браузер" },
  ];

  return (
    <div className="rounded-2xl border border-white/[.07] bg-white/[.02] p-6 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--muted-2)]">Дайджест уведомлений</p>
          <p className="text-xs leading-relaxed text-[var(--muted)]">
            Вместо мгновенных пушей — сводка. Тихие часы по МСК.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-3 text-sm text-[var(--muted)]">
          <input
            type="checkbox"
            role="switch"
            className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-white/15 p-0.5 transition checked:bg-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40 after:block after:h-4 after:w-4 after:rounded-full after:bg-white after:transition checked:after:translate-x-4"
            checked={digest}
            disabled={busy}
            onChange={async (e) => {
              const next = e.target.checked;
              const ok = await save({ notifyDigestEnabled: next });
              if (ok) setDigest(next);
            }}
          />
          {digest ? "Вкл" : "Выкл"}
        </label>
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <label className="block space-y-2 text-sm">
          <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Тихие часы · начало
          </span>
          <input
            type="time"
            className="input"
            value={start}
            disabled={busy}
            onChange={(e) => setStart(e.target.value)}
            onBlur={async () => {
              const mins = start ? timeToMinutes(start) : null;
              if (start && mins == null) {
                onFeedback?.("Неверное время начала", true);
                return;
              }
              const ok = await save({ notifyQuietStartMin: mins });
              if (!ok && mins != null) setStart(minutesToTime(initialStart));
            }}
          />
        </label>
        <label className="block space-y-2 text-sm">
          <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Тихие часы · конец
          </span>
          <input
            type="time"
            className="input"
            value={end}
            disabled={busy}
            onChange={(e) => setEnd(e.target.value)}
            onBlur={async () => {
              const mins = end ? timeToMinutes(end) : null;
              if (end && mins == null) {
                onFeedback?.("Неверное время конца", true);
                return;
              }
              const ok = await save({ notifyQuietEndMin: mins });
              if (!ok && mins != null) setEnd(minutesToTime(initialEnd));
            }}
          />
        </label>
      </div>

      <p className="mt-6 text-[13px] font-medium tracking-wide text-[var(--muted)]">Каналы</p>
      <ul className="mt-3 flex flex-wrap gap-3">
        {channels.map((ch) => (
          <li
            key={ch.label}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              ch.on
                ? "bg-white/[.06] text-[var(--muted-2)]"
                : "bg-white/[.02] text-[var(--muted)]/70"
            }`}
          >
            {ch.label}: {ch.on ? "вкл" : "выкл"}
          </li>
        ))}
      </ul>
    </div>
  );
}
