"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type WatchStampPayload = {
  title: string;
  episode: number;
  seconds?: number;
  poster?: string | null;
  slug: string;
};

function formatTimecode(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderStamp(payload: WatchStampPayload): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Deep charcoal + warm accent — brand, not purple gradient slop.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0a0a0a");
  bg.addColorStop(0.45, "#14110e");
  bg.addColorStop(1, "#1a0f0c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (payload.poster) {
    const img = await loadImage(payload.poster);
    if (img) {
      ctx.save();
      ctx.globalAlpha = 0.28;
      const scale = Math.max(W / img.width, H / img.height);
      const iw = img.width * scale;
      const ih = img.height * scale;
      ctx.filter = "blur(18px)";
      ctx.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
      ctx.restore();

      // Poster card
      const pw = 420;
      const ph = 630;
      const px = (W - pw) / 2;
      const py = 180;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 18;
      roundRect(ctx, px, py, pw, ph, 28);
      ctx.clip();
      const s = Math.max(pw / img.width, ph / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      ctx.drawImage(img, px + (pw - dw) / 2, py + (ph - dh) / 2, dw, dh);
      ctx.restore();
    }
  }

  // Brand
  ctx.fillStyle = "#f5f5f5";
  ctx.font = "800 54px Montserrat Alternates, Montserrat, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Chet", 72, 96);
  ctx.fillStyle = "#e85d4c";
  ctx.fillText("Media", 72 + ctx.measureText("Chet").width, 96);

  // Stamp line
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "600 28px Manrope, sans-serif";
  ctx.fillText("Я ДОСМОТРЕЛ", 72, 920);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 64px Montserrat Alternates, Montserrat, sans-serif";
  const epLine = `серия ${payload.episode}`;
  wrapText(ctx, payload.title, 72, 1000, W - 144, 58);
  ctx.fillStyle = "#e85d4c";
  ctx.font = "700 48px Manrope, sans-serif";
  ctx.fillText(epLine, 72, 1180);

  if (payload.seconds != null && payload.seconds > 0) {
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "500 26px Manrope, sans-serif";
    ctx.fillText(`таймкод ${formatTimecode(payload.seconds)}`, 72, 1235);
  }

  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.font = "500 22px Manrope, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("chetmedia", W - 72, H - 48);

  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), "image/png");
  });
}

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

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(/\s+/);
  let line = "";
  let yy = y;
  let lines = 0;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
      lines += 1;
      if (lines >= 2) {
        ctx.fillText(truncate(ctx, word, maxWidth), x, yy);
        return;
      }
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

function truncate(ctx: CanvasRenderingContext2D, text: string, max: number) {
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

export function WatchStampModal({
  open,
  payload,
  onClose,
}: {
  open: boolean;
  payload: WatchStampPayload | null;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const blobRef = useRef<Blob | null>(null);

  useEffect(() => {
    if (!open || !payload) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    queueMicrotask(() => {
      if (!cancelled) {
        setBusy(true);
        setMsg(null);
      }
    });
    void renderStamp(payload).then((blob) => {
      if (cancelled) return;
      setBusy(false);
      if (!blob) {
        setMsg("Не удалось собрать карточку");
        return;
      }
      blobRef.current = blob;
      objectUrl = URL.createObjectURL(blob);
      setPreview(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, payload]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const shareUrl =
    payload != null
      ? `${typeof window !== "undefined" ? window.location.origin : ""}/watch/${encodeURIComponent(payload.slug)}/${payload.episode}`
      : "";

  const download = useCallback(() => {
    if (!blobRef.current || !payload) return;
    const href = URL.createObjectURL(blobRef.current);
    const a = document.createElement("a");
    a.href = href;
    a.download = `chetmedia-ep${payload.episode}.png`;
    a.click();
    URL.revokeObjectURL(href);
  }, [payload]);

  const share = useCallback(async () => {
    if (!blobRef.current || !payload) return;
    const file = new File([blobRef.current], `chetmedia-ep${payload.episode}.png`, {
      type: "image/png",
    });
    try {
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${payload.title} · серия ${payload.episode}`,
          text: `Я досмотрел серию ${payload.episode} на ChetMedia`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      /* fall through */
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setMsg("Ссылка скопирована");
    } catch {
      setMsg("Скопируйте ссылку вручную");
    }
  }, [payload, shareUrl]);

  if (!open || !payload) return null;

  return (
    <div className="fixed inset-0 z-[900] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/[.08] bg-[#101010] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-3">
          <div>
            <p className="font-logo text-lg font-extrabold">
              Watch <span className="text-[var(--accent)]">stamp</span>
            </p>
            <p className="text-xs text-[var(--muted)]">Карточка «я досмотрел»</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>
        <div className="p-4">
          {busy ? (
            <div className="flex h-72 items-center justify-center text-sm text-[var(--muted)]">
              Собираем карточку…
            </div>
          ) : preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt=""
              className="mx-auto max-h-[55vh] w-auto rounded-2xl shadow-lg"
            />
          ) : null}
          {msg ? <p className="mt-3 text-center text-sm text-[var(--accent)]">{msg}</p> : null}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-primary" onClick={() => void share()}>
              Поделиться
            </button>
            <button type="button" className="btn btn-ghost" onClick={download}>
              Скачать PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
