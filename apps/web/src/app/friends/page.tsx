"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type FriendItem = {
  id: string;
  status: string;
  direction: string;
  user: { id: string; username: string; displayName: string | null } | null;
};

export default function FriendsPage() {
  const [items, setItems] = useState<FriendItem[]>([]);
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const res = await fetch("/api/friends");
    if (res.status === 401) {
      setError("auth");
      return;
    }
    const data = await res.json();
    setItems(data.items || []);
    setError(null);
  }

  useEffect(() => {
    void reload();
  }, []);

  async function addFriend() {
    const res = await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });
    if (!res.ok) {
      setError("not_found");
      return;
    }
    setUsername("");
    await reload();
  }

  async function accept(id: string) {
    await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "accept", id }),
    });
    await reload();
  }

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl md:!text-4xl">
        <span className="section-bar" />
        Друзья
      </h1>
      <p className="section-sub">Заявки и список друзей</p>

      {error === "auth" ? (
        <div className="card-panel p-6 text-sm text-[var(--muted)]">
          <Link href="/login" className="text-[var(--accent)] hover:underline">
            Войди
          </Link>
          , чтобы добавлять друзей.
        </div>
      ) : (
        <>
          <div className="mb-6 flex max-w-md gap-2">
            <input
              className="input"
              placeholder="Юзернейм"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <button type="button" className="btn btn-primary" onClick={() => void addFriend()}>
              Добавить
            </button>
          </div>
          {error === "not_found" ? (
            <p className="mb-4 text-sm text-[var(--danger)]">Пользователь не найден</p>
          ) : null}
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="card-panel flex items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="font-semibold">@{item.user?.username}</p>
                  <p className="text-sm text-[var(--muted)]">
                    {item.status}
                    {item.direction === "in" ? " · входящая" : " · исходящая"}
                  </p>
                </div>
                {item.status === "pending" && item.direction === "in" ? (
                  <button
                    type="button"
                    className="btn btn-primary px-3 py-2 text-sm"
                    onClick={() => void accept(item.id)}
                  >
                    Принять
                  </button>
                ) : null}
              </div>
            ))}
            {!items.length ? <p className="text-[var(--muted)]">Пока никого нет.</p> : null}
          </div>
        </>
      )}
    </div>
  );
}
