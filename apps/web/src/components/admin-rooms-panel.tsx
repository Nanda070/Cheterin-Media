"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AdminRoomDetail,
  AdminRoomRow,
  AdminRoomStatus,
} from "@/lib/admin/types";
import { ConfirmDialog } from "@/components/site-dialog";

function formatDateTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function statusLabel(status: AdminRoomStatus) {
  if (status === "playing") return "играет";
  if (status === "paused") return "пауза";
  return "неактивна";
}

function StatusBadge({ status }: { status: AdminRoomStatus }) {
  if (status === "playing") {
    return (
      <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)]">
        {statusLabel(status)}
      </span>
    );
  }
  if (status === "paused") {
    return (
      <span className="rounded-md bg-white/[.06] px-2 py-0.5 text-xs text-[var(--fg)]">
        {statusLabel(status)}
      </span>
    );
  }
  return (
    <span className="rounded-md bg-white/[.04] px-2 py-0.5 text-xs text-[var(--muted)]">
      {statusLabel(status)}
    </span>
  );
}

export function AdminRoomsPanel({
  initialRooms = [],
}: {
  initialRooms?: AdminRoomRow[];
}) {
  const [rooms, setRooms] = useState(initialRooms);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminRoomDetail | null>(null);
  const [muteNick, setMuteNick] = useState("");
  const [detailBusy, setDetailBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<AdminRoomRow | null>(null);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [onlinePoints, setOnlinePoints] = useState<
    Array<{ hour: string; viewers: number; rooms: number }>
  >([]);

  const loadOnline = useCallback(async () => {
    const res = await fetch("/api/admin/rooms/online");
    if (!res.ok) return;
    const data = (await res.json()) as {
      points?: Array<{ hour: string; viewers: number; rooms: number }>;
    };
    setOnlinePoints(data.points || []);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.hostName.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.slug.toLowerCase().includes(q) ||
        String(r.shikimoriId).includes(q),
    );
  }, [rooms, query]);

  const refreshList = useCallback(async () => {
    const res = await fetch("/api/admin/rooms");
    if (!res.ok) {
      setError("Не удалось обновить список комнат");
      return;
    }
    const data = (await res.json()) as { rooms: AdminRoomRow[] };
    setRooms(data.rooms || []);
  }, []);

  useEffect(() => {
    if (initialRooms.length > 0) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refreshList();
    });
    return () => {
      cancelled = true;
    };
  }, [initialRooms.length, refreshList]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void loadOnline();
    });
    return () => {
      cancelled = true;
    };
  }, [loadOnline]);

  const openDetail = useCallback(async (roomId: string) => {
    setBusyId(roomId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/rooms?id=${encodeURIComponent(roomId)}`);
      const data = (await res.json()) as {
        room?: AdminRoomDetail;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.room) {
        throw new Error(data.message || data.error || "Не удалось открыть комнату");
      }
      setDetail(data.room);
      setMuteNick("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
    }
  }, []);

  async function deleteRoom(room: AdminRoomRow) {
    setBusyId(room.id);
    setError(null);
    try {
      const res = await fetch("/api/admin/rooms", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: room.id }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.message || data.error || "Ошибка удаления");
      }
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      if (detail?.id === room.id) setDetail(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusyId(null);
      setConfirmDelete(null);
    }
  }

  async function clearMessages() {
    if (!detail) return;
    setDetailBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/rooms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roomId: detail.id, action: "clear_messages" }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        room?: AdminRoomDetail;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.room) {
        throw new Error(data.message || data.error || "Ошибка очистки");
      }
      setDetail(data.room);
      setRooms((prev) =>
        prev.map((r) =>
          r.id === data.room!.id
            ? {
                ...r,
                messageCount: data.room!.messageCount,
                chatterCount: data.room!.chatterCount,
              }
            : r,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setDetailBusy(false);
      setConfirmClearChat(false);
    }
  }

  async function setMute(nickname: string, unmute: boolean) {
    if (!detail) return;
    const nick = nickname.trim();
    if (!nick) return;
    setDetailBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms/mute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: detail.code, nickname: nick, unmute }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.message || data.error || "Ошибка мьюта");
      }
      const refreshed = await fetch(`/api/admin/rooms?id=${encodeURIComponent(detail.id)}`);
      const refreshedData = (await refreshed.json()) as { room?: AdminRoomDetail };
      if (refreshed.ok && refreshedData.room) {
        setDetail(refreshedData.room);
        setRooms((prev) =>
          prev.map((r) =>
            r.id === refreshedData.room!.id
              ? { ...r, muteCount: refreshedData.room!.muteCount }
              : r,
          ),
        );
      }
      if (!unmute) setMuteNick("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setDetailBusy(false);
    }
  }

  return (
    <div className="mt-6 space-y-6">
      {onlinePoints.length ? (
        <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4">
          <p className="text-sm font-semibold text-[var(--muted-2)]">
            Онлайн комнат · 24 ч
          </p>
          <RoomOnlineSparkline points={onlinePoints} />
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Удалить комнату?"
        message={
          confirmDelete
            ? `Закрыть и удалить комнату ${confirmDelete.code}?\n«${confirmDelete.title}» — действие необратимо.`
            : ""
        }
        confirmLabel="Удалить"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) void deleteRoom(confirmDelete);
        }}
      />
      <ConfirmDialog
        open={confirmClearChat}
        title="Очистить чат?"
        message={detail ? `Очистить чат комнаты ${detail.code}?` : ""}
        confirmLabel="Очистить"
        danger
        onCancel={() => setConfirmClearChat(false)}
        onConfirm={() => void clearMessages()}
      />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <label className="block max-w-md space-y-1.5 text-sm">
            <span className="text-[var(--muted)]">Поиск (код / хост / тайтл)</span>
            <input
              className="input"
              type="search"
              placeholder="ABC123, @host, название…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </label>
          <p className="text-sm text-[var(--muted)]">
            {filtered.length}
            {query.trim() ? ` из ${rooms.length}` : ""} комнат
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-xs"
          onClick={() => void refreshList()}
        >
          Обновить
        </button>
      </div>

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
        <table className="w-full min-w-[860px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/[.06] text-xs uppercase tracking-wider text-[var(--muted)]">
              <th className="px-4 py-3 font-medium">Код</th>
              <th className="px-4 py-3 font-medium">Хост</th>
              <th className="px-4 py-3 font-medium">Аниме</th>
              <th className="px-4 py-3 font-medium">Эп.</th>
              <th className="px-4 py-3 font-medium">Участн.</th>
              <th className="px-4 py-3 font-medium">Создана</th>
              <th className="px-4 py-3 font-medium">Статус</th>
              <th className="px-4 py-3 font-medium text-right">Действия</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[var(--muted)]">
                  Комнат нет
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const busy = busyId === r.id;
                return (
                  <tr
                    key={r.id}
                    className="border-b border-white/[.04] last:border-0 hover:bg-white/[.02]"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/room/${r.code}`}
                        className="font-mono font-semibold text-[var(--accent)] hover:underline"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {r.code}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p className="truncate font-medium">@{r.hostName}</p>
                      {!r.hostId ? (
                        <p className="text-xs text-[var(--muted)]">гость</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-[220px] truncate font-medium" title={r.title}>
                        {r.title}
                      </p>
                      <p className="text-xs text-[var(--muted)]">id {r.shikimoriId}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[var(--muted-2)]">{r.episode}</td>
                    <td className="px-4 py-3 tabular-nums text-[var(--muted-2)]">
                      {r.chatterCount}
                      <span className="ml-1 text-xs text-[var(--muted)]">
                        · {r.messageCount} сообщ.
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--muted)]">
                      {formatDateTime(r.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          className="btn btn-ghost !rounded-xl !px-2.5 !py-1 text-xs"
                          disabled={busy}
                          onClick={() => void openDetail(r.id)}
                        >
                          Детали
                        </button>
                        <button
                          type="button"
                          className="btn !rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/[.08] !px-2.5 !py-1 text-xs text-[var(--danger)] hover:bg-[var(--danger)]/[.16]"
                          disabled={busy}
                          onClick={() => setConfirmDelete(r)}
                        >
                          Удалить
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {detail ? (
        <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-logo text-xl font-bold">
                  Комната{" "}
                  <Link
                    href={`/room/${detail.code}`}
                    className="text-[var(--accent)] hover:underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {detail.code}
                  </Link>
                </h2>
                <StatusBadge status={detail.status} />
              </div>
              <p className="text-sm text-[var(--muted-2)]">
                {detail.title} · эп. {detail.episode} · @{detail.hostName}
                {!detail.hostId ? " (гость)" : ""}
              </p>
              <p className="text-xs text-[var(--muted)]">
                создана {formatDateTime(detail.createdAt)} · обновлена{" "}
                {formatDateTime(detail.updatedAt)} · позиция {formatTime(detail.currentTime)}
                {detail.muteCount ? ` · мьютов: ${detail.muteCount}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className="btn btn-ghost !rounded-xl !px-2.5 !py-1 text-xs"
                disabled={detailBusy}
                onClick={() => setConfirmClearChat(true)}
              >
                Очистить чат
              </button>
              <button
                type="button"
                className="btn btn-ghost !rounded-xl !px-2.5 !py-1 text-xs"
                onClick={() => setDetail(null)}
              >
                Закрыть
              </button>
            </div>
          </div>

          <div className="admin-danger-zone mt-5 flex flex-wrap items-center justify-between gap-3 !rounded-xl !p-4">
            <div>
              <p className="text-sm font-semibold text-[var(--danger)]">Удаление комнаты</p>
              <p className="mt-0.5 text-xs text-white/45">Комната и её данные будут удалены без возможности восстановления.</p>
            </div>
            <button
              type="button"
              className="btn !rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/[.08] text-sm text-[var(--danger)] hover:bg-[var(--danger)]/[.16]"
              disabled={detailBusy || busyId === detail.id}
              onClick={() => setConfirmDelete(detail)}
            >
              Удалить комнату
            </button>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <ClubFieldsPanel key={detail.id} detail={detail} onUpdated={(room) => setDetail(room)} />
            <section className="space-y-3">
              <h3 className="text-xs uppercase tracking-wider text-[var(--muted)]">
                Мьюты ({detail.mutes.length})
              </h3>
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void setMute(muteNick, false);
                }}
              >
                <input
                  className="input max-w-xs flex-1"
                  placeholder="никнейм для мьюта…"
                  value={muteNick}
                  onChange={(e) => setMuteNick(e.target.value)}
                  disabled={detailBusy}
                />
                <button
                  type="submit"
                  className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-xs"
                  disabled={detailBusy || !muteNick.trim()}
                >
                  Замьютить
                </button>
              </form>
              {detail.mutes.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Мьютов нет</p>
              ) : (
                <ul className="space-y-2">
                  {detail.mutes.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[.06] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">@{m.nickname}</p>
                        <p className="text-xs text-[var(--muted)]">
                          {formatDateTime(m.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost !rounded-xl !px-2.5 !py-1 text-xs"
                        disabled={detailBusy}
                        onClick={() => void setMute(m.nickname, true)}
                      >
                        Размьютить
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="text-xs uppercase tracking-wider text-[var(--muted)]">
                Чат ({detail.messages.length})
              </h3>
              {detail.messages.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Сообщений нет</p>
              ) : (
                <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {detail.messages.map((m) => (
                    <li
                      key={m.id}
                      className="rounded-xl border border-white/[.06] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-[var(--muted)]">
                        <span className="font-medium text-[var(--fg)]">@{m.sender}</span>
                        <span>{formatDateTime(m.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-sm text-[var(--muted-2)]">{m.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RoomOnlineSparkline({
  points,
}: {
  points: Array<{ hour: string; viewers: number; rooms: number }>;
}) {
  const w = 320;
  const h = 48;
  const max = Math.max(1, ...points.map((p) => p.viewers));
  const barW = Math.max(2, w / Math.max(points.length, 1) - 1);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 h-12 w-full max-w-md" aria-hidden>
      {points.map((p, i) => {
        const bh = Math.max(2, (p.viewers / max) * (h - 4));
        return (
          <rect
            key={p.hour}
            x={i * (barW + 1)}
            y={h - bh}
            width={barW}
            height={bh}
            className="fill-[var(--accent)] opacity-80"
          />
        );
      })}
    </svg>
  );
}

function ClubFieldsPanel({
  detail,
  onUpdated,
}: {
  detail: AdminRoomDetail;
  onUpdated: (room: AdminRoomDetail) => void;
}) {
  const [franchise, setFranchise] = useState(detail.clubFranchise || "");
  const [schedule, setSchedule] = useState(detail.clubSchedule || "");
  const [isClub, setIsClub] = useState(Boolean(detail.isClub));
  const [listed, setListed] = useState(Boolean(detail.clubListed));
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/rooms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: detail.id,
          action: "set_club",
          isClub,
          clubFranchise: franchise || null,
          clubSchedule: schedule || null,
          clubListed: listed,
        }),
      });
      const data = (await res.json()) as { room?: AdminRoomDetail };
      if (data.room) onUpdated(data.room);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-white/[.06] p-3">
      <h3 className="text-xs uppercase tracking-wider text-[var(--muted)]">Клуб</h3>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isClub} onChange={(e) => setIsClub(e.target.checked)} />
        Клубная комната
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} />
        Показывать на /clubs
      </label>
      <input
        className="input text-sm"
        placeholder="Франшиза"
        value={franchise}
        onChange={(e) => setFranchise(e.target.value)}
      />
      <input
        className="input text-sm"
        placeholder="Расписание"
        value={schedule}
        onChange={(e) => setSchedule(e.target.value)}
      />
      <button
        type="button"
        className="btn btn-ghost text-xs"
        disabled={busy}
        onClick={() => void save()}
      >
        Сохранить клуб
      </button>
    </section>
  );
}
