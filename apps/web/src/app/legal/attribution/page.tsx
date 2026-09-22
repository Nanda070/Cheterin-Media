import { LegalList, LegalPage } from "@/components/legal-page";

export const metadata = {
  title: "Источники и атрибуция",
  description: "Откуда ChetMedia берёт метаданные и потоки.",
};

export default function AttributionPage() {
  return (
    <LegalPage
      activePath="/legal/attribution"
      title="Источники и атрибуция"
      subtitle="ChetMedia — каталог и оболочка плеера. Видеофайлы на наших серверах не хранятся. Ниже — откуда берутся метаданные, потоки и социальные интеграции."
      updatedAt="22 сентября 2026"
      sections={[
        {
          id: "role",
          title: "Роль ChetMedia",
          content: (
            <>
              <p>
                Мы агрегируем карточки тайтлов, помогаем найти серию и открыть плеер к стороннему
                источнику. Это не видеохостинг и не CDN контента: файлы и лицензии остаются у
                провайдеров и правообладателей.
              </p>
              <p>
                Претензии по правам на отображаемый материал — по процедуре{" "}
                <a href="/legal/dmca" className="text-[var(--accent)] hover:underline">
                  DMCA
                </a>
                .
              </p>
            </>
          ),
        },
        {
          id: "meta",
          title: "Метаданные",
          content: (
            <LegalList
              items={[
                "Shikimori — карточки, жанры, связанные тайтлы, рейтинги;",
                "AniLibria / Aniliberty — описания релизов и расписание онгоингов;",
                "локальные overrides и алиасы — для исправления маппинга на стороне ChetMedia.",
              ]}
            />
          ),
        },
        {
          id: "streams",
          title: "Потоки",
          content: (
            <LegalList
              items={[
                "AniLibria — основной HLS;",
                "Kodik, Alloha, Collaps — запасные источники в плеере;",
                "прокси `/api/proxy/hls` доставляет сегменты same-origin через Cloudflare;",
                "качество, озвучка и набор серий зависят от каталога источника.",
              ]}
            />
          ),
        },
        {
          id: "social",
          title: "Сообщество и уведомления",
          content: (
            <LegalList
              items={[
                "Discord — вход, уведомления и зеркало Чредс;",
                "Telegram — привязка, 2FA-коды и оповещения о сериях;",
                "обработка данных мессенджеров — после вашей привязки; см. Политику конфиденциальности.",
              ]}
            />
          ),
        },
        {
          id: "proxy",
          title: "HLS-прокси",
          content: (
            <p>
              Прокси не является хостингом контента: он переписывает плейлисты и проксирует
              сегменты с allowlist CDN, чтобы плеер работал из РФ и без CORS-ошибок. Подробнее в{" "}
              <a href="/legal/privacy" className="text-[var(--accent)] hover:underline">
                Политике конфиденциальности
              </a>{" "}
              и{" "}
              <a href="/legal/cookies" className="text-[var(--accent)] hover:underline">
                Политике cookies
              </a>
              .
            </p>
          ),
        },
        {
          id: "marks",
          title: "Товарные знаки",
          content: (
            <p>
              Названия аниме, логотипы студий и сервисов принадлежат их владельцам. Упоминание на
              ChetMedia не означает аффилиации, если не указано иное.
            </p>
          ),
        },
      ]}
    />
  );
}
