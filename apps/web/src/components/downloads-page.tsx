import {
  DOWNLOADS_RELEASES_LATEST_URL,
  DOWNLOADS_RELEASES_URL,
  type DownloadsAsset,
} from "@/lib/downloads";

type PlatformStatus = "ready" | "soon";

type PlatformCard = {
  id: string;
  title: string;
  badge: string;
  status: PlatformStatus;
  blurb: string;
  notes: string[];
  ctaLabel: string;
  href: string | null;
};

function buildPlatforms(opts: {
  android: DownloadsAsset | null;
  desktop: DownloadsAsset | null;
}): PlatformCard[] {
  const androidHref = opts.android?.url ?? DOWNLOADS_RELEASES_LATEST_URL;
  const androidReady = true;
  const desktopReady = Boolean(opts.desktop?.url);
  const desktopHref = opts.desktop?.url ?? DOWNLOADS_RELEASES_URL;

  return [
    {
      id: "android",
      title: "Android / TV",
      badge: "APK",
      status: androidReady ? "ready" : "soon",
      blurb:
        "Оболочка для телефона, планшета и Android TV: тот же ChetMedia, удобный запуск с иконки.",
      notes: [
        opts.android
          ? `Актуальная сборка: ${opts.android.tag} (${opts.android.assetName}).`
          : "Скачайте .apk с GitHub Releases — вход не нужен.",
        "Разрешите установку из этого источника (Files / Chrome / Telegram).",
        "На TV: установка из неизвестных источников, затем приложение в ряду leanback.",
      ],
      ctaLabel: "Скачать APK",
      href: androidHref,
    },
    {
      id: "windows",
      title: "Windows",
      badge: ".exe",
      status: desktopReady ? "ready" : "soon",
      blurb:
        "Десктоп-клиент с Discord Rich Presence: в статусе видно ChetMedia, тайтл и эпизод.",
      notes: desktopReady
        ? [
            `Актуальная сборка: ${opts.desktop!.tag} (${opts.desktop!.assetName}).`,
            "Windows может показать SmartScreen при первой установке — это нормально для sideload.",
            "В приложении есть проверка обновлений с тех же Releases (без токена).",
          ]
        : [
            "Скоро — Windows installer появится в том же едином Release (теги v*).",
            "Windows может показать SmartScreen при первой установке — это нормально для sideload.",
            "Пока смотрите в браузере: сайт уже полный продукт.",
          ],
      ctaLabel: desktopReady ? "Скачать Windows" : "Открыть Releases",
      href: desktopHref,
    },
    {
      id: "macos",
      title: "macOS",
      badge: ".dmg",
      status: "soon",
      blurb: "Тот же thin shell для Mac — после Windows MVP.",
      notes: [
        "Пока «скоро»: следите за Releases.",
        "Браузер на Mac работает как обычно.",
      ],
      ctaLabel: "Открыть Releases",
      href: DOWNLOADS_RELEASES_URL,
    },
  ];
}

function StatusPill({ status }: { status: PlatformStatus }) {
  if (status === "ready") {
    return (
      <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
        Доступно
      </span>
    );
  }
  return (
    <span className="rounded-full border border-white/[.1] bg-white/[.04] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]">
      Скоро
    </span>
  );
}

export function DownloadsPageContent({
  android,
  desktop,
}: {
  android?: DownloadsAsset | null;
  desktop?: DownloadsAsset | null;
}) {
  const platforms = buildPlatforms({
    android: android ?? null,
    desktop: desktop ?? null,
  });

  return (
    <div className="page-wrap py-10 md:py-14">
      <div className="mx-auto max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
          Приложения
        </p>
        <h1 className="font-logo mt-2 text-4xl font-black tracking-tight md:text-5xl">
          Скачать
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          Установите оболочку ChetMedia или продолжайте в браузере — каталог и плеер уже
          на сайте. Android APK и Windows installer лежат в{" "}
          <a
            href={DOWNLOADS_RELEASES_LATEST_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--accent)] hover:underline"
          >
            одном GitHub Release
          </a>
          .
        </p>

        <section className="mt-10 rounded-2xl border border-white/[.08] bg-[var(--card)] p-5 md:p-6">
          <h2 className="text-base font-semibold text-white">Что выбрать</h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--muted-2)]">
            <li className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
              <span>
                <strong className="font-medium text-white">Браузер</strong> — полный сайт без
                установки.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
              <span>
                <strong className="font-medium text-white">Android APK</strong> — телефон и TV,
                иконка на устройстве, обновления с Releases.
              </span>
            </li>
            <li className="flex gap-2">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
              <span>
                <strong className="font-medium text-white">Windows / macOS</strong> — desktop
                shell и Discord Presence
                {desktop
                  ? " (Windows доступен; macOS позже)."
                  : " (Windows скоро; macOS позже)."}
              </span>
            </li>
          </ul>
        </section>

        <ul className="mt-8 grid gap-4">
          {platforms.map((p) => (
            <li
              key={p.id}
              className="rounded-2xl border border-white/[.08] bg-[var(--card)] p-5 md:p-6"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-white">{p.title}</h2>
                <span className="rounded-md border border-white/[.1] px-2 py-0.5 font-mono text-xs text-[var(--muted)]">
                  {p.badge}
                </span>
                <StatusPill status={p.status} />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{p.blurb}</p>
              <ul className="mt-4 space-y-1.5 text-sm text-[var(--muted-2)]">
                {p.notes.map((note) => (
                  <li key={note} className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-white/30" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
              {p.href ? (
                <a
                  href={p.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`btn mt-5 inline-flex ${
                    p.status === "ready" ? "btn-primary" : "btn-ghost"
                  }`}
                >
                  {p.ctaLabel}
                </a>
              ) : null}
            </li>
          ))}
        </ul>

        <p className="mt-10 text-xs leading-relaxed text-[var(--muted)]">
          Sideload вне магазинов — на ваш риск и по правилам платформы. Актуальные сборки и
          заметки к релизам:{" "}
          <a
            href={DOWNLOADS_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--accent)] hover:underline"
          >
            Nanda070/chetmedia.com Releases
          </a>
          .
        </p>
      </div>
    </div>
  );
}
