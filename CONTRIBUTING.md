# Как внести вклад в ChetMedia

Спасибо за интерес к проекту! Ниже — всё, что нужно, чтобы запустить его локально и отправить изменения.

## Структура

| Путь | Что внутри |
| --- | --- |
| `apps/web` | Next.js 16 приложение (UI, API, SQLite, jobs, админка) |
| `services/anicli` | Python FastAPI bridge к провайдерам каталога/стримов (`:5055`) |
| `apps/android-shell` | Kotlin WebView-оболочка для телефонов и Android TV |
| `apps/desktop-shell` | Tauri 2 оболочка для Windows + Discord Rich Presence |
| `deploy/oracle` | Шаблоны production-деплоя: systemd, nginx, скрипты сборки |
| `docs/TECHNICAL.md` | Подробная техническая документация |

## Локальный запуск

Требования: **Node.js 22+**, **Python 3.11+**, npm.

```bash
# 1. Зависимости
npm ci --prefix apps/web
python -m venv services/anicli/.venv
services/anicli/.venv/bin/pip install -r services/anicli/requirements.txt   # Windows: services\anicli\.venv\Scripts\pip

# 2. Переменные окружения
cp apps/web/.env.example apps/web/.env.local
# заполните как минимум AUTH_SECRET (любая длинная случайная строка)

# 3. База данных и админ
npm run db:migrate --prefix apps/web
npm run create-admin --prefix apps/web

# 4. Запуск (два терминала)
source services/anicli/.venv/bin/activate   # Windows: services\anicli\.venv\Scripts\Activate.ps1
npm run anicli   # bridge на 127.0.0.1:5055
npm run dev      # сайт на http://127.0.0.1:3000
```

Интеграции (Discord, Telegram, SMTP, Shikimori OAuth, Redis) необязательны для локальной разработки — без соответствующих переменных функции просто отключаются. Полный список переменных — в [`apps/web/.env.example`](apps/web/.env.example) и разделе 17 [`docs/TECHNICAL.md`](docs/TECHNICAL.md).

## Перед отправкой PR

Запустите из `apps/web` те же проверки, что и CI:

```bash
npm run lint
npm run typecheck
npm run smoke
npm run check:invariants
npm run build
```

Правила:

- Изменения backend-логики сопровождайте проверкой в `apps/web/scripts/check-*.ts` (по образцу существующих) и подключайте её в `smoke` или `check:invariants`.
- Миграции БД — только новыми файлами в `apps/web/src/lib/db/migrations/`, существующие не редактируйте.
- Не коммитьте секреты, `.env*` (кроме `*.example`), базы SQLite, ключи подписи и любые адреса/доступы к своим серверам.
- Сообщения коммитов — в стиле [Conventional Commits](https://www.conventionalcommits.org/): `feat(web): …`, `fix(anicli): …`, `docs: …`.
- Интерфейс сайта — на русском; идентификаторы, комментарии в коде и имена переменных — на английском.

## Issues

- Баги и предложения — через [GitHub Issues](../../issues) с использованием шаблонов.
- Уязвимости **не** публикуйте в Issues — см. [SECURITY.md](SECURITY.md).

Участвуя в проекте, вы соглашаетесь соблюдать [Кодекс поведения](CODE_OF_CONDUCT.md). Отправляя PR, вы соглашаетесь с тем, что ваш вклад распространяется под [лицензией MIT](LICENSE).
