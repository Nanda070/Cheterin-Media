"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  initial: {
    profilePinnedQuote: string | null;
    profilePinnedTitle: string | null;
    profilePinnedSlug: string | null;
    profileAccent: string | null;
    profileBannerUrl: string | null;
    profileCardSkin?: string;
    listActivityVisible?: string;
    profilePinnedPartyKind?: string | null;
    profilePinnedPartyRef?: string | null;
  };
  onFeedback?: (message: string, error?: boolean) => void;
};

export function PublicProfileSettings({ initial, onFeedback }: Props) {
  const router = useRouter();
  const bannerRef = useRef<HTMLInputElement>(null);
  const [quote, setQuote] = useState(initial.profilePinnedQuote || "");
  const [title, setTitle] = useState(initial.profilePinnedTitle || "");
  const [slug, setSlug] = useState(initial.profilePinnedSlug || "");
  const [accent, setAccent] = useState(initial.profileAccent || "");
  const [bannerUrl, setBannerUrl] = useState(initial.profileBannerUrl);
  const [cardSkin, setCardSkin] = useState(initial.profileCardSkin || "poster");
  const [listActivityVisible, setListActivityVisible] = useState(
    initial.listActivityVisible || "friends",
  );
  const [partyKind, setPartyKind] = useState(initial.profilePinnedPartyKind || "");
  const [partyRef, setPartyRef] = useState(initial.profilePinnedPartyRef || "");
  const [busy, setBusy] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    setError(null);
    const accentTrim = accent.trim();
    if (accentTrim && !/^#[0-9A-Fa-f]{6}$/.test(accentTrim)) {
      setError("Акцент: формат #RRGGBB");
      setBusy(false);
      return;
    }
    try {
      const res = await fetch("/api/settings/profile-public", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pinnedQuote: quote,
          pinnedTitle: title,
          pinnedSlug: slug,
          accent: accentTrim || null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        const err =
          data.error === "quote_too_long"
            ? "Цитата: макс. 280 символов"
            : data.error === "title_too_long"
              ? "Название: макс. 120 символов"
              : data.error === "bad_accent"
                ? "Акцент: формат #RRGGBB"
                : "Не удалось сохранить";
        setError(err);
        onFeedback?.(err, true);
        return;
      }
      const sec = await fetch("/api/settings/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileCardSkin: cardSkin,
          listActivityVisible,
          profilePinnedPartyKind: partyKind || null,
          profilePinnedPartyRef: partyRef || null,
        }),
      });
      if (!sec.ok) {
        setError("Не удалось сохранить расширенные настройки");
        return;
      }
      setMsg("Сохранено");
      onFeedback?.("Публичный профиль сохранён");
      router.refresh();
    } catch {
      setError("Ошибка сети");
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBusy(false);
    }
  }

  async function uploadBanner(file: File) {
    setBannerBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("banner", file);
    try {
      const res = await fetch("/api/profile/banner", { method: "POST", body: fd });
      const data = (await res.json()) as { error?: string; profileBannerUrl?: string };
      if (!res.ok) {
        const err =
          data.error === "too_large"
            ? "Баннер: максимум 2 МБ"
            : data.error === "only_images"
              ? "Только JPG, PNG, WEBP, GIF"
              : "Не удалось загрузить баннер";
        setError(err);
        onFeedback?.(err, true);
        return;
      }
      if (data.profileBannerUrl) setBannerUrl(data.profileBannerUrl);
      setMsg("Баннер обновлён");
      onFeedback?.("Баннер обновлён");
      router.refresh();
    } catch {
      setError("Ошибка сети");
      onFeedback?.("Ошибка сети", true);
    } finally {
      setBannerBusy(false);
    }
  }

  async function clearBanner() {
    setBannerBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/profile-public", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearBanner: true }),
      });
      if (!res.ok) {
        setError("Не удалось убрать баннер");
        return;
      }
      setBannerUrl(null);
      setMsg("Баннер убран");
      onFeedback?.("Баннер убран");
      router.refresh();
    } catch {
      setError("Ошибка сети");
    } finally {
      setBannerBusy(false);
    }
  }

  return (
    <div className="mt-10 rounded-2xl border border-white/[.07] bg-white/[.02] p-6 sm:p-7">
      <div className="space-y-2">
        <p className="font-logo text-lg font-bold text-[var(--muted-2)]">Профиль публичный</p>
        <p className="text-sm leading-relaxed text-[var(--muted)]">
          Закреплённый тайтл, цитата, акцент и баннер на странице профиля.
        </p>
      </div>

      <div className="mt-6 space-y-5">
        <label className="block space-y-2 text-sm">
          <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Закреплённая цитата
          </span>
          <textarea
            className="input min-h-20 resize-y"
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            maxLength={280}
            placeholder="Любимая фраза или мысль…"
          />
        </label>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block space-y-2 text-sm">
            <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
              Закреплённый тайтл
            </span>
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="Название аниме"
            />
          </label>
          <label className="block space-y-2 text-sm">
            <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
              Slug тайтла
            </span>
            <input
              className="input"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              maxLength={160}
              placeholder="naruto"
            />
          </label>
        </div>

        <label className="block space-y-2 text-sm">
          <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
            Акцент (#RRGGBB)
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <input
              className="input max-w-[9rem] font-mono"
              value={accent}
              onChange={(e) => setAccent(e.target.value)}
              placeholder="#e11d48"
              maxLength={7}
            />
            {/^#[0-9A-Fa-f]{6}$/.test(accent.trim()) ? (
              <span
                className="h-8 w-8 rounded-lg border border-white/15"
                style={{ background: accent.trim() }}
                aria-hidden
              />
            ) : null}
          </div>
        </label>

        <div className="space-y-3">
          <p className="text-[13px] font-medium tracking-wide text-[var(--muted)]">Баннер</p>
          <p className="text-xs text-[var(--muted)]">JPG, PNG, WEBP или GIF · до 2 МБ</p>
          <input
            ref={bannerRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadBanner(f);
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn btn-ghost !rounded-xl !px-4 !py-2.5 text-sm"
              disabled={bannerBusy}
              onClick={() => bannerRef.current?.click()}
            >
              {bannerBusy ? "…" : bannerUrl ? "Заменить баннер" : "Загрузить баннер"}
            </button>
            {bannerUrl ? (
              <button
                type="button"
                className="btn btn-ghost !rounded-xl !px-4 !py-2.5 text-sm"
                disabled={bannerBusy}
                onClick={() => void clearBanner()}
              >
                Убрать
              </button>
            ) : null}
          </div>
          {bannerUrl ? (
            <div className="mt-1 h-16 max-w-md overflow-hidden rounded-xl border border-white/[.08]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={bannerUrl} alt="" className="h-full w-full object-cover" />
            </div>
          ) : null}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block space-y-2 text-sm">
            <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
              Сетка «Просмотрено»
            </span>
            <select
              className="input"
              value={cardSkin}
              onChange={(e) => setCardSkin(e.target.value)}
            >
              <option value="poster">Постеры</option>
              <option value="compact">Компактная</option>
            </select>
          </label>
          <label className="block space-y-2 text-sm">
            <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
              Активность списков
            </span>
            <select
              className="input"
              value={listActivityVisible}
              onChange={(e) => setListActivityVisible(e.target.value)}
            >
              <option value="private">Только я</option>
              <option value="friends">Друзья</option>
              <option value="followers">Друзья и подписчики</option>
              <option value="public">Все</option>
            </select>
          </label>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block space-y-2 text-sm">
            <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
              Закрепить party
            </span>
            <select
              className="input"
              value={partyKind}
              onChange={(e) => setPartyKind(e.target.value)}
            >
              <option value="">—</option>
              <option value="room">Комната</option>
              <option value="drop">Drop Night</option>
            </select>
          </label>
          <label className="block space-y-2 text-sm">
            <span className="text-[13px] font-medium tracking-wide text-[var(--muted)]">
              Код / publicId
            </span>
            <input
              className="input font-mono"
              value={partyRef}
              onChange={(e) => setPartyRef(e.target.value)}
              placeholder="ABC123 или drop-id"
            />
          </label>
        </div>

        <button
          type="button"
          className="btn btn-primary !rounded-xl !px-5"
          disabled={busy}
          onClick={() => void save()}
        >
          {busy ? "Сохранение…" : "Сохранить публичный профиль"}
        </button>

        {msg ? <p className="text-sm text-[var(--success)]">{msg}</p> : null}
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      </div>
    </div>
  );
}
