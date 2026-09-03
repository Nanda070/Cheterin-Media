import { LegalAdminBlock, LegalList, LegalPage } from "@/components/legal-page";

export const metadata = {
  title: "Правила сообщества",
  description: "Правила общения, комнат и жалоб на ChetMedia.",
};

export default function CommunityRulesPage() {
  return (
    <LegalPage
      activePath="/legal/community"
      title="Правила сообщества"
      subtitle="Короткий кодекс для комментариев, комнат Watch Party, Чредс и жалоб. Нарушения разбирает модерация."
      updatedAt="3 сентября 2026"
      sections={[
        {
          id: "tone",
          title: "1. Тон общения",
          content: (
            <LegalList
              items={[
                "уважайте других зрителей — без травли, угроз и дискриминации;",
                "спойлеры помечайте явно;",
                "не публикуйте персональные данные третьих лиц.",
              ]}
            />
          ),
        },
        {
          id: "rooms",
          title: "2. Комнаты",
          content: (
            <LegalList
              items={[
                "хост управляет синцией и может мьютить чат;",
                "гостевые коды — одноразовые/с лимитом, не публикуйте их в открытый доступ без нужды;",
                "не мешайте просмотру спамом реакций.",
              ]}
            />
          ),
        },
        {
          id: "reports",
          title: "3. Жалобы",
          content: (
            <>
              <p>
                Используйте кнопку «Пожаловаться» или форму DMCA для правообладателей. Ложные
                массовые жалобы могут ограничить доступ к функциям жалоб.
              </p>
              <div className="mt-4">
                <LegalAdminBlock />
              </div>
            </>
          ),
        },
      ]}
    />
  );
}
