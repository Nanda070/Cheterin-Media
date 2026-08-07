"use client";

import { useEffect, useState } from "react";

export function FollowButton({
  username,
  viewerLoggedIn,
}: {
  username: string;
  viewerLoggedIn: boolean;
}) {
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!viewerLoggedIn) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    void fetch(`/api/follows?username=${encodeURIComponent(username)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { following?: boolean };
      })
      .then((data) => {
        if (cancelled) return;
        setFollowing(Boolean(data?.following));
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [username, viewerLoggedIn]);

  async function toggle() {
    if (!viewerLoggedIn || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/follows", {
        method: following ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      if (res.ok) setFollowing(!following);
    } finally {
      setBusy(false);
    }
  }

  if (!viewerLoggedIn || !loaded) return null;

  return (
    <button
      type="button"
      className={`btn !rounded-xl self-start ${following ? "btn-ghost" : "btn-primary"}`}
      disabled={busy}
      onClick={() => void toggle()}
    >
      {busy ? "…" : following ? "Отписаться" : "Подписаться"}
    </button>
  );
}
