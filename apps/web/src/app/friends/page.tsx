"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { posterSrc } from "@/lib/media";
type FriendItem = {
  id: string;
  status: string;
  direction: string;
  user: { id: string; username: string; displayName: string | null } | null;
};

type FollowItem = {
  id: string;
  user: { id: string; username: string; displayName: string | null } | null;
};

type FeedItem = {
  userId: string;
  username: string;
  displayName: string | null;
  slug: string;
  title: string;
  poster: string | null;
  episode: number;
  seconds: number;
  updatedAt: string;
  source: string;
};

type Tab = "friends" | "follows" | "feed";

export default function FriendsPage() {
  const [tab, setTab] = useState<Tab>("friends");
  const [items, setItems] = useState<FriendItem[]>([]);
  const [follows, setFollows] = useState<FollowItem[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [username, setUsername] = useState("");
  const [followUsername, setFollowUsername] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function reloadFriends() {
    const res = await fetch("/api/friends");
    if (res.status === 401) {
      setError("auth");
      return;
    }
    const data = await res.json();
    setItems(data.items || []);
    setError(null);
  }

  async function reloadFollows() {
    const res = await fetch("/api/follows");
    if (res.status === 401) return;
    const data = await res.json();
    const list = (data.following || data.items || []) as FollowItem[];
    setFollows(list);
  }

  async function reloadFeed() {
    const res = await fetch("/api/friends/feed");
    if (res.status === 401) return;
    const data = await res.json();
    setFeed(data.items || []);
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      void reloadFriends();
      void reloadFollows();
      void reloadFeed();
    });
    return () => {
      cancelled = true;
    };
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
    await reloadFriends();
  }

  async function followUser() {
    const res = await fetch("/api/follows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: followUsername }),
    });
    if (!res.ok) {
      setError("not_found");
      return;
    }
    setFollowUsername("");
    await reloadFollows();
    await reloadFeed();
  }

  async function accept(id: string) {
    await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "accept", id }),
    });
    await reloadFriends();
    await reloadFeed();
  }

  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl md:!text-4xl">
        <span className="section-bar" />
        Друзья
      </h1>
      <p className="section-sub">Заявки, подписки и лента активности</p>

      <div className="mt-6 flex flex-wrap gap-2">
        {(
          [
            ["friends", "Друзья"],
            ["follows", "Подписки"],
            ["feed", "Лента"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
              tab === id
                ? "bg-[var(--accent)] text-white"
                : "bg-white/[.04] text-[var(--muted)] hover:text-white"
            }`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error === "auth" ? (
        <div className="card-panel mt-6 p-6 text-sm text-[var(--muted)]">
          <Link href="/login" className="text-[var(--accent)] hover:underline">
            Войди
          </Link>
          , чтобы добавлять друзей.
        </div>
      ) : (
        <>
          {tab === "friends" ? (
            <>
              <div className="mb-6 mt-6 flex max-w-md gap-2">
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
                      <Link href={`/u/${item.user?.username}`} className="font-semibold hover:text-[var(--accent)]">
                        @{item.user?.username}
                      </Link>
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
          ) : null}

          {tab === "follows" ? (
            <>
              <div className="mb-6 mt-6 flex max-w-md gap-2">
                <input
                  className="input"
                  placeholder="Юзернейм для подписки"
                  value={followUsername}
                  onChange={(e) => setFollowUsername(e.target.value)}
                />
                <button type="button" className="btn btn-primary" onClick={() => void followUser()}>
                  Подписаться
                </button>
              </div>
              <div className="space-y-3">
                {follows.map((item) => (
                  <div key={item.id} className="card-panel p-4">
                    <Link href={`/u/${item.user?.username}`} className="font-semibold hover:text-[var(--accent)]">
                      @{item.user?.username}
                    </Link>
                    {item.user?.displayName ? (
                      <p className="text-sm text-[var(--muted)]">{item.user.displayName}</p>
                    ) : null}
                  </div>
                ))}
                {!follows.length ? (
                  <p className="text-[var(--muted)]">Подписок пока нет.</p>
                ) : null}
              </div>
            </>
          ) : null}

          {tab === "feed" ? (
            <section className="mt-6 space-y-4">
              <h2 className="font-logo text-xl font-bold">Друзья смотрят</h2>
              {feed.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {feed.map((item, i) => (
                    <Link
                      key={`${item.userId}-${item.slug}-${item.episode}-${i}`}
                      href={`/watch/${item.slug}/${item.episode}`}
                      className="card-panel flex gap-3 p-3 transition hover:border-[var(--accent)]/40"
                    >
                      <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--background-second)]">
                        {item.poster ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={posterSrc(item.poster)} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-[var(--accent)]">@{item.username}</p>
                        <p className="line-clamp-2 font-semibold">{item.title}</p>
                        <p className="mt-1 text-sm text-[var(--muted)]">
                          эп {item.episode}
                          {item.seconds > 0 ? ` · ${Math.floor(item.seconds / 60)} мин` : ""}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-[var(--muted)]">
                  Лента пуста — добавь друзей или подпишись на пользователей с открытой активностью.
                </p>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
