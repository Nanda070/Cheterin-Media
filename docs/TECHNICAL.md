# ChetMedia — техническая документация

> **Аудитория:** разработчики и люди с доступом к репозиторию.  
> Файл только в git (`docs/TECHNICAL.md`). **Не** публикуется как страница сайта, **не** лежит в `apps/web/public/`, **не** имеет маршрута на chetmedia.com.  
> Идентификаторы кода, пути, env-переменные и API-маршруты — на английском, как в репозитории.

Последняя сверка с кодовой базой: сентябрь 2026. Источники продукта и истории: корневой `README.md`, `deploy/oracle/README.md`, `apps/web/src/lib/changelog/entries.ts` (devblog).

---

## Оглавление

1. [Обзор продукта](#1-обзор-продукта)
2. [Монорепозиторий](#2-монорепозиторий)
3. [Стек](#3-стек)
4. [Архитектура и поток запросов](#4-архитектура-и-поток-запросов)
5. [Страницы (43)](#5-страницы-43)
6. [API routes Next.js (55)](#6-api-routes-nextjs-55)
7. [Bridge AniCLI (`:5055`)](#7-bridge-anicli-5055)
8. [Доменные возможности](#8-доменные-возможности)
9. [Слой данных](#9-слой-данных)
10. [Auth и роли](#10-auth-и-роли)
11. [Отключённые / удалённые функции](#11-отключённые--удалённые-функции)
12. [Переменные окружения (только имена)](#12-переменные-окружения-только-имена)
13. [Деплой и ops](#13-деплой-и-ops)
14. [Changelog / devblog](#14-changelog--devblog)
15. [Ключевые решения «почему так»](#15-ключевые-решения-почему-так)
16. [Карта важных файлов](#16-карта-важных-файлов)

---

## 1. Обзор продукта

**ChetMedia** ([chetmedia.com](https://chetmedia.com)) — аниме-платформа Cheterin Group: каталог, просмотр, личный кабинет и совместный просмотр.

- Большая часть каталога и плеера доступна **без регистрации**.
- Аккаунт даёт: синхронизацию прогресса, списки, соцфункции, уведомления, комнаты Watch Party, Drop Night, настройки приватности.
- Целевая аудитория: от 16 лет (или возраста цифровой дееспособности); детали в `/legal/terms`.
- Сообщество: Discord [discord.gg/cheterin](https://discord.gg/cheterin).

Production сейчас на **AWS** (`16.16.78.165`). Набор скриптов деплоя исторически лежит в `deploy/oracle/` (имя от прежнего Oracle/OCI playbook) — использовать для layout/systemd/nginx, **не** как указание текущего облака.

Домен куплен на Namecheap; DNS и orange-cloud proxy — через Cloudflare на origin IP.

---

## 2. Монорепозиторий

```
Cheterin-Media/
├── apps/web/                 # Next.js 16 приложение (основной продукт)
├── services/anicli/          # Python FastAPI bridge к провайдерам стримов/каталога
├── deploy/oracle/            # Production bootstrap, systemd, nginx, build-web.sh
├── scripts/                  # Вспомогательные smoke/debug (Python)
├── docs/                     # Документация для разработчиков (этот файл)
├── .cursor/rules/            # Правила агента: production-access, post-approval-deploy
├── package.json              # Корневые npm-скрипты → apps/web + anicli
└── README.md                 # Пользовательско-продуктовое описание репо
```

| Путь | Назначение |
|------|------------|
| `apps/web` | UI, Route Handlers, SQLite (Drizzle + better-sqlite3), auth, jobs, admin |
| `services/anicli` | Локальный HTTP API на `:5055`: поиск/каталог/resolve стримов |
| `deploy/oracle` | `setup.sh`, `build-web.sh`, unit-файлы, nginx conf, `.env.production.example` |
| `scripts/` | `smoke.py`, `debug_stream.py` — ручная диагностика, не runtime |
| `.cursor/rules/*.mdc` | Ops-факты для агентов: IP, SSH-ключ (путь к `.ppk`, не содержимое), push+deploy после approve |

Корневой `package.json`:

- `npm run dev|build|start|lint` → `apps/web`
- `npm run anicli` → `python services/anicli/server.py`

Рабочая директория web-приложения при `next start`: `apps/web` (отсюда `data/chetmedia.db`, `data/catalog_snapshot.json`).

---

## 3. Стек

| Слой | Технологии |
|------|------------|
| Frontend / SSR | **Next.js 16.2.x** (App Router), **React 19**, **Tailwind CSS 4** |
| Сборка | `next build --webpack`; low-RAM: `CHETMEDIA_LOW_RAM_BUILD=1` |
| Player | **hls.js**; same-origin proxy `/api/proxy/hls` |
| БД | **SQLite** через **better-sqlite3** + **Drizzle ORM** |
| Валидация | **zod** |
| Auth crypto | **bcryptjs**, **jose**, **otplib** (TOTP), cookie-сессии |
| Почта | **nodemailer** (SMTP OTP / reset) |
| Discord bot presence + slash | **discord.js** (`scripts/discord-presence.mjs`; register: `register-discord-commands.mjs`) |
| Bridge | **Python 3**, **FastAPI**, **uvicorn**, пакет **anicli-api** |
| Edge / reverse proxy | **Cloudflare** → **nginx** :80/:443 → Next :3000 |
| Process manager | **systemd**: `chetmedia-web`, `chetmedia-bridge`, `chetmedia-jobs.timer`, `chetmedia-discord-presence` |

Node на production: **22** (NodeSource в `setup.sh`). Шрифты self-hosted в `apps/web/src/fonts` — build не ходит в Google Fonts.

---

## 4. Архитектура и поток запросов

```
Internet
   │
   ▼
Cloudflare (DNS + orange proxy, SSL Full/Strict)
   │
   ▼
AWS VM 16.16.78.165
   ufw + nginx :80/:443
   │
   ├─→ 127.0.0.1:3000  Next.js (chetmedia-web)
   │         │
   │         ├─ SQLite  apps/web/data/chetmedia.db
   │         ├─ snapshot apps/web/data/catalog_snapshot.json
   │         └─→ 127.0.0.1:5055  anicli bridge (chetmedia-bridge)
   │                   └─ внешние API: AniLibria/Aniliberty, Kodik, Alloha, Collaps, …
   │
   └─ (не наружу) :3000 и :5055 только loopback
```

**Важные инварианты:**

1. Публичны только HTTP/HTTPS через nginx. Bridge **не** проксируется наружу.
2. HLS-сегменты для браузера идут через `/api/proxy/hls` (same-origin через CF) — критично для доступности из РФ и CORS/Referer.
3. Alloha iframe **не** проксируется — запасной iframe-источник.
4. Post-login redirects строятся из `SITE_URL`, не из `req.url` (иначе за nginx получится `127.0.0.1:3000`).
5. Cloudflare: Rocket Loader **Off** (ломает hls.js); cache bypass для `/api/`; WebSockets On.

Фоновые задачи: `chetmedia-jobs.timer` каждые ~10 минут дергает защищённый `/api/jobs/cron` с `Authorization: Bearer $CRON_SECRET`.

---

## 5. Страницы (43)

Все под `apps/web/src/app/**/page.tsx`.

### Публичные / продукт

| Маршрут | Назначение |
|---------|------------|
| `/` | Главная: онгоинги, карусели, continue watching, рекомендации со snapshot, streak-подсказка |
| `/catalog` | Единый каталог (фильтры жанров/сорт, виртуальный скролл при ≥24 карточках) |
| `/search` | Поиск (UI поверх `/api/search`) |
| `/top` | Топы / рейтинговые подборки |
| `/schedule` | Календарь онгоингов |
| `/anime/[slug]` | Карточка тайтла: метаданные, сезоны/франшиза, трейлер, списки, комментарии |
| `/watch/[slug]/[episode]` | Плеер серии: провайдеры, качество, Cinema Mode, skip, комментарии с таймкодом |
| `/list` | Свои списки + вкладка history (`?status=…`) |
| `/u/[username]` | Публичный профиль |
| `/u/[username]/list` | Публичные списки пользователя |
| `/friends` | Друзья / запросы |
| `/community` | Хаб сообщества |
| `/authors` | Авторы / команда |
| `/threads` | Лента «Чредс» |
| `/threads/[publicId]` | Один пост Чредс |
| `/room/new` | Создание Watch Party |
| `/room/join` | Вход по гостевому invite-коду |
| `/room/[code]` | Комната: синхрон, очередь, чат, реакции, Cinema от хоста |
| `/drop` | Список Drop Night |
| `/drop/[publicId]` | Карточка дропа: countdown → join в комнату |
| `/notifications` | In-app уведомления |
| `/status` | Публичный статус сервисов |
| `/devblog` | Архив обновлений из `changelog/entries.ts` |
| `/login`, `/register` | Вход / регистрация (+ OTP) |
| `/forgot-password`, `/reset-password` | Сброс пароля по SMTP-ссылке |
| `/settings` | Кабинет: профиль, привязки, безопасность, приватность, recap |
| `/settings/confirm-email` | Подтверждение смены email |
| `/legal/terms`, `/legal/privacy`, `/legal/dmca` | Юридические страницы |

### Auth-редиректы (совместимость)

| Маршрут | Поведение |
|---------|-----------|
| `/auth/telegram` | **Redirect** → `/settings?tab=links` (Login Widget снят) |

### Shorts (отключены)

| Маршрут | Поведение |
|---------|-----------|
| `/shorts` | **Redirect** → `/` |
| `/shorts/[publicId]` | Страница ещё в дереве; продукт Shorts отключён (см. §11) |

### Админка

| Маршрут | Доступ / назначение |
|---------|---------------------|
| `/admin` | Пользователи, статистика, audit банов (admin **или** moderator) |
| `/admin/moderation` | Очередь жалоб |
| `/admin/threads` | Модерация Чредс |
| `/admin/shorts` | Legacy UI шортсов (раздел продукта выключен) |
| `/admin/rooms` | Комнаты |
| `/admin/drops` | Управление Drop Night |
| `/admin/flags` | Feature flags + rollout (**admin**) |
| `/admin/health` | Health, jobs, cache, SQLite backup/restore (**admin** для DB) |

---

## 6. API routes Next.js (55)

Файлы: `apps/web/src/app/api/**/route.ts`.

### Auth / identity

| Route | Methods | Назначение |
|-------|---------|------------|
| `/api/auth/discord` | GET | Старт Discord OAuth |
| `/api/auth/discord/callback` | GET | Callback Discord → сессия / привязка |
| `/api/auth/telegram` | GET | Legacy: redirect на settings (не login) |
| `/api/auth/telegram/callback` | GET | Legacy stub/redirect |
| `/api/auth/shikimori` | GET | Старт Shikimori OAuth |
| `/api/auth/shikimori/callback` | GET | Callback → токены в `shikimori_oauth_tokens` |
| `/api/auth/otp/send` | POST | Email OTP (регистрация / верификация) |
| `/api/auth/otp/verify` | POST | Проверка OTP |
| `/api/telegram/webhook` | POST | Webhook бота: link-коды, 2FA-доставка (секрет заголовка) |
| `/api/guest/merge` | POST | Слияние гостевого прогресса после логина |
| `/api/avatar/upload` | POST | Загрузка аватара |
| `/api/avatar/[userId]` | GET | Отдача аватара |

### Каталог / watch

| Route | Methods | Назначение |
|-------|---------|------------|
| `/api/search` | GET | Поиск (snapshot + bridge) |
| `/api/search/history` | GET, POST | История запросов пользователя |
| `/api/random` | GET | Случайный тайтл |
| `/api/watch/resolve` | GET | Резолв источников серии (через bridge + `resolve_cache`) |
| `/api/proxy/hls` | GET | Same-origin HLS/MP4 proxy, rewrite m3u8, allowlist хостов |
| `/api/skip-marks` | GET, POST | OP/ED skip marks |
| `/api/progress` | GET, POST, DELETE | Прогресс эпизода + влияние на streaks |
| `/api/ratings` | GET, POST | Оценки пользователя |

### Списки / соцслой

| Route | Methods | Назначение |
|-------|---------|------------|
| `/api/lists` | GET, POST, DELETE | Статусы watching/planned/completed/dropped/rewatching |
| `/api/lists/export` | GET | Экспорт списков |
| `/api/lists/shikimori` | GET, POST | Импорт / sync Shikimori |
| `/api/list-preferences` | GET, PATCH | Скрытие дефолтных списков в навигации |
| `/api/categories` | GET, POST, PATCH, DELETE | Пользовательские категории |
| `/api/friends` | GET, POST | Дружба (pending/accepted) |
| `/api/friends/feed` | GET | «Друзья смотрят» |
| `/api/follows` | GET, POST, DELETE | Односторонние подписки |
| `/api/settings/privacy` | POST | `activityVisible` и пр. |
| `/api/notifications` | GET, PATCH | In-app уведомления / mark read |
| `/api/recap/monthly` | GET | Месячная статистика (season recap) |
| `/api/comments` | GET, POST, DELETE | Комментарии к аниме/эпизоду |
| `/api/comments/report` | POST | Жалоба на комментарий (legacy path) |
| `/api/reports` | POST | Унифицированные жалобы (thread/comment/short) |
| `/api/reactions` | GET, POST, DELETE | Реакции на threads/shorts |

### Комнаты / Drop Night

| Route | Methods | Назначение |
|-------|---------|------------|
| `/api/rooms` | GET, POST, PATCH | Создать/прочитать/синк комнаты (вкл. `cinemaMode`) |
| `/api/rooms/invite` | POST, PUT | Гостевые invite-коды |
| `/api/rooms/mute` | GET, POST | Мут ника в чате комнаты |
| `/api/drops` | GET, POST | Список / создание (права) Drop Night |
| `/api/drops/[publicId]/join` | POST | Join → комната с cinemaMode |

### Threads

| Route | Methods | Назначение |
|-------|---------|------------|
| `/api/threads` | GET, POST | Лента / создание |
| `/api/threads/[publicId]` | PATCH, DELETE | Скрыть/пин/удалить |
| `/api/threads/upload` | POST | Upload изображения |
| `/api/threads/file/[filename]` | GET | Отдача файла |
| `/api/threads/bulk` | POST | Массовые операции модерации |

### Jobs / admin

| Route | Methods | Назначение |
|-------|---------|------------|
| `/api/jobs/cron` | GET, POST | Защищённый tick: enqueue `notify_new_episodes` + `processJobQueue` |
| `/api/admin/users` | GET, PATCH | Пользователи, бан, роль, пароль |
| `/api/admin/reports` | GET, PATCH | Очередь жалоб |
| `/api/admin/rooms` | GET, PATCH, DELETE | Админ комнат |
| `/api/admin/drops` | GET, PATCH | Админ Drop Night |
| `/api/admin/flags` | GET, POST, PATCH | Feature flags / rollout |
| `/api/admin/jobs` | GET, POST | Просмотр / enqueue jobs |
| `/api/admin/cache` | POST | Сброс/прогрев кешей |
| `/api/admin/db/backup` | GET | SQLite backup (admin) |
| `/api/admin/db/restore` | POST | SQLite restore (admin) |

**Итого:** 55 файлов `route.ts` (совпадает с glob репозитория).

---

## 7. Bridge AniCLI (`:5055`)

Код: `services/anicli/server.py` (+ модули unified catalog). Env читается из `apps/web/.env.local` через `env_loader.py`.

| Endpoint | Method | Назначение |
|----------|--------|------------|
| `/health` | GET | ok + engine/source flags |
| `/search` | GET | Поиск AniLibria (`q`) |
| `/ongoing` | GET | Онгоинги AniLibria |
| `/catalog` | GET | Пагинированный AniLiberty catalog |
| `/catalog/unified` | GET | Дедуп-каталог AniLibria + Alloha + Kodik; фильтры `q/genre/sort/order`; disk+memory cache ~45 мин |
| `/catalog/genres` | GET | Агрегат жанров из unified cache |
| `/search/unified` | GET | Кросс-поиск (Collaps — search-only, через unified search) |
| `/lookup/{provider}/{release_id}` | GET | Метаданные для slug’ов `-kd/-ah/-cl` (+ legacy animevost soft) |
| `/release/{release_id}` | GET | Релиз AniLibria + эпизоды |
| `/resolve` | GET | Стримы эпизода: AniLibria + параллельно Kodik/Collaps/Alloha |

Параметры `/resolve` (важные): `title`, `episode`, `title_en`, `shikimori_id`, `anilibria_id`, `kind`, `year`, `skip_anilibria`, `providers`.

**Порядок провайдеров в UI** (`apps/web/src/lib/watch/sources.ts`):

1. `anilibria`
2. `kodik`
3. `collaps`
4. `alloha`

SSR старается жёстко брать AniLibria по `anilibria_id`; клиентский enrich не должен подменять уже найденный AL fuzzy-хитом. Селектор серий ограничивает «призрачные» эпизоды через `selectableEpisodesTotal` / Shikimori `episodesAired`.

---

## 8. Доменные возможности

### 8.1 Каталог и snapshot

- Единый каталог через bridge `/catalog/unified` и клиент `fetchUnifiedCatalogCached`.
- На диске: `apps/web/data/catalog_snapshot.json` (`rememberCatalogSnapshot` / `getCachedCatalogPage`), TTL порядка **45 минут** (чтение допускает более старый snapshot как stale).
- Home, cron notifications и warmup опираются на snapshot, чтобы не раздувать Next `fetch-cache` и не долбить bridge.
- Жанр «Мультфильм» скрыт из избранных фильтров UI, но тайтлы не выкидываются из browse.
- Отдельного 18+/hentai-каталога **нет** (см. §11).

### 8.2 Плеер

- `watch-player.tsx` + hls.js; качества, озвучки, PiP, скорость, субтитры, Chromecast/AirPlay (best-effort), hotkeys.
- Не-iframe URL прогоняются через `proxiedHlsUrl` → `/api/proxy/hls`.
- Proxy: allowlist CDN-хостов, правильные Referer/Origin per provider, rewrite playlist, вырезание типичных ad-path сегментов, `Cache-Control: no-store`.
- **Cinema Mode:** иммерсивный UI, ambient с постера, theater lights на паузе; prefs в localStorage; в комнатах флаг `rooms.cinemaMode` синхронизирует хост → гости.
- **Skip marks:** провайдерские `opening`/`ending` + таблица `anime_skip_marks` (ручные/community).
- Watch stamp: shareable PNG «досмотрел ep.N».
- Feature flag `new_player_ui` — A/B порядок/эксперимент UI провайдеров.

### 8.3 Комнаты (Watch Party)

- Таблицы: `rooms`, `room_queue`, `room_messages`, `room_reactions`, `room_mutes`, `room_invites`.
- Синк: `playing`, `currentTime`, `syncRevision`, episode/slug; polling PATCH от хоста.
- Гостевые invite-коды (TTL, maxUses) без Discord/login → `/room/join`.
- Очередь тайтлов, emoji-реакции, чат, mute по нику.

### 8.4 Drop Night

- `drop_nights`: scheduled → live → ended/cancelled.
- Countdown на `/drop/[publicId]`; join создаёт/привязывает комнату, часто с `cinemaMode: true`.
- Админ: `/admin/drops` + `/api/admin/drops`.
- Discord-оповещение при live: `DISCORD_DROP_WEBHOOK_URL` (приоритет), иначе fallback на `DISCORD_THREADS_WEBHOOK_URL`.

### 8.5 Threads («Чредс»)

- Посты админов/модераторов; upload картинок; pin/hide/delete.
- Зеркало в Discord через `DISCORD_THREADS_WEBHOOK_URL` (только Threads; Drop Night — отдельный ключ).
- Реакции `content_reactions`; жалобы через `/api/reports`.
- Flag `threads` (+ env `FEATURE_DISABLE_THREADS`).

### 8.6 Списки и Shikimori

- Статусы: watching | planned | completed | dropped | rewatching.
- Кастомные `user_categories` / items.
- Импорт по username и OAuth write-back (`shikimori_oauth_tokens`) при POST/DELETE списков.
- Экспорт `/api/lists/export`.
- На профиле «Просмотрено» может схлопывать сезоны франшизы.

### 8.7 Discord / Telegram

| Канал | Роль |
|-------|------|
| Discord OAuth | **Вход / привязка аккаунта** |
| Discord bot token | DM-уведомления о сериях + отдельный process Rich Presence **бота** (не user RPC) |
| Telegram | **Только привязка** через deep-link бота (Start + link code). **Нет** Login Widget / Confirm login |
| Telegram 2FA | Опция «По коду Telegram»: после пароля — 6-значный код (hash, 10 мин, лимит попыток) |
| Webhook | `/api/telegram/webhook` + `TELEGRAM_WEBHOOK_SECRET` |

Browser Notification API — отдельный opt-in (`browserEpisodeNotifications`).

### 8.8 2FA

- TOTP (`totpSecret` / backup codes) — классический authenticator.
- Telegram 2FA — таблица `telegram_two_factor_codes`.

### 8.9 Уведомления и streaks

- In-app: `notifications` с `dedupeKey`.
- External: Telegram/Discord DM; дедуп в `external_notification_deliveries`.
- Cursor онгоингов: `anime_episode_cursors`.
- Job `notify_new_episodes` (+ после catalog refresh/warmup).
- Per-title колокольчик: `user_lists.episodeNotifications`.
- Streaks: `user_streaks`, календарь Europe/Moscow.

### 8.10 Recap

- `/api/recap/monthly` + UI в settings: месячная статистика, shareable PNG.

### 8.11 Админка и флаги

- Роли: `user` | `moderator` | `admin` (`canModerate` = admin∨moderator).
- Moderator: пользователи (бан/пароль), threads, reports, rooms/drops/shorts UI; **не** меняет health/flags/DB как full admin (см. changelog 2026-08-18).
- Flags в БД: `threads`, `new_player_ui` (+ rollout 0–100, bucket sha256(`${subjectId}:${flagKey}`)).
- Env force-off перекрывает БД.

### 8.12 Jobs / cron

Типы (`apps/web/src/lib/jobs/queue.ts`):

| type | Что делает |
|------|------------|
| `catalog_refresh` | Unified catalog refresh → snapshot → notify |
| `catalog_warmup` | Ongoing + catalog + snapshot + notify + resolve warmup top-400 |
| `resolve_warmup` | Prefetch `/api/watch/resolve` для топа |
| `notify_new_episodes` | Детект новых серий + доставка |

`MAX_ATTEMPTS = 3`, backoff `attempts * 30s`. Cron route без `CRON_SECRET` отвечает 401.

---

## 9. Слой данных

### 9.1 SQLite schema (сводка таблиц)

Источник: `apps/web/src/lib/db/schema.ts`. Схема **auto-migrate** при первом `getDb()`.

| Таблица | Суть |
|--------|------|
| `users` | Аккаунт, роли, Discord/Telegram/Shikimori ids, 2FA, notification flags, privacy |
| `sessions` | Cookie `chetmedia_session` → session id, 30 дней |
| `password_reset_tokens`, `email_change_tokens`, `email_otp` | Почта/сброс |
| `user_lists`, `user_categories`, `user_category_items` | Списки |
| `episode_progress` | Продолжить просмотр |
| `comments`, `comment_reports` | Комментарии + legacy reports |
| `ratings` | Оценки |
| `friendships`, `user_follows` | Соцграф |
| `rooms`, `room_queue`, `room_reactions`, `room_messages`, `room_mutes`, `room_invites` | Watch Party |
| `shorts`, `short_reports`, `shorts_settings` | Legacy Shorts schema |
| `threads`, `content_reactions` | Чредс |
| `background_jobs`, `feature_flags` | Jobs / flags |
| `shikimori_oauth_tokens` | OAuth write-back |
| `resolve_cache`, `resolve_metrics`, `catalog_metrics` | Кеш/метрики resolve и snapshot |
| `anime_skip_marks` | Skip OP/ED |
| `search_history` | Поиск |
| `notifications`, `external_notification_deliveries` | Алерты |
| `telegram_two_factor_codes`, `telegram_link_codes` | TG link/2FA |
| `reports` | Унифицированные жалобы |
| `user_streaks` | Серии дней |
| `ban_audit_log` | Аудит банов |
| `anime_episode_cursors` | Курсор серий для notify |
| `drop_nights` | Drop Night |

Колонка `users.adultContent` — **unused legacy** после удаления dedicated adult catalog.

### 9.2 Стратегия кеширования

| Слой | Где | Зачем |
|------|-----|-------|
| Catalog snapshot | `data/catalog_snapshot.json` | Home/cron/browse fallback без unbounded Next revalidate |
| Bridge unified cache | memory + disk в anicli | Полный crawl ~45 мин TTL |
| `resolve_cache` | SQLite | Короткий TTL ответов `/api/watch/resolve` |
| Next `fetch-cache` | `.next/cache/fetch-cache` | **Опасно на маленьком диске** — не плодить `next: { revalidate }` без нужды |
| Admin metrics | `catalog_metrics` / `resolve_metrics` | Observability |

Safe cleanup fetch-cache: stop app → удалить `.next/cache/fetch-cache` (или `.next`) → rebuild. SQLite и uploads не трогает. `build-web.sh` чистит `.next/cache` перед сборкой.

---

## 10. Auth и роли

- Cookie: **`chetmedia_session`** (httpOnly, sameSite=lax, secure в production), значение = id строки `sessions`.
- `getCurrentUser()` — request-scoped `cache()`; banned → сессия сбрасывается.
- Роли:
  - `user` — обычный
  - `moderator` — модерация контента/пользователей (ограниченный admin UI)
  - `admin` — полный доступ (flags, health DB backup, roles)
- Публичный бейдж «Команда 404» — `isTeam404Member` (username/email allowlist в `lib/auth/team.ts`), не роль БД.
- Discord OAuth: вход или link.
- Telegram: **только link**, не login.
- Регистрация: email + password + OTP (SMTP).
- Guest progress merge после логина.

---

## 11. Отключённые / удалённые функции

| Функция | Состояние |
|---------|-----------|
| **Shorts** | Продукт отключён: `/shorts` → `/`, API/генерация/crawl не используются в runtime-потоке; README: старые записи удалены из production SQLite; таблицы schema остаются legacy |
| **Hentai / 18+ catalog** | Dedicated раздел, меню, hanime bridge и adult gating **удалены**. Тайтлы с жанром «Хентай» могут оставаться в общем каталоге |
| **Telegram Login Widget** | Удалён; страницы/API редиректят в settings |
| **AnimeVost как live API** | Lookup soft-stub / legacy slug; не основной путь |

---

## 12. Переменные окружения (только имена)

Секреты **не** документируются и **не** коммитятся. Шаблон: `deploy/oracle/.env.production.example` → `apps/web/.env.local` на VM.

### Core

- `DATABASE_URL`
- `AUTH_SECRET`
- `SITE_URL`
- `NEXT_PUBLIC_SITE_URL`
- `SHIKIMORI_USER_AGENT`
- `ANICLI_API_URL`
- `ANILIBRIA_API_BASE`
- `ANILIBERTY_API_URL` / `NEXT_PUBLIC_ANILIBRIA_CDN` (CDN/poster helpers)

### Provider tokens

- `KODIK_TOKEN`
- `KODIK_API_HOSTS` (optional)
- `ALLOHA_TOKEN`
- `ALLOHA_SECRET_TOKEN`
- `COLLAPS_TOKEN`

### Discord

- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `DISCORD_REDIRECT_URI`
- `DISCORD_THREADS_WEBHOOK_URL`
- `DISCORD_DROP_WEBHOOK_URL` (Drop Night; empty → fallback Threads webhook)
- `DISCORD_BOT_TOKEN`

### Telegram

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_BOT_USERNAME`
- `TELEGRAM_WEBHOOK_SECRET`

### Shikimori OAuth

- `SHIKIMORI_OAUTH_CLIENT_ID`
- `SHIKIMORI_OAUTH_CLIENT_SECRET`
- `SHIKIMORI_OAUTH_REDIRECT_URI`

### SMTP

- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`

### Jobs / flags / build / admin CLI

- `CRON_SECRET`
- `FEATURE_DISABLE_THREADS`
- `FEATURE_DISABLE_NEW_PLAYER_UI`
- `CHETMEDIA_LOW_RAM_BUILD`
- `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (только `create-admin.ts`)
- `NODE_ENV` (стандарт Node/Next)

---

## 13. Деплой и ops

### 13.1 Production facts

| | |
|--|--|
| IP | `16.16.78.165` (AWS) |
| SSH | `ubuntu@…`, ключ PuTTY `.ppk` **вне репо** (`Documents\Keys\chetmediaws.ppk`) |
| Типичный APP_ROOT | `/home/ubuntu/Cheterin-Media` или `/opt/chetmedia` |
| DNS | Namecheap → Cloudflare orange → origin |
| Deploy kit path | `deploy/oracle/` (имя историческое) |

Правила агента: `.cursor/rules/production-access.mdc`, `post-approval-deploy.mdc` — после user-approved задачи: commit (если просили) → push → SSH build.

### 13.2 Rebuild

```bash
sudo bash ~/Cheterin-Media/deploy/oracle/build-web.sh
```

Pipeline: `git pull` → stop web/bridge → clear `.next/cache` → `npm run build` → verify `BUILD_ID` → restart → nginx conf copy/test/reload. При ошибке сборки сервисы остаются stopped.

### 13.3 Systemd units

| Unit | Роль |
|------|------|
| `chetmedia-web.service` | `next start` :3000, `EnvironmentFile` → `.env.local` |
| `chetmedia-bridge.service` | `server.py` :5055 |
| `chetmedia-jobs.service` + `.timer` | каждые 10 мин → `/api/jobs/cron` |
| `chetmedia-discord-presence.service` | Gateway: статус бота + slash `/info` `/schedule` `/search` `/room` |

### 13.4 Nginx / Cloudflare

- `deploy/oracle/nginx/chetmedia.conf` — reverse proxy, длинные timeout’ы под HLS.
- `websocket-map.conf` — `$connection_upgrade`.
- CF: SSL Full/Strict, Rocket Loader Off, bypass `/api/`, WebSockets On.

### 13.5 Локальная разработка

```bash
# terminal 1
npm run anicli
# terminal 2
npm run dev   # 127.0.0.1:3000
```

Создать админа: `cd apps/web && npm run create-admin`.

---

## 14. Changelog / devblog

Продуктовая история для людей: страница `/devblog`, данные в `apps/web/src/lib/changelog/entries.ts` (`CHANGELOG_ENTRIES`).

Краткая линия (не полный дамп):

- 2026-07 — старт Next+SQLite, каталог/плеер, аккаунты/админка
- 2026-08-01…08 — комнаты, списки, Чредс, Shorts (позже off), Cinema, Drop Night, streaks, PWA
- 2026-08-10 — плеер 2.1 (субтитры, cast, offline PWA)
- 2026-08-18 — moderator role, A/B flags, DB backup, Shikimori OAuth write-back, recap
- 2026-08-20 — CF + доступ из РФ
- 2026-08-21 — Telegram link/2FA/notify; Shorts off; Discord bot presence
- 2026-08-26…30 — профили/франшизы, legal, hentai catalog removed, ghost episodes fix

Использовать entries как источник «что уже было», не как API.

---

## 15. Ключевые решения «почему так»

| Решение | Почему |
|---------|--------|
| On-disk `catalog_snapshot` вместо unbounded `revalidate` | Маленький VPS-диск: Next fetch-cache растёт без контроля; snapshot стабилен для home/cron |
| Same-origin `/api/proxy/hls` | Доступность из РФ через CF; обход CORS/hotlink; единый Referer; Alloha остаётся iframe |
| Порядок anilibria→kodik→collaps→alloha | AniLibria — основной HLS; остальные — запасные озвучки/наличие |
| Strict `anilibria_id` + kind/year на resolve | Иначе fuzzy search путает франшизы (пример: Helluva Boss vs «Адский рай») |
| Селектор серий от Shikimori aired | Провайдеры часто отдают planned cour size → «призрачные» серии |
| Telegram bot link, не Login Widget | Нет входа через TG Confirm; привязка под контролем сайта + webhook |
| Discord OAuth для login, bot отдельно | User RPC из браузера невозможен; presence — статус самого бота |
| SQLite на одной VM | Простота ops для текущего масштаба; backup API в admin health |
| Feature flags + env force-disable | Безопасный rollback без редеплоя; env побеждает БД |
| Jobs в SQLite + systemd timer | Без отдельного Redis/worker; cron secret обязателен |
| Deploy kit `oracle/` на AWS | История миграции с OCI; скрипты валидны, имя директории не меняли |
| Shorts/hentai catalog removed | Продуктовое решение; код страниц-редиректов и legacy tables могут остаться |

---

## 16. Карта важных файлов

| Файл | Зачем читать |
|------|----------------|
| `README.md` | Продуктовый обзор |
| `docs/TECHNICAL.md` | Этот документ |
| `apps/web/package.json` | Зависимости и скрипты web |
| `apps/web/AGENTS.md` | Предупреждение про Next fetch-cache |
| `apps/web/src/lib/db/schema.ts` | Полная схема |
| `apps/web/src/lib/jobs/queue.ts` | Типы джоб |
| `apps/web/src/lib/features/flags.ts` | Flags |
| `apps/web/src/lib/watch/sources.ts` | Провайдеры / merge / episode caps |
| `apps/web/src/lib/catalog/snapshot.ts` | Snapshot TTL/IO |
| `apps/web/src/lib/anicli/client.ts` | Клиент bridge + proxied HLS |
| `apps/web/src/app/api/proxy/hls/route.ts` | Allowlist и rewrite |
| `apps/web/src/components/watch-player.tsx` | Плеер / Cinema |
| `apps/web/src/lib/changelog/entries.ts` | История продукта |
| `services/anicli/server.py` | Bridge endpoints |
| `deploy/oracle/README.md` | Пошаговый prod-гайд |
| `deploy/oracle/build-web.sh` | Rebuild pipeline |
| `.cursor/rules/production-access.mdc` | IP / SSH path |
| `.cursor/rules/post-approval-deploy.mdc` | Push + deploy после approve |

---

*Конец документа. При расхождении с кодом приоритет у кода и свежего `git log`.*
