# ChetMedia

### Аниме-платформа от Cheterin Group

[![Сайт](https://img.shields.io/badge/сайт-chetmedia.com-e11d48?style=for-the-badge)](https://chetmedia.com)
[![Discord](https://img.shields.io/badge/Discord-Cheterin%20Group-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/cheterin)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green?style=for-the-badge)](LICENSE)

**ChetMedia** объединяет каталог аниме, просмотр, личный кабинет и совместный просмотр. Большая часть каталога и плеера доступна без регистрации; аккаунт добавляет синхронизацию прогресса, списки, социальные функции и уведомления.

> **Статус Shorts:** раздел, API, админ-инструменты и генерация Shorts сейчас отключены. Старые записи удалены из production SQLite.

## Возможности

### Каталог и просмотр
- Каталог, поиск, топы, онгоинги, карточки тайтлов и расписание релизов на основе Shikimori/AniLibria данных.
- Плеер с несколькими провайдерами, выбором качества, HLS-проксированием, Cinema Mode и отметками для пропуска опенинга/эндинга.
- Продолжение просмотра: эпизод и позиция сохраняются в профиле и доступны в истории.
- Cloudflare-прокси для публичного сайта и same-origin HLS-маршруты помогают обеспечить доступность для аудитории из РФ.

### Личный кабинет и сообщество
- Регистрация, вход и привязки через Discord и Telegram, публичные профили, подписки и настройки приватности активности.
- Списки «Смотрю», «В планах», «Просмотрено», «Дропнуто», пользовательские категории и импорт списков из Shikimori.
- Уведомления о новых эпизодах по тайтлам из списка, в кабинете и по желанию в личных сообщениях Telegram/Discord, а также серии дней просмотра.
- «Чредс» — новостная и социальная лента сообщества с реакциями и жалобами.
- Watch Party: комнаты с синхронным воспроизведением, очередью, чатом, реакциями и гостевыми приглашениями.
- Drop Night: запланированный общий старт эпизода с комнатой для просмотра.

### Контент и безопасность
- Жалобы на комментарии и записи, модерация и аудит администраторских действий.
- Панели администратора и модератора для пользователей, комнат, публикаций, флагов функций, фоновых задач и состояния сервисов.
- Runtime feature flags и rollout для безопасного включения отдельных возможностей; данные каталога и кеши ориентированы на работу на небольшом VPS.

## Быстрый старт

1. Открой [chetmedia.com](https://chetmedia.com), выбери тайтл в [каталоге](https://chetmedia.com/catalog) или на главной.
2. Войди через Discord или зарегистрируйся, чтобы сохранять прогресс, списки и настройки.
3. Для совместного просмотра создай комнату или используй [гостевое приглашение](https://chetmedia.com/room/join).
4. Проверь [расписание](https://chetmedia.com/schedule) и [Чредс](https://chetmedia.com/threads).

## Основные ссылки

| Раздел | Ссылка |
| --- | --- |
| Каталог · Топ · Расписание | [catalog](https://chetmedia.com/catalog) · [top](https://chetmedia.com/top) · [schedule](https://chetmedia.com/schedule) |
| Профиль · Списки · Комнаты | [settings](https://chetmedia.com/settings) · [list](https://chetmedia.com/list) · [room/join](https://chetmedia.com/room/join) |
| Сообщество | [threads](https://chetmedia.com/threads) · [community](https://chetmedia.com/community) · [authors](https://chetmedia.com/authors) |
| Сервис · Правовое | [status](https://chetmedia.com/status) · [terms](https://chetmedia.com/legal/terms) · [privacy](https://chetmedia.com/legal/privacy) · [cookies](https://chetmedia.com/legal/cookies) · [DMCA](https://chetmedia.com/legal/dmca) |

## Разработка

Исходный код ChetMedia открыт под лицензией [MIT](LICENSE).

- Локальный запуск, проверки и правила PR — [`CONTRIBUTING.md`](CONTRIBUTING.md).
- Архитектура, API, схема данных, jobs и переменные окружения — [`docs/TECHNICAL.md`](docs/TECHNICAL.md).
- Уязвимости — приватно, по [`SECURITY.md`](SECURITY.md).

```bash
npm ci --prefix apps/web
cp apps/web/.env.example apps/web/.env.local
npm run anicli   # терминал 1 (нужен Python с services/anicli/requirements.txt)
npm run dev      # терминал 2 → http://127.0.0.1:3000
```

## Инфраструктура

Монорепозиторий содержит Next.js веб-приложение и AniCLI bridge (AniLibria/Kodik/…). Production использует SQLite, systemd, nginx и Cloudflare; публичны только HTTP/HTTPS, внутренние bridge-сервисы доступны только через loopback.

Подробный production-гайд — [`deploy/oracle/README.md`](deploy/oracle/README.md).

## Telegram и Discord

Telegram **не** используется для входа на сайт (никакого Login Widget / Confirm в Telegram).
Привязка: в кабинете «Привязки» → «Привязать Telegram» → открывается бот → Start.
Нужны `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` и webhook на
`https://chetmedia.com/api/telegram/webhook` (секрет `TELEGRAM_WEBHOOK_SECRET`).

Для Discord-входа нужны `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` и redirect URI. Для личных
уведомлений добавьте бота на сервер/в приложение и задайте `DISCORD_BOT_TOKEN`; доставка зависит
от разрешённых пользователем DM. В кабинете на вкладке «Привязки» отдельно включаются уведомления Discord и Telegram для
тайтлов из «Смотрю», «Пересматриваю» и «В планах». Фоновые `notify_new_episodes`
задачи используют каталоговый snapshot и сохраняют доставку по каналу, поэтому повторные cron
запуски не дублируют эпизод.
На production `chetmedia-jobs.timer` вызывает защищённый `/api/jobs/cron` каждые 10 минут;
для этого обязателен непустой `CRON_SECRET`.

На вкладке «Безопасность» привязанный Telegram можно включить как второй фактор «По коду
Telegram». После проверки пароля при входе генерируется одноразовый шестизначный код: он действует
10 минут, хранится только в виде хеша и удаляется после успешного ввода; число неверных попыток
ограничено.

Discord Rich Presence из браузерного сайта не поддерживается: RPC требует установленного
локального Discord-клиента и desktop-приложения/IPC, а не веб-страницы.

Отдельный systemd-процесс `chetmedia-discord-presence` поддерживает статус самого бота через
Discord Gateway. Он циклично показывает названия аниме и варианты ChetMedia каждые 2–5 минут,
например **Watching «Наруто» · chetmedia.com**. Тот же процесс обрабатывает slash-команды
(`/info`, `/schedule`, `/search`, `/room`) через `InteractionCreate` и отвечает в пределах
лимита Discord (~3 с). Регистрация команд (один раз / после изменений):
`cd apps/web && node scripts/register-discord-commands.mjs` с `DISCORD_BOT_TOKEN` и
`DISCORD_CLIENT_ID`. В Developer Portal поле **Interactions Endpoint URL** должно быть
пустым (отвечает Gateway-бот, не HTTP webhook). Токен только из production `.env.local`;
это не пользовательский Rich Presence.

## Сообщество и возраст

Общение, новости и поддержка: [discord.gg/cheterin](https://discord.gg/cheterin). Сервис рассчитан на пользователей от 16 лет или возраста цифровой дееспособности в их стране; правила 18+ описаны в [условиях](https://chetmedia.com/legal/terms).

## Правовая оговорка

ChetMedia не хранит видео: каталог и плеер используют публичные API и плееры сторонних сервисов (Shikimori, AniLibria, Kodik и др.). Лицензия MIT распространяется только на исходный код этого репозитория — не на контент, данные и товарные знаки третьих лиц, а также не на название и логотип ChetMedia / Cheterin Group. Разворачивая свой экземпляр, вы сами отвечаете за соблюдение условий использования этих сервисов и законодательства своей страны.

## Лицензия

[MIT](LICENSE) © 2026 Cheterin Group

<p align="center"><strong>ChetMedia</strong> · смотри спокойно, делись моментами, заходи в комнату с друзьями.</p>
