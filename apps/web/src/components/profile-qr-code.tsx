"use client";

/** QR code linking to the profile URL via public API (no extra deps). */
export function ProfileQrCode({ url }: { url: string }) {
  const src = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(url)}`;
  return (
    <div className="flex w-full max-w-[11.5rem] flex-col items-center gap-2 rounded-xl border border-white/[.08] bg-white/[.03] p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="QR профиля" width={160} height={160} className="rounded-lg" />
      <p className="w-full truncate text-center text-[10px] text-[var(--muted)]">{url}</p>
    </div>
  );
}
