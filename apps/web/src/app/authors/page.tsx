import type { ReactNode } from "react";
import { AuthorsCreditsMenu } from "@/components/authors-credits-menu";
import { valqauymEnabled } from "@/lib/valqauym/config";
import { DISCORD_INVITE } from "@/lib/utils";

export const metadata = {
  title: "Авторы",
  description: "Команда ChetMedia и проекты Cheterin Group",
};

const GITHUB_NANDA = "https://github.com/nanda070";
const GITHUB_ORG = "https://github.com/orgs/ChetTeam";
const TELEGRAM_NANDA = "https://t.me/nanda070";
const EMAIL_CONTACT = "nanda@chetmedia.com";
const PHONE_NANDA = "+41-77-259-9608";
const DISCORD_NANDA = "nandak070";
const BANNER_404 = "https://cheterin.online/credits/404-banner.png";

const team = [
  {
    role: "Разработчик и основатель",
    name: "Nanda",
    discord: DISCORD_NANDA,
    telegram: TELEGRAM_NANDA,
  },
  {
    role: "Разработчик",
    name: "Mark",
    discord: "schizophrenogenic",
  },
  {
    role: "Талисман на удачу",
    name: "Rui",
    discord: "batrew",
  },
  {
    role: "Основатель",
    name: "Cheterin",
    discord: "cheterin",
  },
] as const;

const astraProjects = [
  {
    title: "AstraBuild",
    body: "Индустриальный PaperMC-плагин — машины, энергия, логистика. Для Astra SMP: ощущение индустриального мода без клиентских модов.",
    href: "https://github.com/Nanda070/AstraBuild",
    kind: "github" as const,
  },
  {
    title: "AstraOP",
    body: "Способности в духе Origins для Paper-серверов. Выбери происхождение (или останься человеком). Вдохновлено Origins (Fabric) от Apace.",
    href: "https://github.com/Nanda070/AstraOP",
    kind: "github" as const,
  },
  {
    title: "AstraIP",
    body: "Высокопроизводительный паркур для Minecraft 1.21+ Paper — острова, сессии, меню, эффекты и интеграции.",
    href: "https://github.com/Nanda070/AstraIP",
    kind: "github" as const,
  },
];

const vencordPlugins = [
  {
    title: "SoundboardToVoice",
    body: "Плагин Vencord: звуки саундборда Discord воспроизводятся через микрофон — без Nitro и права «Использовать саундборд».",
    href: "https://github.com/Nanda070/SoundboardToVoice",
    kind: "github" as const,
  },
  {
    title: "Vencord-FakeDeafenDetector",
    body: "Плагин Vencord: помечает участников, которые говорят при включённом self-mute/deafen — признак трюка с фейковым deafen.",
    href: "https://github.com/Nanda070/Vencord-FakeDeafenDetector",
    kind: "github" as const,
  },
  {
    title: "Vencord-FakeDeafen",
    body: "Плагин Vencord: фейковый deafen — выглядишь в наушниках, но продолжаешь слышать канал.",
    href: "https://github.com/Nanda070/Vencord-FakeDeafen",
    kind: "github" as const,
  },
  {
    title: "rmcord",
    body: "Массовое удаление своих сообщений Discord из плавающей панели.",
    href: "https://github.com/Nanda070/rmcord",
    kind: "github" as const,
  },
  {
    title: "SilentDelete",
    body: "Тихое удаление сообщения: подменяет его заглушкой, чтобы обойти логгеры сообщений.",
    href: "https://github.com/Nanda070/SilentDelete",
    kind: "github" as const,
  },
  {
    title: "TrustMeBro",
    body: "Обход проверки возраста Discord, введённой по британскому Online Safety Act.",
    href: "https://github.com/Nanda070/TrustMeBro",
    kind: "github" as const,
  },
  {
    title: "vc-betterActivities",
    body: "Иконки активностей в списке участников и возможность показать все активности.",
    href: "https://github.com/Nanda070/vc-betterActivities",
    kind: "github" as const,
  },
  {
    title: "vc-followUser",
    body: "Пункт «Следовать» в контекстном меню пользователя — всегда быть в том же голосовом канале.",
    href: "https://github.com/Nanda070/vc-followUser",
    kind: "github" as const,
  },
  {
    title: "vc-voiceChatUtilities",
    body: "Массовые действия над целым голосовым каналом: переместить, замутить, отключить и другое.",
    href: "https://github.com/Nanda070/vc-voiceChatUtilities",
    kind: "github" as const,
  },
  {
    title: "vencord-antirickroll",
    body: "Предупреждает о возможных рикроллах в сообщениях, включая замаскированные ссылки (свои правила поддерживаются).",
    href: "https://github.com/Nanda070/vencord-antirickroll",
    kind: "github" as const,
  },
  {
    title: "discord-quest-auto-completer",
    body: "Плагин Vencord, который автоматически выполняет все квесты Discord.",
    href: "https://github.com/Nanda070/discord-quest-auto-completer",
    kind: "github" as const,
  },
];

const valqauymProject = {
  title: "Val Qauym",
  body: "Казахстанское VALORANT-комьюнити — турниры, ивенты и совместные Drop Night с ChetMedia.",
  href: "https://valqauym.kz/",
  kind: "web" as const,
};

const otherProjects = [
  {
    title: "Cheterin",
    body: "Discord-бот и панель Cheterin Group — модерация, экономика и инструменты для комьюнити-серверов.",
    href: "https://cheterin.online/",
    kind: "web" as const,
  },
  {
    title: "RP-State Mirror",
    body: "Discord-бот и веб-дашборд для государственных фракций GTA5RP — документы, розыск, штрафы, кадровый аудит и формы.",
    href: "https://github.com/Nanda070/RP-State-Mirror",
    kind: "github" as const,
  },
  {
    title: "GTA5RP Wiki API",
    body: "Неофициальный TypeScript-клиент для живой карты и снимков недвижимости wiki.gta5rp.com — npm-пакет с документацией на EN и RU.",
    href: "https://github.com/Nanda070/GTA5RP-Wiki-API",
    kind: "github" as const,
  },
  {
    title: "Neptun ELTE",
    body: "Неофициальный мобильный клиент ELTE Neptun на Flutter — расписание, оценки, экзамены и почта. Установка: Android APK и iOS.",
    href: "https://github.com/Nanda070/Neptun-ELTE",
    kind: "github" as const,
  },
  {
    title: "Lumen",
    body: "Локальная «жизненная ОС» на Flutter — календарь, задачи, привычки, финансы, питание и тренировки. Все данные хранятся на устройстве.",
    href: "https://github.com/Nanda070/Lumen",
    kind: "github" as const,
  },
  {
    title: "V-Shift",
    body: "Переключатель аккаунтов Riot Games для Windows — VALORANT, League of Legends, Legends of Runeterra и Riot Client.",
    href: "https://github.com/Nanda070/V-Shift",
    kind: "github" as const,
  },
  {
    title: "Chettik",
    body: "Локальный мессенджер: вход по email-коду, личные чаты, группы и каналы, SQLite и доставка через WebSocket.",
    href: "https://github.com/Nanda070/Chettik",
    kind: "github" as const,
  },
  {
    title: "IDUS",
    body: "Локальный домашний голосовой ассистент на вашем железе — без облачных API и подписок. Голос + Telegram, память и напоминания; перед внешними действиями спрашивает.",
    href: "https://github.com/Nanda070/IDUS",
    kind: "github" as const,
  },
  {
    title: "nanda.com",
    body: "Личный сайт Nanda: сайты, Discord-боты и сервисы для комьюнити — портфолио и избранные работы.",
    href: "https://nanda070.github.io/nanda.com/",
    kind: "web" as const,
  },
  {
    title: "YAN.PRO GRIND",
    body: "Мерч и дропы YAN.PR⭕️ GRIND — витрина, релизы и бренд на yan-pro.shop.",
    href: "https://yan-pro.shop/",
    kind: "web" as const,
  },
  {
    title: "Sorfa",
    body: "Веб-проект Sorfa — живой продукт на Vercel из линейки Cheterin Group / Nanda.",
    href: "https://sorfa.vercel.app/",
    kind: "web" as const,
  },
  {
    title: "PepegaGo",
    body: "Мобильная геолокационная игра в духе Pokémon GO — open-source на GitHub.",
    href: "https://github.com/Nanda070/PepegaGo",
    kind: "github" as const,
  },
];

function GithubIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.132c.052-.04.105-.079.155-.118a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .079.01c.05.04.103.078.155.119a.077.077 0 0 1-.006.132 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.458.02.704-.15 1.577-.828 5.403-1.17 7.17-.145.75-.433 1.001-.713 1.025-.603.052-1.061-.398-1.646-.78-.916-.606-1.434-.983-2.324-1.574-1.03-.684-.362-1.061.224-1.675.153-.161 2.806-2.573 2.86-2.793.006-.027.014-.126-.047-.178-.061-.053-.151-.034-.216-.02-.092.022-1.558.99-4.4 2.907-.416.286-.793.426-1.13.418-.372-.009-1.087-.21-1.619-.382-.652-.212-1.169-.325-1.124-.686.023-.188.358-.38 1.004-.576 3.967-1.72 6.613-2.855 7.942-3.408 3.79-1.577 4.578-1.85 5.092-1.86z" />
    </svg>
  );
}

function ExternalIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M7 17 17 7M8 7h9v9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.8 3.8 5.8 3.8 9S14.5 18.2 12 21c-2.5-2.8-3.8-5.8-3.8-9S9.5 5.8 12 3Z" strokeLinecap="round" />
    </svg>
  );
}

function SectionHeading({
  title,
  eyebrow,
  children,
}: {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
}) {
  return (
    <div className="max-w-2xl">
      {eyebrow ? (
        <p className="text-sm font-medium uppercase tracking-[0.14em] text-[var(--accent)]">{eyebrow}</p>
      ) : null}
      <h2 className="mt-2 font-logo text-2xl font-bold tracking-tight text-white sm:text-3xl">{title}</h2>
      {children}
    </div>
  );
}

function ProjectRow({
  project,
  delayMs,
}: {
  project: { title: string; body: string; href: string; kind: "github" | "web" };
  delayMs: number;
}) {
  return (
    <li
      className="authors-fade border-b border-white/[.08] last:border-b-0"
      style={{ animationDelay: `${delayMs}ms` }}
    >
      <a
        href={project.href}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex items-start gap-4 py-4 transition-colors hover:bg-white/[.02] sm:gap-5"
      >
        <span className="mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
          {project.kind === "web" ? (
            <GlobeIcon className="h-[18px] w-[18px]" />
          ) : (
            <GithubIcon className="h-[18px] w-[18px]" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-base font-semibold text-white transition-colors group-hover:text-[var(--accent)]">
              {project.title}
            </h3>
            <ExternalIcon className="h-4 w-4 shrink-0 text-[var(--muted)] opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">{project.body}</p>
          <span className="mt-2 inline-block text-xs font-medium text-[var(--accent)]/90">
            {project.kind === "web" ? "Открыть сайт" : "Открыть на GitHub"}
          </span>
        </div>
      </a>
    </li>
  );
}

export default function AuthorsPage() {
  return (
    <div className="page-wrap py-8 md:py-12">
      <article className="mx-auto max-w-3xl">
        <header className="authors-fade relative overflow-hidden rounded-2xl border border-[var(--card-border)]">
          <div
            className="pointer-events-none absolute inset-0 opacity-90"
            style={{
              background:
                "radial-gradient(ellipse 70% 55% at 78% 18%, color-mix(in oklab, var(--accent) 35%, transparent), transparent 55%), linear-gradient(165deg, #5c0f1e 0%, #3a0a14 55%, #121212 100%)",
            }}
            aria-hidden
          />
          <div className="relative px-6 py-10 sm:px-8 sm:py-12">
            <p className="flex items-center gap-2 text-sm font-medium uppercase tracking-[0.14em] text-white/70">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden />
              Cheterin Group
            </p>
            <h1 className="hero-title mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl md:text-5xl">
              Авторы
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
              Chet<span className="text-[var(--accent)]">Media</span> — часть группы разработки Cheterin
              Group. Мы делаем ботов, Minecraft-плагины, open-source инструменты и этот аниме-сайт.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href={GITHUB_NANDA}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/20 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-white/10"
              >
                <GithubIcon className="h-[18px] w-[18px]" />
                GitHub
              </a>
              <a
                href={GITHUB_ORG}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/20 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-white/10"
              >
                <GithubIcon className="h-[18px] w-[18px]" />
                Организация ChetTeam
              </a>
            </div>
          </div>
        </header>

        <section className="authors-fade mt-14" style={{ animationDelay: "60ms" }}>
          <div className="relative overflow-hidden rounded-2xl border border-[var(--card-border)]">
            <div
              className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${BANNER_404})` }}
              aria-hidden
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(105deg, rgba(9,9,9,0.94) 0%, rgba(9,9,9,0.82) 42%, rgba(9,9,9,0.55) 68%, rgba(9,9,9,0.78) 100%), linear-gradient(180deg, rgba(9,9,9,0.55) 0%, rgba(9,9,9,0.35) 40%, rgba(9,9,9,0.8) 100%)",
              }}
              aria-hidden
            />
            <div className="relative p-6 text-white sm:p-7">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-logo text-xl font-bold tracking-tight sm:text-2xl">
                  404 : Server Not Found
                </h2>
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white/90">
                  Домашний сервер
                </span>
              </div>
              <div className="mt-4 space-y-3 text-sm leading-relaxed text-white/80 sm:text-base">
                <p>
                  «404 : Server Not Found» — место ночных разговоров, вайба и людей, с которыми хочется
                  остаться подольше. Точка входа для перезагрузки: без корпоративного буллшита. Только
                  сильный вайб, инсайты, идеи и комьюнити, в котором есть смысл. Это домашний сервер
                  Cheterin и ChetMedia.
                </p>
                <p>
                  Здесь мемы живут своей жизнью, шутки иногда промахиваются специально, а «зайди позже»
                  — половина культуры. Не воронка роста — комната, которую просто не закрыли.
                </p>
                <p>
                  Если у Cheterin Group есть парадная дверь, то вот она: громкий неон, мягкие края и те
                  же люди, что собирают инструменты, о которых ты читаешь.
                </p>
              </div>
              <a
                href={DISCORD_INVITE}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary mt-5 inline-flex"
              >
                <DiscordIcon className="h-[18px] w-[18px]" />
                Зайти
              </a>
            </div>
          </div>
        </section>

        <section className="authors-fade mt-14" style={{ animationDelay: "100ms" }}>
          <SectionHeading title="Команда" />
          <ul className="mt-8 divide-y divide-white/[.08] border-y border-white/[.08]">
            {team.map((member, index) => (
              <li
                key={member.name}
                className="authors-fade flex flex-col gap-3 py-6 sm:flex-row sm:items-end sm:justify-between"
                style={{ animationDelay: `${140 + index * 70}ms` }}
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent)]/90">
                    {member.role}
                  </p>
                  <p className="mt-2 font-logo text-3xl font-bold tracking-[-0.03em] text-white sm:text-4xl">
                    <span className="relative inline-block pb-1">
                      {member.name}
                      <span
                        className="absolute bottom-0 left-0 h-[3px] w-[min(100%,4.75rem)] rounded-full bg-[var(--accent)]"
                        aria-hidden
                      />
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--muted)]">
                  {"discord" in member && member.discord ? (
                    <span className="inline-flex items-center gap-1.5">
                      <DiscordIcon className="h-4 w-4 text-[var(--accent)]/80" />
                      <span className="text-white/90">{member.discord}</span>
                    </span>
                  ) : null}
                  {"telegram" in member && member.telegram ? (
                    <a
                      href={member.telegram}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[var(--accent)] hover:text-[var(--accent-2)]"
                    >
                      <TelegramIcon className="h-4 w-4" />
                      Telegram
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <AuthorsCreditsMenu />
        </section>

        <section className="authors-fade mt-14" style={{ animationDelay: "220ms" }}>
          <SectionHeading title="Связь">
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)] sm:text-base">
              По вопросам ChetMedia, бота, панели и проектов — пишите Nanda.
            </p>
          </SectionHeading>
          <div className="card-panel mt-6 p-5 sm:p-6">
            <p className="font-logo text-xl font-bold text-white">Nanda</p>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--muted-2)]">
              <li className="flex flex-wrap gap-x-2">
                <span className="text-[var(--muted)]">Email:</span>
                <a href={`mailto:${EMAIL_CONTACT}`} className="text-[var(--accent)] hover:underline">
                  {EMAIL_CONTACT}
                </a>
              </li>
              <li className="flex flex-wrap gap-x-2">
                <span className="text-[var(--muted)]">Телефон:</span>
                <a href={`tel:${PHONE_NANDA.replace(/-/g, "")}`} className="hover:text-white">
                  {PHONE_NANDA}
                </a>
              </li>
              <li className="flex flex-wrap gap-x-2">
                <span className="text-[var(--muted)]">Discord:</span>
                <span className="text-white/90">{DISCORD_NANDA}</span>
              </li>
              <li className="flex flex-wrap gap-x-2">
                <span className="text-[var(--muted)]">Telegram:</span>
                <a
                  href={TELEGRAM_NANDA}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--accent)] hover:underline"
                >
                  nanda070
                </a>
              </li>
            </ul>
          </div>
        </section>

        <section className="authors-fade mt-14" style={{ animationDelay: "280ms" }}>
          <SectionHeading title="Другие проекты Cheterin Group">
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)] sm:text-base">
              Ещё немного из той же мастерской.
            </p>
          </SectionHeading>

          <div className="mt-8">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
              Minecraft · серия Astra
            </p>
            <ul className="mt-2">
              {astraProjects.map((project, index) => (
                <ProjectRow key={project.title} project={project} delayMs={300 + index * 50} />
              ))}
            </ul>
          </div>

          <div className="mt-10">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
              Vencord-плагины
            </p>
            <ul className="mt-2">
              {vencordPlugins.map((project, index) => (
                <ProjectRow key={project.title} project={project} delayMs={450 + index * 50} />
              ))}
            </ul>
          </div>

          <div className="mt-10">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
              Сайты, боты и игры
            </p>
            <ul className="mt-2">
              {(valqauymEnabled() ? [valqauymProject, ...otherProjects] : otherProjects).map((project, index) => (
                <ProjectRow key={project.title} project={project} delayMs={450 + index * 50} />
              ))}
            </ul>
          </div>
        </section>
      </article>
    </div>
  );
}
