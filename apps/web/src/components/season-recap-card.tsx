"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type RecapData = {
  month: string;
  episodesWatched: number;
  uniqueTitles: number;
  hoursWatched: number;
  topGenres: Array<{ name: string; count: number }>;
  username: string;
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function renderRecapCard(data: RecapData): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0a0a0a");
  bg.addColorStop(0.5, "#121018");
  bg.addColorStop(1, "#1a1020");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#f5f5f5";
  ctx.font = "800 54px Montserrat Alternates, Montserrat, sans-serif";
  ctx.fillText("Chet", 72, 96);
  ctx.fillStyle = "#e85d4c";
  ctx.fillText("Media", 72 + ctx.measureText("Chet").width, 96);

  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "600 28px Manrope, sans-serif";
  ctx.fillText("ИТОГИ МЕСЯЦА", 72, 180);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 52px Montserrat Alternates, Montserrat, sans-serif";
  ctx.fillText(data.month, 72, 250);

  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.font = "500 24px Manrope, sans-serif";
  ctx.fillText(`@${data.username}`, 72, 295);

  const stats = [
    { label: "серий", value: String(data.episodesWatched) },
    { label: "часов", value: String(data.hoursWatched) },
    { label: "тайтлов", value: String(data.uniqueTitles) },
  ];

  let y = 380;
  for (const s of stats) {
    roundRect(ctx, 72, y, W - 144, 120, 24);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.fillStyle = "#e85d4c";
    ctx.font = "800 56px Montserrat Alternates, sans-serif";
    ctx.fillText(s.value, 100, y + 78);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "600 26px Manrope, sans-serif";
    ctx.fillText(s.label, 100 + ctx.measureText(s.value).width + 20, y + 78);
    y += 140;
  }

  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = "600 24px Manrope, sans-serif";
  ctx.fillText("Топ жанры", 72, y + 40);

  y += 80;
  const genres = data.topGenres.slice(0, 4);
  if (!genres.length) {
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.font = "500 22px Manrope, sans-serif";
    ctx.fillText("Пока мало данных", 72, y);
  } else {
    for (const g of genres) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 32px Manrope, sans-serif";
      ctx.fillText(g.name, 72, y);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.font = "500 22px Manrope, sans-serif";
      ctx.fillText(`×${g.count}`, 72 + ctx.measureText(g.name).width + 16, y);
      y += 48;
    }
  }

  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.font = "500 22px Manrope, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("chetmedia.com", W - 72, H - 48);

  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), "image/png");
  });
}

export function SeasonRecapCard() {
  const [data, setData] = useState<RecapData | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const blobRef = useRef<Blob | null>(null);

  useEffect(() => {
    void fetch("/api/recap/monthly")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((json: RecapData | null) => {
        setData(json);
        setBusy(false);
      })
      .catch(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    void renderRecapCard(data).then((blob) => {
      if (cancelled || !blob) return;
      blobRef.current = blob;
      objectUrl = URL.createObjectURL(blob);
      setPreview(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [data]);

  const download = useCallback(() => {
    if (!blobRef.current || !data) return;
    const href = URL.createObjectURL(blobRef.current);
    const a = document.createElement("a");
    a.href = href;
    a.download = `chetmedia-recap-${data.month.replace(/\s+/g, "-")}.png`;
    a.click();
    URL.revokeObjectURL(href);
  }, [data]);

  const share = useCallback(async () => {
    if (!blobRef.current || !data) return;
    const file = new File([blobRef.current], "chetmedia-recap.png", { type: "image/png" });
    const text = `Мой ${data.month} на ChetMedia: ${data.episodesWatched} серий, ${data.hoursWatched} ч`;
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Итоги · ${data.month}`,
          text,
          url: typeof window !== "undefined" ? window.location.origin : undefined,
        });
        return;
      }
    } catch {
      /* fall through */
    }
    try {
      await navigator.clipboard.writeText(text);
      setMsg("Текст скопирован");
    } catch {
      setMsg("Не удалось поделиться");
    }
  }, [data]);

  return (
    <div className="mb-8 rounded-2xl border border-white/[.06] bg-white/[.02] px-4 py-4">
      <p className="mb-2 text-[13px] font-medium tracking-wide text-[var(--muted)]">
        Итоги месяца
      </p>
      <p className="mb-3 text-sm text-[var(--muted)]">
        Серии, часы и топ жанров — карточка для шаринга
      </p>
      {busy ? (
        <p className="text-sm text-[var(--muted)]">Считаем статистику…</p>
      ) : !data ? (
        <p className="text-sm text-[var(--muted)]">Нет данных за этот месяц</p>
      ) : (
        <>
          {data.episodesWatched === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              В этом месяце пока нет просмотров — карточка появится после серий.
            </p>
          ) : null}
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt=""
              className="mx-auto mt-3 max-h-64 w-auto rounded-2xl shadow-lg"
            />
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary text-sm" onClick={() => void share()}>
              Поделиться
            </button>
            <button type="button" className="btn btn-ghost text-sm" onClick={download}>
              Скачать PNG
            </button>
          </div>
          {msg ? <p className="mt-2 text-sm text-[var(--accent)]">{msg}</p> : null}
        </>
      )}
    </div>
  );
}
