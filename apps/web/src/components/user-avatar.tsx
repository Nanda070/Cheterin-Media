import { cn } from "@/lib/utils";

export function UserAvatar({
  username,
  avatarUrl,
  size = "md",
  className,
}: {
  username: string;
  avatarUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const dims =
    size === "sm"
      ? "h-8 w-8 text-xs"
      : size === "lg"
        ? "h-16 w-16 text-xl"
        : size === "xl"
          ? "h-24 w-24 text-3xl"
          : "h-10 w-10 text-sm";

  const initials = (username || "?").slice(0, 2).toUpperCase();

  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={username}
        className={cn("shrink-0 rounded-full object-cover ring-1 ring-white/10", dims, className)}
      />
    );
  }

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-bold text-[var(--accent)] ring-1 ring-[var(--accent)]/30",
        dims,
        className,
      )}
      aria-hidden
    >
      {initials}
    </span>
  );
}
