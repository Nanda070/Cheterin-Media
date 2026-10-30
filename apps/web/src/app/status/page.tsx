import Link from "next/link";
import { desc } from "drizzle-orm";
import { getPublicStatus, type PublicStatusLevel } from "@/lib/status/public";
import { getDb } from "@/lib/db";
import { statusIncidents } from "@/lib/db/schema";

export const dynamic = "force-dynamic";
export const metadata = { title: "Статус" };

function Dot({ level }: { level: PublicStatusLevel }) {
  return (
    <span
      className={`status-dot status-dot-${level}`}
      aria-label={level}
    />
  );
}

function levelLabel(level: PublicStatusLevel) {
  if (level === "green") return "ОК";
  if (level === "yellow") return "С осторожностью";
  return "Проблемы";
}

function formatAge(sec: number | null) {
  if (sec == null) return "нет снимка";
  if (sec < 60) return `${sec} с`;
  if (sec < 3600) return `${Math.round(sec / 60)} мин`;
  return `${Math.round(sec / 3600)} ч`;
}

export default async function StatusPage() {
  const s = await getPublicStatus();
  const incidents = getDb()
    .select()
    .from(statusIncidents)
    .orderBy(desc(statusIncidents.startedAt))
    .limit(15)
    .all();

  const rows: { label: string; value: string; level: PublicStatusLevel }[] = [
    { label: "Сайт", value: s.siteOk ? "отвечает" : "нет", level: s.siteOk ? "green" : "red" },
    { label: "Web uptime", value: s.webUptime, level: "green" },
    {
      label: "AniCLI bridge",
      value: s.bridges.anicli === "green" ? "ok" : "down",
      level: s.bridges.anicli,
    },
    {
      label: "SQLite",
      value: s.sqliteOk
        ? s.sqliteSizeMb != null
          ? `ok · ${s.sqliteSizeMb} МБ`
          : "ok"
        : "down",
      level: s.sqliteOk ? "green" : "red",
    },
    {
      label: "Очередь джоб",
      value: String(s.jobsPending),
      level: s.jobsPending > 80 ? "red" : s.jobsPending > 20 ? "yellow" : "green",
    },
    {
      label: "Снимок каталога",
      value: formatAge(s.snapshotAgeSec),
      level: s.snapshotLevel,
    },
    {
      label: "Whats-new id",
      value: s.whatsNewId,
      level: "green",
    },
    {
      label: "RSS процесса",
      value: `${s.processRssMb} МБ`,
      level: s.processRssMb > 700 ? "yellow" : "green",
    },
  ];

  return (
    <div className="page-wrap py-10 md:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
            Публичный статус
          </p>
          <h1 className="font-logo mt-2 text-4xl font-black tracking-tight md:text-5xl">
            /status
          </h1>
          <p className="mt-3 max-w-xl text-sm text-[var(--muted)]">
            Без секретов. Мосты, очередь и свежесть снимка каталога — чтобы понимать, жив ли сайт.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-2xl border border-white/[.08] bg-[var(--card)] px-4 py-3">
          <Dot level={s.overall} />
          <div>
            <p className="text-sm font-semibold">{levelLabel(s.overall)}</p>
            <p className="text-xs text-[var(--muted)]">
              проверено{" "}
              {new Date(s.checkedAt).toLocaleTimeString("ru-RU", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li
            key={r.label}
            className="rounded-2xl border border-white/[.07] bg-[var(--card)] px-4 py-4"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
                {r.label}
              </p>
              <Dot level={r.level} />
            </div>
            <p className="mt-2 font-semibold">{r.value}</p>
          </li>
        ))}
      </ul>

      <section className="mt-10 space-y-3">
        <h2 className="text-lg font-semibold">История инцидентов</h2>
        <ul className="space-y-2 text-sm">
          {incidents.map((i) => (
            <li
              key={i.id}
              className="rounded-xl border border-white/[.07] bg-[var(--card)] px-4 py-3"
            >
              <div className="font-medium">{i.title}</div>
              <div className="text-[var(--muted)]">
                {i.severity} · {i.status} ·{" "}
                {i.startedAt.toLocaleString("ru-RU")}
                {i.resolvedAt
                  ? ` → ${i.resolvedAt.toLocaleString("ru-RU")}`
                  : ""}
              </div>
            </li>
          ))}
          {!incidents.length ? (
            <li className="text-[var(--muted)]">Инцидентов не зафиксировано.</li>
          ) : null}
        </ul>
        <p className="text-xs text-[var(--muted)]">
          JSON: <code>/api/public?resource=status</code> · changelog:{" "}
          <code>/api/public?resource=changelog</code> · <a href="/developers">API</a>
        </p>
      </section>

      <p className="mt-8 text-sm text-[var(--muted)]">
        <Link href="/" className="text-[var(--accent)] hover:underline">
          На главную
        </Link>
        {" · "}
        подробный health только для админов
      </p>
    </div>
  );
}
