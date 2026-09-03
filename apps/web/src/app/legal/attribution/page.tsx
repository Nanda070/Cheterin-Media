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
      subtitle="ChetMedia — каталог и оболочка плеера. Видеофайлы на наших серверах не хранятся."
      updatedAt="3 сентября 2026"
      sections={[
        {
          id: "meta",
          title: "Метаданные",
          content: (
            <LegalList
              items={[
                "Shikimori — карточки, жанры, связанные тайтлы, рейтинги;",
                "AniLibria / Aniliberty — описания релизов и расписание онгоингов.",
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
                "прокси `/api/proxy/hls` доставляет сегменты same-origin через Cloudflare.",
              ]}
            />
          ),
        },
        {
          id: "social",
          title: "Сообщество",
          content: (
            <LegalList
              items={[
                "Discord — вход, уведомления и зеркало Чредс;",
                "Telegram — привязка, 2FA-коды и оповещения о сериях.",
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
              сегменты с allowlist CDN, чтобы плеер работал из РФ и без CORS-ошибок. Подробнее в
              Политике конфиденциальности.
            </p>
          ),
        },
      ]}
    />
  );
}
