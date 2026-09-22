import { LegalAdminBlock, LegalList, LegalPage } from "@/components/legal-page";

export const metadata = {
  title: "Политика cookies",
  description:
    "Какие cookies и локальное хранилище использует ChetMedia, что необходимо, а что — только после согласия.",
};

export default function CookiesPolicyPage() {
  return (
    <LegalPage
      activePath="/legal/cookies"
      title="Политика cookies"
      subtitle="Прозрачный список cookies и ключей браузерного хранилища на chetmedia.com. Документ дополняет Политику конфиденциальности и связан с баннером согласия."
      updatedAt="22 сентября 2026"
      sections={[
        {
          id: "what",
          title: "Что такое cookies",
          content: (
            <>
              <p>
                Cookies — небольшие фрагменты данных, которые сайт сохраняет в браузере. LocalStorage
                и sessionStorage — локальные ключи на устройстве: сервер их не читает, пока вы сами
                не отправите данные (например, при переносе гостевого прогресса в аккаунт).
              </p>
              <p>
                ChetMedia — каталог и оболочка плеера аниме. Мы{" "}
                <strong className="text-white">не продаём</strong> данные рекламным сетям и{" "}
                <strong className="text-white">не подключаем</strong> сторонние рекламные пиксели.
                Необязательные скрипты аналитики (если появятся) загружаются только после выбора
                «Принять все» в баннере согласия.
              </p>
            </>
          ),
        },
        {
          id: "consent",
          title: "Баннер согласия",
          content: (
            <>
              <p>
                При первом визите показывается плашка cookies. Выбор сохраняется один раз и не
                показывается снова, пока вы не очистите данные сайта.
              </p>
              <LegalList
                items={[
                  "Ключ localStorage: chetmedia_cookie_consent",
                  "Cookie: chetmedia_cookie_consent (значения all или necessary, ~400 дней)",
                  "«Только необходимые» — работают только essential/functional cookies",
                  "«Принять все» — также разрешает необязательную аналитику (сейчас не подключена)",
                ]}
              />
              <p className="mt-4">
                Сбросить выбор: очистите cookies и данные сайта для chetmedia.com в настройках
                браузера — баннер появится снова.
              </p>
            </>
          ),
        },
        {
          id: "essential",
          title: "Необходимые cookies",
          content: (
            <>
              <p>
                Эти cookies нужны для входа, безопасности и стабильной работы сервиса. Они
                ставятся независимо от маркетингового согласия.
              </p>
              <div className="mt-3 overflow-x-auto rounded-2xl border border-[var(--card-border)]">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="bg-[#ffffff08] text-xs uppercase tracking-wider text-[var(--muted)]">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Имя</th>
                      <th className="px-3 py-2.5 font-semibold">Назначение</th>
                      <th className="px-3 py-2.5 font-semibold">Срок</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--card-border)] text-[var(--muted-2)]">
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">chetmedia_session</td>
                      <td className="px-3 py-2.5">Сессия входа (httpOnly)</td>
                      <td className="px-3 py-2.5">~30 дней / выход</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">chetmedia_ab</td>
                      <td className="px-3 py-2.5">
                        Стабильный guest subject для feature flags (A/B), без рекламы
                      </td>
                      <td className="px-3 py-2.5">Долгий</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">chetmedia_sfc</td>
                      <td className="px-3 py-2.5">Предпочтение «сворачивать франшизы» в поиске</td>
                      <td className="px-3 py-2.5">~400 дней</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">
                        chetmedia_shiki_oauth_state
                      </td>
                      <td className="px-3 py-2.5">CSRF/state для OAuth Shikimori</td>
                      <td className="px-3 py-2.5">Короткий</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">
                        chetmedia_discord_oauth_state
                      </td>
                      <td className="px-3 py-2.5">CSRF/state для OAuth Discord</td>
                      <td className="px-3 py-2.5">Короткий</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">
                        chetmedia_impersonate_ro
                      </td>
                      <td className="px-3 py-2.5">Только админ: read-only просмотр «глазами юзера»</td>
                      <td className="px-3 py-2.5">Сессия админа</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">legal_ack_vN</td>
                      <td className="px-3 py-2.5">Факт ознакомления с обновлёнными документами</td>
                      <td className="px-3 py-2.5">~400 дней</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2.5 font-mono text-xs text-white">
                        chetmedia_cookie_consent
                      </td>
                      <td className="px-3 py-2.5">Ваш выбор в баннере cookies</td>
                      <td className="px-3 py-2.5">~400 дней</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          ),
        },
        {
          id: "local",
          title: "LocalStorage (устройство)",
          content: (
            <>
              <p>
                Ключи живут только в браузере. Сервер ChetMedia их не получает, пока вы сами не
                синхронизируете данные с аккаунтом.
              </p>
              <LegalList
                items={[
                  "chetmedia_cookie_consent — дубль выбора согласия;",
                  "chetmedia.guest.progress / .prefs — гостевой прогресс и prefs;",
                  "настройки плеера (провайдер, озвучка, качество, скорость, skip OP/ED, Cinema, data saver, субтитры);",
                  "chetmedia:whats-new:v:* — «Что нового» уже показано;",
                  "chetmedia_age16_ok — подтверждение возраста для отдельных тайтлов;",
                  "история поиска, хост-клейм комнаты, PWA offline meta, keybinds плеера.",
                ]}
              />
            </>
          ),
        },
        {
          id: "optional",
          title: "Необязательные / аналитика",
          content: (
            <>
              <p>
                На момент публикации этой редакции{" "}
                <strong className="text-white">сторонних аналитических и рекламных cookies нет</strong>
                . Компонент загрузки необязательных скриптов (`ConsentGatedScripts`) активируется
                только при согласии «Принять все» — чтобы будущие счётчики не включались «по
                умолчанию».
              </p>
              <p>
                Cloudflare (прокси/DNS) может ставить свои технические cookies на уровне сети —
                это инфраструктура доставки, не наш рекламный трекер. Подробнее — в{" "}
                <a href="/legal/privacy" className="text-[var(--accent)] hover:underline">
                  Политике конфиденциальности
                </a>
                .
              </p>
            </>
          ),
        },
        {
          id: "manage",
          title: "Как управлять",
          content: (
            <>
              <LegalList
                items={[
                  "принять или ограничить cookies через баннер при первом визите;",
                  "отключить cookies в браузере — вход и часть prefs перестанут работать;",
                  "очистить данные сайта — сбросятся согласие, гостевой прогресс и prefs плеера;",
                  "выйти из аккаунта — удалит session cookie.",
                ]}
              />
              <div className="mt-4">
                <LegalAdminBlock compact />
              </div>
            </>
          ),
        },
        {
          id: "changes",
          title: "Изменения",
          content: (
            <p>
              Актуальная редакция всегда на этой странице с датой обновления. Существенные
              изменения cookies/трекеров отражаются здесь и могут дублироваться в Devblog.
            </p>
          ),
        },
      ]}
    />
  );
}
