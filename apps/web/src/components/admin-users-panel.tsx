"use client";

import { useCallback, useMemo, useState } from "react";
import { UserAvatar } from "@/components/user-avatar";
import type { AdminUserRow, BanAuditRow } from "@/lib/admin/types";

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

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

export function AdminUsersPanel({
  initialUsers,
  initialBanAudit,
  meId,
  canManageRoles,
}: {
  initialUsers: AdminUserRow[];
  initialBanAudit: BanAuditRow[];
  meId: string;
  canManageRoles: boolean;
}) {
  const [users, setUsers] = useState(initialUsers);
  const [banAudit, setBanAudit] = useState(initialBanAudit);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<AdminUserRow | null>(null);
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);
  const [adultTarget, setAdultTarget] = useState<AdminUserRow | null>(null);

  const adminCount = useMemo(
    () => users.filter((u) => u.role === "admin").length,
    [users],
  );

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.displayName?.toLowerCase().includes(q) ?? false),
    );
  }, [users, query]);

  const patchUser = useCallback(
    async (userId: string, body: Record<string, unknown>) => {
      setBusyId(userId);
      setError(null);
      try {
        const res = await fetch("/api/admin/users", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, ...body }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          user?: AdminUserRow;
          banAudit?: BanAuditRow;
          message?: string;
          error?: string;
        };
        if (!res.ok || !data.user) {
          throw new Error(data.message || data.error || "Ошибка обновления");
        }
        setUsers((prev) => prev.map((u) => (u.id === data.user!.id ? data.user! : u)));
        if (data.banAudit) {
          setBanAudit((prev) => [data.banAudit!, ...prev]);
        }
        return data.user;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Ошибка";
        setError(msg);
        return null;
      } finally {
        setBusyId(null);
      }
    },
    [],
  );

  async function submitPassword() {
    if (!passwordTarget) return;
    setPasswordMsg(null);
    if (password !== passwordConfirm) {
      setPasswordMsg("Пароли не совпадают");
      return;
    }
    const updated = await patchUser(passwordTarget.id, { password });
    if (updated) {
      setPasswordTarget(null);
      setPassword("");
      setPasswordConfirm("");
    }
  }

  return (
    <div className="mt-6 space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <label className="block max-w-md space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Поиск (username / email)</span>
              <input
                className="input"
                type="search"
                placeholder="@username или email…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
              />
            </label>
            <p className="text-sm text-[var(--muted)]">
              {filteredUsers.length}
              {query.trim() ? ` из ${users.length}` : ""} пользователей · {adminCount} админ
              {adminCount === 1 ? "" : adminCount < 5 ? "а" : "ов"}
            </p>
          </div>
          {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.06] text-xs uppercase tracking-wider text-[var(--muted)]">
                <th className="px-4 py-3 font-medium">Пользователь</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Роль</th>
                <th className="px-4 py-3 font-medium">Создан</th>
                <th className="px-4 py-3 font-medium">Статус</th>
                <th className="px-4 py-3 font-medium text-right">Действия</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[var(--muted)]">
                    Никого не найдено
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isSelf = u.id === meId;
                  const isAdmin = u.role === "admin";
                  const isModerator = u.role === "moderator";
                  const busy = busyId === u.id;
                  const lastAdmin = isAdmin && adminCount <= 1;

                  return (
                    <tr
                      key={u.id}
                      className="border-b border-white/[.04] last:border-0 hover:bg-white/[.02]"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <UserAvatar username={u.username} avatarUrl={u.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold">
                              @{u.username}
                              {isSelf ? (
                                <span className="ml-1.5 text-xs font-normal text-[var(--muted)]">
                                  (вы)
                                </span>
                              ) : null}
                            </p>
                            {u.displayName && u.displayName !== u.username ? (
                              <p className="truncate text-xs text-[var(--muted)]">{u.displayName}</p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--muted-2)]">{u.email}</td>
                      <td className="px-4 py-3">
                        {isAdmin ? (
                          <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)]">
                            admin
                          </span>
                        ) : isModerator ? (
                          <span className="rounded-md bg-white/[.08] px-2 py-0.5 text-xs font-semibold text-[var(--fg)]">
                            mod
                          </span>
                        ) : (
                          <span className="text-[var(--muted)]">user</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--muted)]">{formatDate(u.createdAt)}</td>
                      <td className="px-4 py-3">
                        {u.banned ? (
                          <span className="text-xs font-semibold text-[var(--danger)]">бан</span>
                        ) : (
                          <span className="text-xs text-[var(--success)]">ок</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            className="btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs"
                            disabled={busy}
                            onClick={() => {
                              setPasswordTarget(u);
                              setPassword("");
                              setPasswordConfirm("");
                              setPasswordMsg(null);
                              setError(null);
                            }}
                          >
                            Пароль
                          </button>
                          <button
                            type="button"
                            className={
                              u.adultContent
                                ? "btn !rounded-lg !px-2.5 !py-1 text-xs font-semibold text-[var(--danger)] shadow-[0_0_14px_color-mix(in_oklab,var(--danger)_55%,transparent)] ring-1 ring-[var(--danger)]/60 bg-[var(--danger)]/15"
                                : "btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs text-[var(--muted)]"
                            }
                            disabled={busy}
                            title={
                              u.adultContent
                                ? "18+ включён — доступ к хентаю"
                                : "18+ выключен"
                            }
                            onClick={() => {
                              setAdultTarget(u);
                              setError(null);
                            }}
                          >
                            18+
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs"
                            disabled={
                              busy ||
                              isSelf ||
                              (u.banned === false && lastAdmin) ||
                              (!canManageRoles && isAdmin)
                            }
                            title={
                              isSelf
                                ? "Нельзя заблокировать себя"
                                : !canManageRoles && isAdmin
                                  ? "Нельзя заблокировать администратора"
                                  : lastAdmin && !u.banned
                                    ? "Последний админ"
                                    : undefined
                            }
                            onClick={() => void patchUser(u.id, { banned: !u.banned })}
                          >
                            {u.banned ? "Разбан" : "Бан"}
                          </button>
                          {canManageRoles ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs"
                                disabled={busy || isAdmin || isSelf}
                                title={isAdmin ? "Уже админ" : isSelf ? "Не себя" : undefined}
                                onClick={() => void patchUser(u.id, { role: "moderator" })}
                              >
                                Мод
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost !rounded-lg !px-2.5 !py-1 text-xs"
                                disabled={busy || (isAdmin ? isSelf || lastAdmin : false)}
                                title={
                                  isAdmin && isSelf
                                    ? "Нельзя снять админку с себя"
                                    : isAdmin && lastAdmin
                                      ? "Последний админ"
                                      : undefined
                                }
                                onClick={() =>
                                  void patchUser(u.id, {
                                    role: isAdmin ? "user" : isModerator ? "user" : "admin",
                                  })
                                }
                              >
                                {isAdmin ? "Снять админ" : isModerator ? "Снять мод" : "Админ"}
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="section-title !text-xl">
          <span className="section-bar" />
          Журнал банов
        </h2>
        <p className="text-sm text-[var(--muted)]">Кто кого забанил / разбанил и когда</p>
        <div className="overflow-x-auto rounded-2xl border border-[var(--card-border)] bg-[var(--card)]">
          <table className="w-full min-w-[560px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.06] text-xs uppercase tracking-wider text-[var(--muted)]">
                <th className="px-4 py-3 font-medium">Когда</th>
                <th className="px-4 py-3 font-medium">Кто</th>
                <th className="px-4 py-3 font-medium">Кому</th>
                <th className="px-4 py-3 font-medium">Действие</th>
              </tr>
            </thead>
            <tbody>
              {banAudit.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[var(--muted)]">
                    Пока пусто
                  </td>
                </tr>
              ) : (
                banAudit.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-white/[.04] last:border-0 hover:bg-white/[.02]"
                  >
                    <td className="px-4 py-3 text-[var(--muted)]">{formatDateTime(row.createdAt)}</td>
                    <td className="px-4 py-3 font-medium">@{row.actorUsername}</td>
                    <td className="px-4 py-3">@{row.targetUsername}</td>
                    <td className="px-4 py-3">
                      {row.action === "ban" ? (
                        <span className="text-xs font-semibold text-[var(--danger)]">бан</span>
                      ) : (
                        <span className="text-xs font-semibold text-[var(--success)]">разбан</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {passwordTarget ? (
        <div
          className="fixed inset-0 z-[900] flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-pass-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPasswordTarget(null);
          }}
        >
          <div className="card-panel w-full max-w-md space-y-4 p-6">
            <div>
              <h2 id="admin-pass-title" className="font-logo text-xl font-bold">
                Новый пароль
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Для @{passwordTarget.username}. Пароль не логируется и не сохраняется в открытом виде.
              </p>
            </div>
            <label className="block space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Пароль</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
              />
            </label>
            <label className="block space-y-1.5 text-sm">
              <span className="text-[var(--muted)]">Повтор</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
              />
            </label>
            {passwordMsg || error ? (
              <p className="text-sm text-[var(--danger)]">{passwordMsg || error}</p>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost !rounded-xl"
                onClick={() => setPasswordTarget(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn btn-primary !rounded-xl"
                disabled={busyId === passwordTarget.id || !password}
                onClick={() => void submitPassword()}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {adultTarget ? (
        <div
          className="fixed inset-0 z-[900] flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-adult-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdultTarget(null);
          }}
        >
          <div className="card-panel w-full max-w-sm space-y-4 p-5">
            <div>
              <h2 id="admin-adult-title" className="font-logo text-xl font-bold">
                Доступ 18+
              </h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Для @{adultTarget.username}. Открывает раздел /hentai (тайтлы 18+ с озвучкой и дополнительные источники).
              </p>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--card-border)] bg-[#ffffff06] px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Контент 18+</p>
                <p className="text-xs text-[var(--muted)]">
                  {adultTarget.adultContent ? "Сейчас включён" : "Сейчас выключен"}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={adultTarget.adultContent}
                disabled={busyId === adultTarget.id}
                className={
                  adultTarget.adultContent
                    ? "relative h-7 w-12 shrink-0 rounded-full bg-[var(--danger)] shadow-[0_0_12px_color-mix(in_oklab,var(--danger)_50%,transparent)] transition"
                    : "relative h-7 w-12 shrink-0 rounded-full bg-white/15 transition"
                }
                onClick={() => {
                  const next = !adultTarget.adultContent;
                  void patchUser(adultTarget.id, { adultContent: next }).then((updated) => {
                    if (updated) setAdultTarget(updated);
                  });
                }}
              >
                <span
                  className={
                    adultTarget.adultContent
                      ? "absolute top-0.5 left-[1.4rem] h-6 w-6 rounded-full bg-white transition"
                      : "absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white/80 transition"
                  }
                  aria-hidden
                />
              </button>
            </div>
            {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-ghost !rounded-xl"
                onClick={() => setAdultTarget(null)}
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
