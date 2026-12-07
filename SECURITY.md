# Политика безопасности

## Как сообщить об уязвимости

Пожалуйста, **не создавайте публичный Issue** для уязвимостей.

Используйте приватный канал GitHub: вкладка **Security → Report a vulnerability** в этом репозитории ([GitHub Private Vulnerability Reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)).

В сообщении укажите:

- затронутый компонент (`apps/web`, `services/anicli`, `apps/android-shell`, `apps/desktop-shell`, `deploy/`);
- шаги воспроизведения или proof-of-concept;
- оценку влияния.

Мы постараемся ответить в течение 7 дней. Проект поддерживается сообществом на добровольной основе, поэтому сроки исправления не гарантируются.

## Поддерживаемые версии

Исправления выпускаются только для ветки `main`.

## Если вы разворачиваете свой экземпляр

- Задайте уникальные `AUTH_SECRET`, `CRON_SECRET`, `TELEGRAM_WEBHOOK_SECRET`; никогда не используйте значения из `*.example`.
- В production обязателен `REDIS_URL` для rate limit.
- Если сервер стоит за Cloudflare, ограничьте входящие `:80/:443` диапазонами IP Cloudflare — заголовок `CF-Connecting-IP` считается доверенным.
- Bridge `services/anicli` должен слушать только `127.0.0.1`.

Подробнее — [`deploy/oracle/README.md`](deploy/oracle/README.md) и [`docs/TECHNICAL.md`](docs/TECHNICAL.md).
