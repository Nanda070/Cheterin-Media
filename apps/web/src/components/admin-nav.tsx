import Link from "next/link";

export function AdminNav({
  active,
  role = "admin",
}: {
  active:
    | "users"
    | "rooms"
    | "moderation"
    | "health"
    | "shorts"
    | "threads"
    | "flags"
    | "drops";
  role?: "admin" | "moderator";
}) {
  const link = (href: string, key: typeof active, label: string) => {
    const on = active === key;
    return (
      <Link
        href={href}
        className={`rounded-lg px-3 py-1.5 text-sm transition ${
          on
            ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
            : "text-[var(--muted)] hover:text-[var(--fg)]"
        }`}
      >
        {label}
      </Link>
    );
  };

  if (role === "moderator") {
    return (
      <nav className="mt-4 flex flex-wrap gap-1 border-b border-white/[.06] pb-3">
        {link("/admin", "users", "Пользователи")}
        {link("/admin/shorts", "shorts", "Шортс")}
        {link("/admin/threads", "threads", "Чредs")}
        {link("/admin/moderation", "moderation", "Жалобы")}
      </nav>
    );
  }

  return (
    <nav className="mt-4 flex flex-wrap gap-1 border-b border-white/[.06] pb-3">
      {link("/admin", "users", "Пользователи")}
      {link("/admin/rooms", "rooms", "Комнаты")}
      {link("/admin/shorts", "shorts", "Шортс")}
      {link("/admin/threads", "threads", "Чредs")}
      {link("/admin/moderation", "moderation", "Жалобы")}
      {link("/admin/drops", "drops", "Drops")}
      {link("/admin/health", "health", "Health")}
      {link("/admin/flags", "flags", "Flags")}
    </nav>
  );
}
