import Link from "next/link";
import { getPublicStatus, type PublicStatusLevel } from "@/lib/status/public";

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

  const rows: { label: string; value: string; level: PublicStatusLevel }[] = [
    { label: "Сайт", value: s.siteOk ? "отвечает" : "нет", level: s.siteOk ? "green" : "red" },
    { label: "Web uptime", value: s.webUptime, level: "green" },
    {
      label: "AniCLI bridge",
      value: s.bridges.anicli === "green" ? "ok" : "down",
      level: s.bridges.anicli,
    },
    {
      label: "Hanime bridge",
      value:
        s.bridges.hanime === "green"
          ? "ok"
          : s.bridges.hanime === "yellow"
            ? "недоступен"
            : "down",
      level: s.bridges.hanime,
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
