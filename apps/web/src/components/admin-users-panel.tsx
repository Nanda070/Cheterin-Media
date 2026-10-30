"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  initialUsers = [],
  initialBanAudit = [],
  meId,
  canManageRoles,
  canResetPasswords = canManageRoles,
}: {
  initialUsers?: AdminUserRow[];
  initialBanAudit?: BanAuditRow[];
  meId: string;
  canManageRoles: boolean;
  canResetPasswords?: boolean;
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
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [impersonateMsg, setImpersonateMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialUsers.length > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/users");
        const data = (await res.json()) as {
          users?: AdminUserRow[];
          banAudit?: BanAuditRow[];
        };
        if (!res.ok || cancelled) return;
        setUsers(data.users || []);
        setBanAudit(data.banAudit || []);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialUsers.length]);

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

  async function impersonate(username: string) {
    setImpersonateMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/impersonate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        note?: string;
        href?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.message || data.error || "Ошибка");
      }
      setImpersonateMsg(
        `Режим «глазами юзера» для @${username} (только чтение). ${data.note || ""}`,
      );
      if (data.href) {
        window.location.assign(data.href);
        return;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    }
  }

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
            {impersonateMsg ? (
              <p className="text-sm text-[var(--accent)]">{impersonateMsg}</p>
            ) : null}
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
                            Админ
                          </span>
                        ) : isModerator ? (
                          <span className="rounded-md bg-white/[.08] px-2 py-0.5 text-xs font-semibold text-[var(--fg)]">
                            Мод
                          </span>
                        ) : (
                          <span className="text-[var(--muted)]">Юзер</span>
                        )}
                        {u.valqauymAdmin ? (
                          <span className="ml-1.5 rounded-md bg-[#ff4655]/15 px-2 py-0.5 text-xs font-semibold text-[#ff4655]">
                            VALQAUYM
                          </span>
                        ) : null}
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
                        <div className="relative flex justify-end">
                          <button
                            type="button"
                            className="btn btn-ghost !rounded-lg !px-2.5 !py-1 text-base leading-none"
                            aria-label={`Действия для @${u.username}`}
                            aria-expanded={openMenuId === u.id}
                            aria-haspopup="menu"
                            disabled={busy}
                            onClick={() => {
                              setOpenMenuId((current) => (current === u.id ? null : u.id));
                            }}
                          >
                            ⋯
                          </button>
                          {openMenuId === u.id ? (
                            <div
                              className="absolute right-0 top-full z-20 mt-1 min-w-[13.5rem] rounded-xl border border-white/[.12] bg-[#111] p-1 shadow-2xl"
                              role="menu"
                            >
                              {canResetPasswords && !(u.role === "admin" && u.id !== meId) ? (
<button
                                type="button"
                                className="w-full whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[.06]"
                                onClick={() => {
                                  setPasswordTarget(u);
                                  setPassword("");
                                  setPasswordConfirm("");
                                  setPasswordMsg(null);
                                  setError(null);
                                  setOpenMenuId(null);
                                }}
                              >
                                Сменить пароль
                              </button>
                              ) : null}
                              {canManageRoles && !isSelf ? (
                                <button
                                  type="button"
                                  className="w-full whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[.06]"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    void impersonate(u.username);
                                  }}
                                >
                                  Глазами юзера
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="w-full whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger)]/[.08]"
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
                                onClick={() => {
                                  setOpenMenuId(null);
                                  void patchUser(u.id, { banned: !u.banned });
                                }}
                              >
                                {u.banned ? "Разблокировать" : "Заблокировать"}
                              </button>
                              <button
                                type="button"
                                className="w-full whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[.06]"
                                disabled={busyId === u.id}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  void patchUser(u.id, {
                                    commentsShadowBanned: !u.commentsShadowBanned,
                                  });
                                }}
                              >
                                {u.commentsShadowBanned
                                  ? "Снять SB-Комментариев"
                                  : "SB-Комментариев"}
                              </button>
                              {canManageRoles ? (
                                <>
                                  <button
                                    type="button"
                                    className="w-full whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[.06]"
                                    disabled={busy || isAdmin || isSelf}
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      void patchUser(u.id, { role: "moderator" });
                                    }}
                                  >
                                    Назначить модератором
                                  </button>
                                  <button
                                    type="button"
                                    className="w-full whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-white/[.06]"
                                    disabled={busy || (isAdmin ? isSelf || lastAdmin : false)}
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      void patchUser(u.id, {
                                        role: isAdmin ? "user" : isModerator ? "user" : "admin",
                                      });
                                    }}
                                  >
                                    {isAdmin
                                      ? "Снять администратора"
                                      : isModerator
                                        ? "Снять модератора"
                                        : "Назначить админом"}
                                  </button>
                                </>
                              ) : null}
                            </div>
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
    </div>
  );
}
