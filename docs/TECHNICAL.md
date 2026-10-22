# ChetMedia — техническая документация

> **Аудитория:** разработчики и люди с доступом к репозиторию.  
> Файл только в git (`docs/TECHNICAL.md`). **Не** публикуется как страница сайта, **не** лежит в `apps/web/public/`, **не** имеет маршрута на chetmedia.com.  
> Идентификаторы кода, пути, env-переменные и API-маршруты — на английском, как в репозитории.

Последняя сверка с кодовой базой: **2026-09-28** (security/reliability residuals plan A–K local + кабинет/админ/TV). Источники: `apps/web/src/app/**`, `schema.ts`, `jobs/queue.ts`, `lib/catalog/aliases.ts`, `changelog/entries.ts`, `deploy/oracle/`, `docs/PLAN-SECURITY-RELIABILITY-2026-09.md`, `.cursor/rules/`.

**Планы:** audit A–D — `docs/AUDIT-PLAN-2026-09.md`; security/reliability residuals — `docs/PLAN-SECURITY-RELIABILITY-2026-09.md` (authz rooms, RL parity, jobs/notify, vacuum, observability, TV shell).

---

## Оглавление

1. [Обзор продукта](#1-обзор-продукта)
2. [Монорепозиторий](#2-монорепозиторий)
3. [Стек](#3-стек)
4. [Архитектура и поток запросов](#4-архитектура-и-поток-запросов)
5. [Страницы](#5-страницы)
6. [Settings IA (9 вкладок)](#6-settings-ia-9-вкладок)
7. [Admin shell (группы + ?tab=)](#7-admin-shell-группы--tab)
8. [API routes Next.js](#8-api-routes-nextjs)
9. [Bridge AniCLI (`:5055`)](#9-bridge-anicli-5055)
10. [Доменные возможности и feature packs](#10-доменные-возможности-и-feature-packs)
11. [Честность: full vs thin MVP](#11-честность-full-vs-thin-mvp)
12. [Слой данных](#12-слой-данных)
13. [Auth и роли](#13-auth-и-роли)
14. [Jobs](#14-jobs)
15. [Discord и Telegram](#15-discord-и-telegram)
16. [Отключённые / удалённые функции](#16-отключённые--удалённые-функции)
17. [Переменные окружения (только имена)](#17-переменные-окружения-только-имена)
18. [Деплой, QA, notify (Cursor rules)](#18-деплой-qa-notify-cursor-rules)
19. [Changelog / devblog](#19-changelog--devblog)
20. [Ключевые решения «почему так»](#20-ключевые-решения-почему-так)
21. [Карта важных файлов](#21-карта-важных-файлов)
22. [Rate limit (Redis in prod / memory in dev) — D12](#22-rate-limit-redis-in-prod--memory-in-dev--d12)
23. [CI / smoke / test posture](#23-ci--smoke--test-posture)
24. [Operational safety: DB restore policy](#24-operational-safety-db-restore-policy)
24a. [SQLite vacuum under traffic (Phase F)](#24a-sqlite-vacuum-under-traffic-phase-f)
25. [Observability — request IDs + structured errors (MVP)](#25-observability--request-ids--structured-errors-mvp)

---

## 1. Обзор продукта

**ChetMedia** ([chetmedia.com](https://chetmedia.com)) — аниме-платформа Cheterin Group: каталог, просмотр, личный кабинет и совместный просмотр.

- Большая часть каталога и плеера доступна **без регистрации**.
- Аккаунт даёт: синхронизацию прогресса, списки, соцфункции, уведомления, комнаты Watch Party, Drop Night, настройки приватности, battle pass / wrapped / клубы и пр.
- UI **только на русском** (`lang="ru"` в root layout). Отдельного RU/EN switcher **нет**.
- Целевая аудитория: от 16 лет (или возраста цифровой дееспособности); детали в `/legal/terms`.
- Сообщество: Discord [discord.gg/cheterin](https://discord.gg/cheterin).

Production на **AWS** (`16.16.78.165`). Скрипты деплоя исторически в `deploy/oracle/` (имя от прежнего Oracle/OCI playbook) — использовать для layout/systemd/nginx, **не** как указание текущего облака.

Домен куплен на Namecheap; DNS и orange-cloud proxy — через Cloudflare на origin IP.

---

## 2. Монорепозиторий

```
Cheterin-Media/
├── apps/web/                 # Next.js 16 приложение (основной продукт)
├── apps/android-shell/       # Thin WebView APK (phone + Android TV leanback)
├── apps/desktop-shell/       # Thin Windows Tauri shell + Discord RPC + Releases updater
├── services/anicli/          # Python FastAPI bridge к провайдерам стримов/каталога
├── deploy/oracle/            # Production bootstrap, systemd, nginx, build-web.sh
├── scripts/                  # Вспомогательные smoke/debug (Python)
├── docs/                     # Документация для разработчиков (этот файл)
├── .cursor/rules/            # Правила агента: access, deploy, QA, Discord notify
├── package.json              # Корневые npm-скрипты → apps/web + anicli + tv:*
└── README.md                 # Пользовательско-продуктовое описание репо
```

| Путь | Назначение |
|------|------------|
| `apps/web` | UI, Route Handlers, SQLite (Drizzle + better-sqlite3), auth, jobs, admin |
| `apps/android-shell` | Kotlin WebView shell; `npm run tv:build` / CI `.github/workflows/android-tv-shell.yml`; public APK Releases → [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) |
| `apps/desktop-shell` | Tauri 2 Windows shell + Discord Rich Presence; `npm run desktop:build` / CI `.github/workflows/desktop-shell.yml`; installers + auto-update → same [`chetmedia.com` Releases](https://github.com/Nanda070/chetmedia.com/releases) (unified `v*` tags; legacy `desktop-v*` kept) |
| `services/anicli` | Локальный HTTP API на `:5055`: поиск/каталог/resolve стримов |
| `deploy/oracle` | `setup.sh`, `build-web.sh`, unit-файлы, nginx conf, `.env.production.example` |
| `scripts/` | `smoke.py`, `debug_stream.py` — ручная диагностика, не runtime |
| `.cursor/rules/*.mdc` | Ops-факты и post-ship workflow для агентов |

Корневой `package.json`:

- `npm run dev|build|start|lint` → `apps/web`
- `npm run anicli` → `python services/anicli/server.py`
- `npm run tv:build` / `tv:build:release` / `tv:install` / `tv:publish-mirror` → `apps/android-shell`
- `npm run desktop:dev` / `desktop:build` / `desktop:build:debug` / `desktop:build:release` / `desktop:publish-mirror` → `apps/desktop-shell`

Рабочая директория web при `next start`: `apps/web` (отсюда `data/chetmedia.db`, `data/catalog_snapshot.json`).

---

## 3. Стек

| Слой | Технологии |
|------|------------|
| Frontend / SSR | **Next.js 16.2.x** (App Router; pin `16.2.12`), **React 19.2.x**, **Tailwind CSS 4** |
| Сборка | `next build --webpack`; low-RAM: `CHETMEDIA_LOW_RAM_BUILD=1` |
| Player | **hls.js**; same-origin proxy `/api/proxy/hls` (hardened allowlist in `lib/proxy/hls-policy.ts`) |
| БД | **SQLite** через **better-sqlite3** + **Drizzle ORM** (versioned migrations + `schema_migrations`; `npm run db:migrate`; optional `CHETMEDIA_AUTO_MIGRATE=0`) |
| Валидация | **zod** |
| Auth | Cookie-сессии в SQLite (`chetmedia_session` = session id); **bcryptjs** (пароли), **otplib** (TOTP), Node `crypto` (OTP/2FA hashes). JWT/`jose` **не** используются |
| Почта | **nodemailer** (SMTP OTP / reset) |
| Discord bot presence + slash | **discord.js** (`scripts/discord-presence.mjs`; register: `register-discord-commands.mjs`) |
| Bridge | **Python 3**, **FastAPI**, **uvicorn**, пакет **anicli-api** (`services/anicli/requirements.txt`) |
| Edge / reverse proxy | **Cloudflare** (orange-cloud) → **nginx** :80/:443 → Next :3000 |
| Process manager | **systemd**: `chetmedia-web`, `chetmedia-bridge`, `chetmedia-jobs.timer`, `chetmedia-discord-presence` |
| A/B guest cookie | `proxy.ts` → `chetmedia_ab` (+ `x-request-id`; replaces deprecated `middleware.ts`) |

Node на production: **22**. Шрифты self-hosted в `apps/web/src/fonts` — build не ходит в Google Fonts. Отдельного Flutter/native-клиента в монорепо **нет**.

**CI:** `.github/workflows/ci.yml` — на каждом push/PR в `main`: Ubuntu Node **22** (aligned with prod + `better-sqlite3@13` `engines.node >=22`; Node 20 caused Unit smoke SIGSEGV exit 139 on `check-otp-send`), blocking ESLint **errors**, `tsc --noEmit`, `npm run smoke`, `npm run check:invariants` (остальные `check-*`), `next build`; Playwright optional (`continue-on-error`, но skip без Chromium → exit 2, не silent green). React Compiler diagnostics = `warn` in `eslint.config.mjs`; **0** remaining in `apps/web/src` after 2026-09-27 cleanup (см. `docs/TEST-PLAN.md`). Env: `DATABASE_URL=file:./data/ci-chetmedia.db`, `SITE_URL`. Redis **not** required in CI (`REDIS_URL` unset; unit smoke asserts prod-without-Redis fail-closed). Production **must** set `REDIS_URL` (D12).

**Android shell CI:** `.github/workflows/android-tv-shell.yml` — debug APK artifact on PR/push to `apps/android-shell/**`; release + mirror-publish to [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) Releases on tags `shell-v*` / `v*` → unified mirror tag `v{semver}` (needs signing + `CHETMEDIA_RELEASES_PAT` secrets — names only in `apps/android-shell/README.md`).

**Desktop shell CI:** `.github/workflows/desktop-shell.yml` — Windows debug artifact on PR/push to `apps/desktop-shell/**`; release installers + mirror-publish to the same [`chetmedia.com` Releases](https://github.com/Nanda070/chetmedia.com/releases) on tags `desktop-v*` / `v*` → unified `v{semver}` (`CHETMEDIA_RELEASES_PAT`; optional `WINDOWS_CERTIFICATE_*` — names only in `apps/desktop-shell/README.md`). In-app updater uses the public Releases list API (no token); prefers `desktopVersion:` in notes on unified releases.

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
   │                   └─ внешние API: AniLibria/Aniliberty, Kodik, Alloha, …
   │
   └─ (не наружу) :3000 и :5055 только loopback
```

**Важные инварианты:**

1. Публичны только HTTP/HTTPS через nginx. Bridge **не** проксируется наружу.
2. HLS-сегменты для браузера идут через `/api/proxy/hls` (same-origin через CF) — критично для доступности из РФ и CORS/Referer. Политика: exact hostname suffixes (`libria.fun`, Kodik CDN, …) в `lib/proxy/hls-policy.ts`; DNS → reject private/loopback; per-IP rate limit; **byte budget + concurrent caps + traffic logs** (`lib/proxy/quota.ts`); max playlist/segment body; Content-Type gate для сегментов; один hop redirect только на allowlist.
3. Alloha iframe **не** проксируется — запасной iframe-источник.
4. Post-login redirects строятся из `SITE_URL`, не из `req.url` (иначе за nginx получится `127.0.0.1:3000`).
5. Cloudflare: Rocket Loader **Off** (ломает hls.js); cache bypass для `/api/`; WebSockets On.
6. `proxy.ts` (Next 16 network boundary) выставляет sticky guest cookie `chetmedia_ab` для A/B feature flags (если ещё нет) и **request id** (`x-request-id`) — принимает валидный inbound или генерирует UUID; прокидывает в request headers для Route Handlers и эхо в response.
7. nginx security headers (шаблон `deploy/oracle/nginx/chetmedia.conf`): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy` (camera/mic/geo/payment/usb off). **HSTS** обычно на edge Cloudflare — в HTTP-only шаблоне не ставим; при TLS на nginx без CF HSTS — только в HTTPS `server`. **CSP** Report-Only (players allowlist); enforcing later. **Body size:** server `client_max_body_size 10m`; large uploads only on `location /api/admin/db/restore` (`200m`). `build-web.sh` не перезаписывает certbot SSL-конфиг HTTP-шаблоном — патчит HLS location + restore body-size when needed; после certbot заголовки нужно продублировать в HTTPS-блок.
8. SEO crawl: `apps/web/src/app/robots.ts` → `/robots.txt` (disallow `/admin`, `/api/`, `/settings`); `sitemap.ts` → `/sitemap.xml` (+ чанки `/sitemap/[id].xml` из `catalog_snapshot.json`, лимит 10k URL/чанк).
9. SEO metadata (C3): root `metadataBase` из `SITE_URL` / `NEXT_PUBLIC_SITE_URL` (`getSiteOrigin`); anime/watch — `alternates.canonical`, Open Graph, Twitter `summary_large_image`; JSON-LD `TVSeries` на `/anime/[slug]`, `VideoObject` на `/watch/...` (`lib/seo/*`).

Фоновые задачи: `chetmedia-jobs.timer` каждые ~10 минут дергает защищённый `/api/jobs/cron` с `Authorization: Bearer $CRON_SECRET`. В 04:00 MSK дополнительно: `db_vacuum`, `shikimori_daily_sync`, `cleanup_expired`.

---

## 5. Страницы

Файлы: `apps/web/src/app/**/page.tsx` (~**50** маршрутов, включая legacy redirects).

### Публичные / продукт

| Маршрут | Назначение |
|---------|------------|
| `/` | Главная: онгоинги, карусели, smart continue, рекомендации со snapshot |
| `/catalog` | Единый каталог (фильтры жанров/сорт/провайдер, виртуальный скролл ≥24) |
| `/discover` | Хаб «Открытия»: вечерний хронометраж, curated collections, club preview |
| `/search` | Поиск (UI поверх `/api/search`) |
| `/top` | Топы / рейтинговые подборки |
| `/schedule` | Календарь онгоингов (+ «сегодня» rail) |
| `/anime/[slug]` | Карточка тайтла: мета, сезоны/франшиза, трейлер, списки, комментарии |
| `/watch/[slug]/[episode]` | Плеер: провайдеры, Cinema, skip/OP-ED markers, комментарии |
| `/collections/[slug]` | Curated подборка |
| `/list` | Свои списки + history (`?status=…`) |
| `/u/[username]` | Публичный профиль (бейджи, полка watching, pin, banner, clan/titles) |
| `/u/[username]/list` | Публичные списки |
| `/wrapped/[year]` | Yearly wrapped (login required) |
| `/friends` | Друзья / запросы / follows |
| `/community` | Хаб сообщества |
| `/authors` | Авторы / команда |
| `/clubs` | Публичный список club-комнат по франшизе |
| `/threads`, `/threads/[publicId]` | «Чредс» |
| `/room/new`, `/room/join`, `/room/[code]` | Watch Party |
| `/vibe/[code]` | Shared vibe-random сессия |
| `/drop`, `/drop/[publicId]` | Drop Night |
| `/notifications` | In-app уведомления |
| `/status` | Публичный статус (**exempt** из `MaintenanceGate` при техработах) |
| `/devblog` | Архив из `changelog/entries.ts` |
| `/login`, `/register` | Вход / регистрация (+ OTP); **exempt** из `MaintenanceGate` |
| `/forgot-password`, `/reset-password` | Сброс пароля; **exempt** из `MaintenanceGate` |
| `/settings` | Кабинет: **9 вкладок** (`?tab=`) |
| `/settings/confirm-email` | Подтверждение смены email |
| `/legal/terms` | Условия пользования |
| `/legal/privacy` | Политика конфиденциальности |
| `/legal/cookies` | Политика cookies (+ баннер согласия) |
| `/legal/community` | Правила сообщества |
| `/legal/attribution` | Источники / атрибуция |
| `/legal/dmca` | DMCA / жалобы правообладателей |

### Auth / legacy redirects

| Маршрут | Поведение |
|---------|-----------|
| `/auth/telegram` | Redirect → `/settings?tab=links` |
| `/shorts` | Redirect → `/` |
| `/shorts/[publicId]` | Страница в дереве; продукт Shorts отключён |
| `/admin/shorts` | Redirect → `/admin` |
| `/admin/moderation`, `/threads`, `/rooms`, `/drops`, `/flags`, `/health` | Redirect → `/admin?tab=…` |

### Админка

| Маршрут | Назначение |
|---------|------------|
| `/admin` | Единый shell со вкладками `?tab=` (см. §7); **exempt** из `MaintenanceGate` (иначе нельзя выключить техработы) |

---

## 6. Settings IA (9 вкладок)

Источник истины: `apps/web/src/lib/settings/tabs.ts`.

| `?tab=` | Label | Содержание (сводка) |
|---------|-------|---------------------|
| `profile` | Профиль | display/bio/avatar/banner, recap, showcase, pin, QR |
| `security` | Безопасность | пароль, TOTP, Telegram 2FA, sessions, backup email, login alerts, parental PIN |
| `lists` | Списки | категории, hidden defaults |
| `data` | Данные | импорт (Shikimori sync/import, Anixart CSV/TXT, Shiki/MAL **XML**, CSV ratings), diff/snapshots, экспорт списков, архив аккаунта, тикет поддержки |
| `links` | Привязки | Discord / Telegram / Shikimori OAuth link + episode notify toggles |
| `notifications` | Уведомления | TG/Discord/browser episode prefs, quiet hours, digest |
| `player` | Плеер | keybinds, mega prefs (data saver, CDN policy, traffic cap, guest mode, …) |
| `privacy` | Приватность | activity/list visibility presets, blacklist, quiet catalog, hide completed |
| `appearance` | Оформление | UI density + **схлопывание франшиз** в поиске/топе (`searchFranchiseCollapse`) |

Aliases старых `?tab=` (`categories`→`lists`, `export`/`support`/`archive`/`import`→`data`, `notify`→`notifications`, `mega`→`player`, `franchise`→`appearance`, …) в `TAB_ALIASES`.

---

## 7. Admin shell (группы + ?tab=)

Источник: `apps/web/src/lib/admin/tabs.ts`. Один `/admin` + клиентская смена вкладки **без полной перезагрузки**; URL `?tab=` обновляется мгновенно. Последняя вкладка в `localStorage` (`chetmedia:admin:last-tab`).

### Группы

| Group id | Label |
|----------|-------|
| `moderation` | Модерация |
| `content` | Контент |
| `ops` | Ops |
| `system` | Система |

### Вкладки

| `?tab=` | Group | Кто | Назначение |
|---------|-------|-----|------------|
| `users` | Модерация | mod+ | Пользователи, бан, shadow-ban комментов, impersonation entry |
| `threads` | Модерация | mod+ | Модерация Чредс |
| `moderation` | Модерация | mod+ | Очередь жалоб |
| `tickets` | Модерация | mod+ | Support + DMCA тикеты, шаблоны ответов |
| `matching` | Контент | admin | Provider overrides / 1-click pin Kodik·AniLibria |
| `drops` | Контент | admin | Drop Night (+ Discord preview) |
| `challenge` | Контент | admin | Редакционный челлендж недели |
| `rooms` | Ops | admin | Комнаты, clubs, online graph |
| `health` | Ops | admin | Health, jobs, cache, disk, SQLite backup/restore |
| `flags` | Система | admin | Feature flags + A/B rollout % |
| `audit` | Система | admin | `admin_audit_log` |

Дополнительно в панелях (через admin APIs): resolve sandbox, mega ops (maintenance, quarantine, SLA, white-label stub, cron dry-run), notify inbox.

---

## 8. API routes Next.js

Файлы: `apps/web/src/app/api/**/route.ts` (~**100** handlers). Ниже — карта по доменам (не полный дамп каждого метода).

### Auth / identity / account

- `/api/auth/discord`, `/callback`
- `/api/auth/telegram`, `/callback` (legacy redirect)
- `/api/auth/shikimori`, `/callback` (OAuth + token refresh в `shikimori_oauth_tokens`)
- `/api/auth/otp/send`, `/verify`
- `/api/telegram/webhook`
- `/api/guest/merge`
- `/api/avatar/upload`, `/api/avatar/[userId]`
- `/api/profile/banner`, `/api/profile/banner/[userId]`
- Upload image validation: magic bytes in `lib/uploads/sniff.ts` (JPEG/PNG/WebP/GIF); then `lib/uploads/sanitize.ts` sharp re-encode (strip EXIF/metadata, resize to edge caps, pixel-bomb reject). Spoofed `File.type` → `type_mismatch`. Quota in `lib/uploads/quota.ts`. Account deletion removes avatar/banner files before deleting the user; `lib/uploads/cleanup.ts` periodically removes unreferenced thread images.
- `/api/account/export`, `/api/account/delete`

### Catalog / watch / player

- `/api/search`, `/api/search/history`
- `/api/random`, `/api/mood`
- `/api/catalog/discover`, `/api/catalog/because`
- `/api/collections`
- `/api/watch/resolve`, `/api/watch/why-match`
- `/api/proxy/hls`
- `/api/skip-marks` (OP/ED + community votes)
- `/api/player/bookmarks`
- `/api/progress`, `/api/ratings`, `/api/ratings/import-csv`

### Lists / social / settings

- `/api/lists`, `/export`, `/shikimori`, `/anixart`
- `/api/lists/notify-bulk` — bulk episodeNotifications per status or ids
- `/api/lists/bulk-edit` — mass setStatus / delete (ids or fromStatus tab)
- `/api/lists/import-xml` — Shikimori / MyAnimeList XML
- `/api/lists/import-diff` — последний diff/snapshot импорта
- `/api/list-preferences`, `/api/categories`
- `/api/friends`, `/api/friends/feed`, `/api/follows`
- `/api/settings/privacy`, `/prefs`, `/notify-prefs`, `/security`, `/sessions`, `/blacklist`, `/player-keybinds`, `/profile-public`
- `/api/notifications`, `/api/recap/monthly`
- `/api/comments`, `/api/comments/report`, `/api/reports`, `/api/reports/title`
- `/api/reactions`
- `/api/challenge`
- `/api/support/tickets`
- `/api/legal/dmca`
- `/api/auth/otp/send`, `/verify`
- `/api/auth/passkey/register/options|verify`, `/api/auth/passkey/login/options|verify`, `GET|DELETE /api/auth/passkey` — WebAuthn Passkeys (`@simplewebauthn/*`; RP from `SITE_URL`)
- `/api/mega` (user mega prefs: parental PIN, profiles, …; passkey list on `?kind=me`)
- `/api/public` (public status/changelog-ish surface)
  - `?resource=fan` — Fan API catalog sample; auth **header-only** `X-Api-Key` (`lib/api/fan-key.ts`). Query `?key=` rejected (D11).

### Rooms / Drop / vibe

- `/api/rooms`, `/invite`, `/mute`, `/social`
- `/api/rooms/stream` — **SSE** live sync (не только polling)
- `/api/drops`, `/api/drops/[publicId]/join`, `/api/drops/[publicId]/lobby`
- `/api/vibe/create`, `/api/vibe/[code]`

### Threads

- `/api/threads`, `/[publicId]`, `/upload`, `/file/[filename]`, `/bulk` (thread media is retained while referenced by a DB row; orphan files are swept by `cleanup_expired`)

### Jobs / admin

- `/api/jobs/cron` — Bearer `CRON_SECRET`
- `/api/admin/users`, `/reports`, `/rooms`, `/rooms/online`, `/drops`
- `/api/admin/flags`, `/jobs`, `/cache`, `/health`, `/disk`
- **Admin health (B9):** `/api/admin/health` — bridge/catalog/SMTP + **SQLite open + on-disk size** + **Discord/TG token configured** booleans (never secrets; no Bot API calls). Shared probes in `lib/health/probes.ts`. Public `/status` and `GET /api/public?resource=status` expose `sqliteOk` / `sqliteSizeMb` (integrations stay admin-only).
- `/api/admin/db/backup` — admin-only SQLite snapshot: `better-sqlite3` **online** `.backup()` (Promise — must `await` before `.close()`), stream `.db` from tmp; restore: `/api/admin/db/restore`
- **DB restore harden (C1 + D3):** requires `site_maintenance.enabled`; app-level size cap (`DB_RESTORE_MAX_BYTES`, default 512 MiB) checked **before** body read; chunked stream to disk (no `arrayBuffer`); `PRAGMA integrity_check` + required-table schema probe → stage `.incoming` → rename onto live path (bak + rollback on failure); `x-restore-confirm: yes-restore-db`; `writeAdminAudit(db_restore)` after swap; response omits `backupPath`; restart `chetmedia-web` still required.
- `/api/admin/matching`, `/resolve`, `/tickets`, `/ticket-templates`, `/dmca`
- `/api/admin/challenge`, `/notify`, `/ops`, `/mega`, `/impersonate`

---

## 9. Bridge AniCLI (`:5055`)

Код: `services/anicli/server.py` (+ `unified_catalog.py`, `fallbacks.py`). Env из `apps/web/.env.local` через `env_loader.py`.

| Endpoint | Method | Назначение |
|----------|--------|------------|
| `/health` | GET | ok + engine/source flags |
| `/search` | GET | Поиск AniLibria (`q`) |
| `/ongoing` | GET | Онгоинги AniLibria |
| `/catalog` | GET | Пагинированный AniLiberty catalog |
| `/catalog/unified` | GET | Дедуп AniLibria + Alloha + Kodik; фильтры; cache ~45 мин |
| `/catalog/genres` | GET | Агрегат жанров |
| `/search/unified` | GET | Кросс-поиск |
| `/lookup/{provider}/{release_id}` | GET | Метаданные для slug’ов `-kd/-ah/-cl` |
| `/release/{release_id}` | GET | Релиз AniLibria + эпизоды |
| `/resolve` | GET | Стримы: AniLibria + параллельно Kodik/Alloha |

**AniLibria fuzzy match** (`fallbacks.anilibria_match_score`): title score must already be ≥ `MIN_TITLE_MATCH_SCORE` before year/kind/episode bonuses apply. Bonuses only rank among real title hits — they must not rescue a zero/weak title (e.g. «Реинкарнация безработного» → «Реинкарнация аристократа», «Mushoku Tensei» → «Mushoku no Eiyuu»). When AL has no real release, resolve falls through to Kodik/… without a false AL source. Asserts: `python assert_anilibria_match.py` in `services/anicli`.

**Kodik coverage:** `unified_catalog.fetch_kodik_browse_cards` — year-sliced crawl (1980→now), classic seeds и Shikimori id seeds, лимит порядка десятков тысяч карточек. Расширяет долю тайтлов с Kodik в unified snapshot.

**Порядок провайдеров в UI** (`lib/watch/sources.ts`): `anilibria` → `kodik` → `alloha` (Collaps удалён: мёртвый, легаси `-cl` слаги резолвятся по названию).

Ghost episodes / селектор: **потолок = max серии, для которой есть плеер у наших провайдеров** (ordinal list / provider `episodes_total` / текущий playable ep). Shikimori `episodesAired` / aired+1 **не** раздувают селектор (пример: Shiki 15, Kodik/AL max 14 → UI показывает 14). Клиент: `mergeSelectableEpisodesTotal` + `episodes_available` из `/api/watch/resolve`. Kodik bridge (`kodik_item_episodes_total`) считает только эпизоды с player link. Проверка: `npx tsx scripts/check-episode-ceiling.ts`.

**Один потолок на всех поверхностях** (карточка `/anime`, TV `/tv/[slug]`, SSR `/watch`, клиентский плеер):
- Bridge `/resolve` отдаёт `provider_spans` (`{anilibria: 2, kodik: 10}`) и `episodes_playable` = max по ним (`fallbacks.playable_episode_spans`). AniLibria считается по **листингу** серий, не по `episodes_total` релиза (это план сезона: 12 при 2 вышедших). `episodes_total` остаётся для совместимости, но при наличии `episodes_playable` клиент его игнорирует.
- `title_episode_spans` (SQLite, миграция `003`) — span по провайдерам на `shikimori_id`; пишут `/api/watch/resolve`, SSR `/watch` и `loadAnimeTitle` (листинг AL). Провайдер, не виденный 7 дней, перестаёт поднимать потолок.
- `loadProviderPlayable` (`lib/watch/episode-spans.ts`): карточка/TV читают store; устаревший span (онгоинг 30 мин, вышедшее 24 ч) обновляется пробой Kodik/Alloha в фоне. Ждёт (≤3.5 с) только тайтл без данных; проба разрешена для онгоингов, short-pack лонграннеров и тайтлов без primary-листинга — краулер по sitemap не раскручивает Kodik на каждый вышедший тайтл.
- `selectableEpisodesTotal` / `mergeSelectableEpisodesTotal` / `episodeWithinShikimoriBounds` принимают `providerPlayable`: короткий список AniLibria **не** режет серии, которые уже играет Kodik (Edgerunners 2: AL 1–2, Kodik 1–10 → селектор 10, `/watch/…/5` не 404). Проверка bridge: `python assert_episode_spans.py`.

**Мёртвый primary/secondary id** (`-alNNNN` 404, снятый Kodik и т.п.): `recoverCanonicalSlugFromDeadProvider` (`lib/catalog/recover-anilibria.ts`) через `/search/unified` (не browse `/catalog/unified`) → живой Kodik/`kd{shikiId}` + `permanentRedirect`. Подтверждённые ремапы дублировать в `CATALOG_SLUG_REDIRECTS` (+ при необходимости `next.config` redirects). Никогда не задавать `episodesTotal = currentEpisode` как жёсткий cap, если другой провайдер уже перечислил больше.

---

## 10. Доменные возможности и feature packs

### 10.1 Каталог

- Unified catalog + on-disk snapshot (`catalog_snapshot.json`, TTL ~45 мин).
- Season labels RU: `lib/anime/season-label.ts` (`fall_2023` → «Осень 2023»).
- Discover hub, curated collections, «потому что закончили», hide completed, quiet catalog, blacklist genres/titles, schedule day subs.
- Жанр «Мультфильм» скрыт из избранных фильтров UI; dedicated 18+/hentai-каталога **нет** (`/hentai*` → `/catalog`).
- Поиск: fuzzy + **алиасы** (`lib/search/fuzzy.ts`: jjk, aot, …) и опциональное **схлопывание франшиз** (`lib/search/franchise-collapse.ts` + pref `searchFranchiseCollapse`).
- Нормализация ключа (`lib/search/rank.ts` → `normalizeTitleKey`): `ё→е`; RU числительные 0–99 → цифры («десять»≡«10», «двадцать пять»≡«25») на query и titles. Инварианты: `npx tsx scripts/check-search-normalize.ts`.

### 10.1a Алиасы каталога и франшизы

Источник: `apps/web/src/lib/catalog/aliases.ts` (+ применение в `fetch-unified` / `catalog/search`, soft-load на `/anime/[slug]`).

| Механизм | Назначение |
|----------|------------|
| `CATALOG_SLUG_REDIRECTS` | Постоянный redirect slug → канонический (anime + watch), напр. incomplete Shippuuden `…-1735` → `naruto-shippuuden-al413`; мёртвый AL `…-al10253` → `…-kd62078`; битый Alloha double-prefix `…-ahah…` → `…-kd62078` |
| `preferNavigableCatalogSlug` / `catalogCardId` | Watch/anime «к тайтлу»: не подменять рабочий `…-kd…` на Alloha token-hash; не делать double-prefix `ah`+`ah…` → `ahah…` |
| `recoverCanonicalSlugFromDeadProvider` | Runtime fail-open: 404 primary/secondary → unified search / Shikimori→Kodik + redirect (см. §9) |
| `SUPPRESSED_IDS` / `ID_CANONICAL` | Скрыть/перемапить битые Shikimori id (1735 → al413; Boruto 34566 → al3996) |
| `filterSuppressedCatalogCards` | Убрать дубликаты Shippuuden (~58 eps) из snapshot/поиска, когда есть канонический AL |
| `FRANCHISE_MAINLINE` | Сиды mainline TV (Naruto ↔ Shippuuden ↔ Boruto; Mushoku S1–S3 cours) для rails, если provider franchise неполный |
| Related rails | `lib/anime/related.ts` + `lib/anime/franchise-cour.ts` — AniLiberty/Shikimori related + mainline seeds. **Глобальные правила:** TV cour/part-сплиты («часть N» / Part N / 2nd cour / Part II) остаются в «Франшиза / сезоны»; порог отсечения только &lt;8 eps (не &lt;20); `sameAnime` и remap (`pickCatalogMatch`) не схлопывают разные части одного сезона; фильмы/OVA/specials/spin-off — по kind + `FRANCHISE_EXCLUDE_TITLE`. Сиды — safety net, не замена общей логики. Инварианты: `npx tsx scripts/check-franchise-cour.ts` |

**Дубли в бридже.** Карточки AniLibria не несут `shikimori_id`, поэтому в одном проходе «первый пришёл» они приклеивались к первому подошедшему ряду Kodik (Tokyo Ghoul взял Kodik 30458, настоящий S1 22319 потом блокировался несовпадением id). `unified_catalog.dedupe_cards` теперь сначала сливает всё остальное, а затем каждая AniLibria-карточка без shikimori-id выбирает **лучшего** кандидата (`_match_score`: год, число серий, сезон; штраф за OVA/ONA-ряд), не более одного. Год AniLibria — год их релиза, поэтому он только добавляет очки. `CACHE_SCHEMA` = 5 пересобирает дисковый кэш. Проверка: `python assert_catalog_dedupe.py`.

**Дубли в поиске/каталоге (веб-слой).** Поиск объединяет ответы бриджа по нескольким запросам (алиасы, RU+EN) по `id`, поэтому один тайтл мог прийти как `al5158` и `kd1535`. `lib/catalog/dedupe.ts` (`tidyCatalogCards`, вызывается из `searchCatalogFast` и `fetchUnifiedCatalogCached`) склеивает такие карточки консервативно: общий `source_ids`/`shikimori_id` → один тайтл; разные `shikimori_id` → никогда; иначе одинаковый `title_en` + сезон + вид (TV/OVA/фильм) + год ±1 (без года — только при равном числе серий). Побеждает идентичность AniLibria (`al` > `ah` > `kd`), `source_ids` и недостающие поля объединяются, slug канонической карточки не меняется. Разные тайтлы с одинаковым RU-названием («Ван-Пис» сериал и OVA) получают английский суффикс в подписи. Проверка: `npx tsx scripts/check-catalog-dedupe.ts`.

Расширять карту алиасов предпочтительнее, чем одноразовые хаки в page.tsx.

### 10.2 Плеер

- `watch-player.tsx` + hls.js; качества, озвучки, PiP, скорость, субтитры, Chromecast/AirPlay (best-effort), hotkeys, custom keybinds.
- Playback rate из prefs переприменяется на `playing` / после attach HLS (иначе сброс на 1× при смене серии).
- Auto-failover источника, skip ED, data saver, subtitle offset, franchise voice memory, double-tap seek.
- **A|B сравнение озвучек/качеств** (`SourceCompareBar`): общий таймкод, flip A↔B; dual HLS panes когда оба источника не iframe.
- **Source trust:** `GET /api/watch/source-trust` (7д из `provider_sla_samples`, fallback `resolve_metrics`); resolve пишет SLA samples; зелёный/жёлтый/красный бейдж у провайдеров + блок в mega-extras.
- Skip: оверлей OP и кнопка в control bar — оба только в диапазоне OP (`showOp`); в конце серии — «Следующая серия» при `episode < total` (автопереход через ~4.5с сохранён).
- Skip marks + **OP/ED markers** на таймлайне; community votes → promote.
- Bookmarks с заметкой (`episode_bookmarks`), `?t=` seek, why-match, bad-episode marks, rebuffer stats.
- Cinema Mode; feature flag `new_player_ui` (A/B порядок провайдеров).
- Standalone mega extras bar (`player-mega-extras.tsx`) — часть prefs без глубоких хуков плеера (см. §11).

### 10.3 Smart continue / PWA

- Continue shelf приоритезирует abandoned/stopped &lt;7 дней (`continue-watching.tsx`).
- Offline PWA queue + SW; best-effort offline episode cache.

### 10.4 Комнаты

- Таблицы: `rooms`, `room_queue`, `room_messages`, `room_reactions`, `room_mutes`, `room_invites`, `room_queue_votes`, `room_highlights`, `room_online_hourly`.
- **SSE** `/api/rooms/stream` + host PATCH sync.
- Гостевые invite-коды; очередь с голосами; roles/visibility; highlight реакций; timecode-чат; catch-up; friends/followers rooms.
- Club rooms (`isClub`, `clubListed`, franchise schedule) → `/clubs`.

### 10.5 Drop Night

- `drop_nights` (+ `drop_tournaments` для турнирного MVP).
- Discord: **`DISCORD_DROP_WEBHOOK_URL`** приоритет, иначе fallback `DISCORD_THREADS_WEBHOOK_URL`.

### 10.6 Threads / social / challenge

- Чредс + Discord mirror webhook (только Threads).
- Spoilers: `comments.is_spoiler` + blur UI.
- Quotes / mentions: `comments.quote_of_id` (same title/episode); `@username` in body (max 5); in-app notifications `comment_quote` / `comment_mention`; UI «Цитировать» on episode + anime comments.
- Shadow-ban комментов: `users.commentsShadowBanned` (пост виден автору/модам, не остальным).
- Weekly editorial challenge: `editorial_challenges` + `challengeCompletions` + admin tab.
- Season battle pass: `season_pass_progress`.
- Vibe-random: `vibe_sessions` / members + `/vibe/[code]`.
- Community polls, finish sparks, stamp cards, clans, account profiles (multi-profile).

### 10.7 Списки и импорты

- Статусы + custom categories; Shikimori OAuth write-back + **token refresh**.
- Daily sync job для opted-in пользователей (`shikimoriDailySync`).
- **Anixart:** POST `/api/lists/anixart` — импорт экспорта закладок (CSV/TXT), upsert в `user_lists` по shikimori id через каталог.
- **XML:** POST `/api/lists/import-xml` — экспорт Shikimori или MyAnimeList (`lib/lists/xml-import.ts`).
- CSV ratings import (`/api/ratings/import-csv`); list export; snapshots/diff в `list_import_snapshots` + `/api/lists/import-diff`.
- MAL/AniList export surfaces в mega prefs (thin).

### 10.8 Уведомления / streaks

- In-app `notifications` + external TG/Discord DM + delivery dedupe.
- Quiet hours, digest, abandoned-title reminders, optional TG channel digest job.
- Streaks Europe/Moscow; per-title `episodeNotifications`.

### 10.9 Админ / trust / ops

- Matching overrides (`provider_overrides`, `episode_ordinal_maps`).
- Tickets (support + DMCA), reply templates, audit log (incl. ban/unban, role, admin password reset, DB restore), impersonation (read-only «глазами юзера» + banner + audit).
- DB backup/restore (backup: await online API → stream octet-stream; restore: maintenance on + integrity/schema probe + staging rename + `x-restore-confirm`, `writeAdminAudit(db_restore)` after file swap, then restart `chetmedia-web`), disk/heatmaps, resolve sandbox, catalog refresh diffs, title quarantine, provider SLA samples, **maintenance (D2):** `site_maintenance` via admin mega / SQLite; **server-side** mutating gate in Next 16 `src/proxy.ts` (`lib/maintenance/gate.ts` → `requireMaintenanceAllowed` for POST/PUT/PATCH/DELETE; allowlist `/status` `/admin` `/api/admin` auth `/api/health`); client `MaintenanceGate` is UI-only (exempt pages so ops can turn maintenance off). Check: `npx tsx scripts/check-maintenance-gate.ts`. Abuse score, slug watch counters.
- Feature flags A/B: runtime keys **`threads`**, **`new_player_ui`** (`lib/features/flags.ts`); rollout 0–100 + sticky `chetmedia_ab` / userId bucket. Env `FEATURE_DISABLE_*` перекрывает DB. Shorts **не** в runtime flags (продукт отключён отдельно, см. §16).

### 10.10 Legal / cookies consent

Публичные документы (RU, layout `LegalPage` + TOC):

| Путь | Документ |
|------|----------|
| `/legal/terms` | Условия пользования |
| `/legal/privacy` | Политика конфиденциальности |
| `/legal/cookies` | Политика cookies |
| `/legal/community` | Правила сообщества |
| `/legal/attribution` | Источники / атрибуция |
| `/legal/dmca` | DMCA + форма тикета |

- Реквизиты администрации: `LegalAdminBlock` (без выдуманных INN).
- Версия документов: `LEGAL_DOC_VERSION` в `lib/legal/version.ts` → cookie `legal_ack_v{N}` + `LegalAckBanner`.
- **Cookie consent:** `CookieConsentBanner` в root layout; once-key **`chetmedia_cookie_consent`** (localStorage + cookie, значения `all` \| `necessary`). Не показывается повторно после выбора.
- Необязательные скрипты: `ConsentGatedScripts` + `hasAnalyticsConsent()` — сейчас **нет** сторонних аналитических пикселей; хук готов для будущих.
- Essential cookies (в т.ч. `chetmedia_session`, `chetmedia_ab`, `chetmedia_sfc`, OAuth state Shikimori/Discord, consent/ack) документированы в `/legal/cookies` и §privacy.
- Retention/export/delete account в кабинете; футер: Условия / Конфиденциальность / Cookies / DMCA.

---

## 11. Честность: full vs thin MVP

Много сентябрьских «mega» пунктов **реально в коде и UI**, но глубина разная. Лёгкая перепроверка:

| Область | Уровень | Комментарий |
|---------|---------|-------------|
| Каталог / snapshot / Kodik crawl / ghost eps / season RU / aliases | **Full** | Production path; Shippuuden suppress + mainline seeds |
| Core player (HLS proxy, providers, Cinema, skip marks, hotkeys) | **Full** | |
| Rooms SSE + sync + guest invites | **Full** | |
| Drop Night + separate Discord webhook | **Full** | |
| Settings 9 tabs + Admin grouped shell | **Full** | |
| Matching overrides, tickets, impersonation, audit, DB backup | **Full / solid** | |
| Smart continue, spoilers, shadow-ban, weekly challenge, CSV/XML/Anixart import, quiet catalog, OP/ED timeline | **Solid** | |
| Battle pass / wrapped / clubs / vibe-random | **Working MVP** | UI+tables; не «AAA season system» |
| Player mega extras (quiet ED / lecture / prefetch / corner gestures) | **Thin MVP** | Часть prefs / extras bar без полного wiring в WatchPlayer |
| Passkey | **Working** | WebAuthn register/login/delete; needs HTTPS or localhost + matching `SITE_URL` |
| White-label / Drop boost / Discord forum widget | **Stub / config-only** | Admin/UI surfaces, не полноценный продукт |
| Fan API keys / patron badge / referral | **Thin** | Хранение + флаги; не публичный developer portal |
| Auto-quarantine on error spike | **Simple MVP** | Порог по последним SLA samples |
| `tg_channel_digest` | **MVP** | Нужен `TELEGRAM_CHANNEL_ID`, иначе no-op |
| Chromecast / AirPlay / PWA offline | **Best-effort** | Честный «недоступно» где не работает |
| Multi-profile / parental PIN / traffic cap / CDN policy | **Present** | Prefs+DB; не все пути жёстко enforced в каждом экране |

При сомнении смотреть changelog entry + соответствующий `route.ts` / component, а не маркетинговый bullet.

---

## 12. Слой данных

### 12.1 Schema highlights

Источник: `apps/web/src/lib/db/schema.ts`. **Migrations (D14):** `apps/web/src/lib/db/migrations/` + table `schema_migrations`. Explicit: `npm run db:migrate` / `db:migrate:status`. `getDb()` applies pending by default; set `CHETMEDIA_AUTO_MIGRATE=0` to refuse surprise DDL (run migrate first). Deploy: `build-web.sh` pre-migrate SQLite backup then migrate. Check: `npm run check:migrations` / `check:schema`.

**Core (давно):** `users`, `sessions`, lists/progress/comments/ratings, friendships/follows, rooms*, threads, shorts* (legacy), jobs, feature_flags, shikimori_oauth_tokens, resolve_cache/metrics, skip_marks, notifications, telegram_*, reports, streaks, drop_nights, ban_audit_log, episode_cursors.

**Новее / расширенный продукт:**

| Таблица / колонки | Суть |
|------------------|------|
| `admin_audit_log` | Аудит админ-действий |
| `provider_overrides`, `episode_ordinal_maps` | Matching |
| `dmca_tickets`, `support_tickets`, `support_reply_templates` | Тикеты |
| `skip_mark_votes` | Community OP/ED |
| `notify_delivery_log`, `catalog_refresh_diffs` | Ops observability |
| `title_quarantine`, `provider_sla_samples`, `slug_watch_counters` | Quarantine / SLA |
| `franchise_voice_prefs` | Память озвучки |
| `upload_abuse_events`, `room_online_hourly` | Abuse / online graph |
| `list_activity_events` | Лента активности списков |
| `season_pass_progress` | Battle pass |
| `vibe_sessions`, `vibe_session_members` | Vibe-random |
| `user_party_history` | История party/drop |
| `curated_collections` | Discover подборки |
| `episode_bookmarks`, `rebuffer_stats`, `bad_episode_marks` | Player extras |
| `room_queue_votes`, `room_highlights` | Rooms extras |
| `drop_tournaments` | Drop турниры (MVP) |
| `account_profiles`, `clans`, `webauthn_credentials`, `webauthn_challenges` | Multi-profile / clan / Passkeys (COSE key + ceremony challenges) |
| `schedule_day_subs` | Подписка на день расписания |
| `status_incidents`, `site_maintenance` | Status / maintenance |
| `finish_sparks`, `stamp_cards`, `rating_seasons` | Profile gamification |
| `community_polls`, `community_poll_votes` | Poll недели |
| `fan_api_keys`, `white_label_configs`, `ab_play_stats` | Growth / monetization stubs |
| `catalog_snapshot_meta` | Snapshot rollback meta |
| `editorial_challenges`, `challenge_completions` | Weekly challenge |
| `list_import_snapshots` | Snapshots перед Anixart/XML/CSV/Shiki import для diff/undo UI |

**Users extras (колонки):** quiet hours/digest, profile pin/banner/accent/skin, player keybinds, blacklists, auto-watch minutes, backup email, shikimori daily sync, list activity visibility, hide completed, quiet catalog, comments shadow-ban, parental PIN, guest mode, traffic cap, CDN policy, weekly goal, patron, clan, titles, leaderboard opt-in, abuse score, referral, `searchFranchiseCollapse`, …

`users.adultContent` — **unused legacy** после удаления dedicated adult catalog.

### 12.2 Кеширование

| Слой | Где | Зачем |
|------|-----|-------|
| Catalog snapshot | `data/catalog_snapshot.json` | Home/cron/browse без unbounded Next revalidate |
| Bridge unified cache | memory + disk anicli | Crawl ~45 мин |
| `resolve_cache` | SQLite | Короткий TTL `/api/watch/resolve` |
| Next `fetch-cache` | `.next/cache/fetch-cache` | Опасно на маленьком диске |
| Admin metrics | `catalog_metrics` / `resolve_metrics` / SLA | Observability |

Safe cleanup: stop app → удалить `.next/cache/fetch-cache` → rebuild. `build-web.sh` чистит `.next/cache` перед сборкой.

**Политика очистки (C5):**

| Что | Когда | Как |
|-----|-------|-----|
| Expired `sessions`, OTP, password/email reset, TOTP/TG 2FA challenges, TG link codes, orphan thread uploads | Ежедневно ~04:00 MSK | job `cleanup_expired` из `/api/jobs/cron` (`lib/jobs/cleanup-expired.ts`, `lib/uploads/cleanup.ts`) |
| OTP rows | Также on-read per-email | `email-otp.ts` (локально) |
| `.next/cache` / `fetch-cache` | Перед каждым prod rebuild | `deploy/oracle/build-web.sh` (`rm -rf …/.next/cache`); вручную — только при остановленном `chetmedia-web` |
| `db_vacuum` | Тот же 04:00 MSK window (03–05) | `lib/db/vacuum.ts` → `wal_checkpoint(TRUNCATE)` + `VACUUM` on the **live** singleton — **never** `closeDb()` under traffic (Phase F; §24a). For huge DBs prefer maintenance on + offline oneshot; restore still uses `closeDb` only under maintenance, then **restart** `chetmedia-web` |

Не удалять `.next/cache` на живом процессе — риск частичных ответов / битых chunk’ов.

---

## 13. Auth и роли

- Cookie: **`chetmedia_session`** (httpOnly, sameSite=lax, secure в production) — значение = **id строки** в `sessions`, не JWT.
- Роли: `user` | `moderator` | `admin` (`canModerate` = admin∨moderator).
- Moderator: users/threads/reports/tickets; **не** flags/health DB/matching как full admin.
- Бейдж «Команда 404» — `isTeam404Member` (allowlist), не роль БД.
- Discord OAuth: **login** (`/api/auth/discord`) vs **account-link** (`/api/auth/discord/link`); shared callback. Signed CSRF `state` via `lib/auth/oauth-state.ts` → HttpOnly cookie `chetmedia_discord_oauth_state` (mode + HMAC over actor/session for link; timing-safe verify + clear on callback).
- Shikimori OAuth (**link only**): same helper → `chetmedia_shiki_oauth_state`; always requires real session.
- **OAuth + impersonation (D1):** link/start/callback use `getActorUser()` + `resolveOAuthFlow`; refuse when effective user is `impersonating`; never write provider ids onto the impersonated target. Check: `npx tsx scripts/check-oauth-state.ts`.
- Telegram: **только link** (bot `/start`), не Login Widget / OAuth. Legacy `/api/auth/telegram*` → redirect to settings. Webhook: в production пустой `TELEGRAM_WEBHOOK_SECRET` → **503** (fail-closed).
- Login: IP + account fail rate limits (`lib/http/rate-limit.ts`); TOTP 2FA через `login_totp_challenges` (TTL/attempts) — клиент шлёт только `pendingChallengeId`, не `pendingUserId`. Telegram 2FA — `telegram_two_factor_codes` (как раньше).
- Смена / сброс пароля (и admin password patch): `destroyAllSessions` — после change оставляем текущую сессию; после reset/admin — все сессии сбрасываются.
- Регистрация OTP: preview (`checkRegistrationOtp` / `/api/auth/otp/verify`) **не** жжёт attempts; consume только в `registerAction`. Send (`/api/auth/otp/send`): IP + subnet (/24|/64) rate limits + global SMTP-queue guard (`OTP_SEND_*` in `lib/http/rate-limit.ts`); ответ одинаков для existing/missing email (existing → notice mail без кода). Check: `npx tsx scripts/check-otp-send.ts`.
- Impersonation: admin → `/api/admin/impersonate` (read-only UX + audit).
- **Auth policy** (`lib/auth/session.ts`):
  - `getCurrentUser` — effective user (с overlay impersonation); `getActorUser` — реальная cookie-сессия.
  - `getActorUser` обновляет `sessions.last_seen_at` **не чаще чем раз в 10 мин** на сессию (throttle; раньше — на каждый запрос).
  - `requireUser` / `requireMutableUser` — gate для API: auth → 401; impersonation на mutate → `403 forbidden_impersonation`.
  - `getMutableUserOrGuest` — гости OK, impersonation → 403 (progress POST, rooms, vibe, title reports, mega, drop lobby).
  - `requireActorAdmin` / `requireActorModerator` — admin API по реальному актору (без overlay).
  - User-mutate mute (read-only impersonation): progress, comments, lists (+ imports/shikimori/prefs), ratings (+ CSV), rooms (+ social/mute/invite), friends, follows, settings/*, profile banner/avatar, reactions, bookmarks, categories, skip-marks, notifications, search history, reports, account delete, guest merge, support tickets, mega, vibe, challenge, drop lobby.
  - **Intentional exceptions (no victim mute / not effective-user writes):**
    - `/api/admin/*` — real actor (`requireActorAdmin` / spot `getActorUser` / `!impersonating`); not victim identity.
    - Mod threads (`/api/threads*`) + curated collections / drop schedule — staff `canModerate`/`isAdmin` on effective user (non-staff victim → 403; prefer migrate to `requireActorModerator` later).
    - Anonymous public: `legal/dmca`, `drops/.../join` (no account write).
    - System: `jobs/cron`, `telegram/webhook`, auth OTP send/verify.
    - OAuth Discord/Shikimori: blocked while impersonating; account-link binds to actor session only (D1).
- Guest progress merge после логина.
- **Admin audit** (`writeAdminAudit` → `admin_audit_log`): impersonate, mega/maintenance, tickets/DMCA, matching, disk purge, **+** ban/unban, role change, admin password reset (`/api/admin/users`), **db_restore** (после swap файла БД).
- **Zod validation** (`lib/validation/*`, dep `zod`):
  - `parseJsonBody` / `parseSearchParams` — invalid → `400 { error: "bad_request", issues?: [{ path, message }] }`.
  - Wired: `/api/progress`, `/api/comments`, `/api/lists`, `/api/ratings`, rooms + list/ratings imports, **admin** mega + mutating admin APIs (`lib/validation/admin.ts`).
  - **B7 bounds:** `lib/validation/bounds.ts` — trunc + `episode∈[1,10000]`, `seconds∈[0,12h]` on progress/comments (incl. GET `episode` query).
  - Checks: `check:rooms-imports-zod`, `check:admin-zod` (both in `check:invariants`).

---

## 14. Jobs

Типы (`apps/web/src/lib/jobs/queue.ts`):

| type | Что делает |
|------|------------|
| `catalog_refresh` | Unified refresh → snapshot → diff → invalidate resolve → notify |
| `catalog_warmup` | Ongoing + catalog + snapshot + notify + resolve warmup top-400 + continue warmup |
| `resolve_warmup` | Prefetch resolve top-400 + continue warmup |
| `notify_new_episodes` | Детект новых серий + доставка |
| `notify_digest` | Telegram digest opted-in users |
| `db_vacuum` | Online `runDbVacuumOnline` (`wal_checkpoint(TRUNCATE)` + `VACUUM` on singleton, 03–05 MSK); no `closeDb` (Phase F) |
| `shikimori_daily_sync` | Import для `shikimoriDailySync` users |
| `sample_room_online` | Hourly online sample |
| `abandoned_title_reminders` | In-app «давно не смотрели» |
| `tg_channel_digest` | MVP channel post if `TELEGRAM_CHANNEL_ID` set |

`MAX_ATTEMPTS = 3`, backoff `attempts * 30s`. Cron без `CRON_SECRET` → 401.

**Claim:** `processJobQueue` делает `UPDATE … SET status='running' WHERE id=? AND status='pending'` и пропускает job, если `changes=0` (два воркера не берут один job). Attempts инкрементируются в том же UPDATE (`attempts = attempts + 1`).

**Lease / crash recovery (D4):** claim пишет `worker_id` (`w{pid}-{rand}`, per-process) и `lease_until = now + JOB_LEASE_MS` (10 мин) в `background_jobs`. `processJobQueue` **до** выборки pending вызывает `reclaimExpiredJobs()`: `running` с истёкшим lease → `pending` (`error='lease_expired'`, lease/worker очищены, `scheduled_at=now`, attempts сохраняются), а при `attempts >= MAX_ATTEMPTS` → `failed`. Строки из старых БД без `lease_until` реклеймятся по возрасту `started_at`. Завершение только conditional: `completeJob` / `failJob` требуют `status='running' AND worker_id = <свой>`, поэтому упавший воркер, чей job уже перезабрали, не может переписать результат (`lost` в ответе cron). Check: `npm run check:jobs` (`scripts/check-job-lease.ts`).

**Cron dedupe (D5):** `background_jobs.dedupe_key` + partial unique index on active `(type, dedupe_key)`. `enqueueJob` принимает `dedupeKey` / `dedupeScope` (`active` — не дублировать pending/running; `any` — day-scoped daily jobs). `enqueueCronJobs` скипает дубликаты пока job ещё в очереди. Check: `npm run check:cron-dedupe`.

**New-episode detect** (`lib/notifications/new-episodes.ts`):

- Cron `chetmedia-jobs.timer` (~10 мин) → `notify_new_episodes` (also after `catalog_refresh` / `catalog_warmup`).
- Cursor table `anime_episode_cursors` (`shikimori:{id}` preferred; legacy `anicli:{id}`).
- **Signal = max listed ordinal** from AniLibria `/release/{id}` (and `/resolve` `episodes_available` for subscribed titles). **Never** seed/advance from declared season `episodes_total` (12/13/24) — that froze prod cursors and produced **0** `new_episode` rows.
- Inflated cursors are healed down to listed count (no spam). Shikimori id resolved via card / snapshot `source_ids.anilibria` / unified search — AniLibria id is **not** treated as Shikimori id.
- Delivery: in-app always (if list opt-in); Telegram/Discord via prefs + link; browser = client poll of in-app. **No email channel.**
- Check: `npx tsx scripts/check-new-episode-detect.ts`.

---

## 15. Discord и Telegram

### Discord

| Канал | Роль |
|-------|------|
| OAuth (`DISCORD_CLIENT_*`) | Вход / привязка; CSRF state cookie `chetmedia_discord_oauth_state` |
| `DISCORD_BOT_TOKEN` | DM episode notify + Gateway process |
| `DISCORD_THREADS_WEBHOOK_URL` | Зеркало Чредс |
| `DISCORD_DROP_WEBHOOK_URL` | Drop Night (отдельный; fallback Threads) |

**Presence + slash:** systemd `chetmedia-discord-presence` → `apps/web/scripts/discord-presence.mjs`.

**Agent release DMs:** `apps/web/scripts/discord-dm.mjs` (`--to`, `--file` / `--message-b64` / `--message`). Posts UTF-8 JSON; refuse mangled `????`. Do **not** pipe Cyrillic through PowerShell here-strings into `plink`/`curl` (system code page → `?`).

- Rich Presence **бота** (не user RPC из браузера): ротация «Watching … · chetmedia.com».
- Slash: `/info`, `/schedule`, `/search`, `/room` через `interactionCreate` (ответ &lt;~3 с).
- Регистрация команд: `cd apps/web && node scripts/register-discord-commands.mjs` (`DISCORD_BOT_TOKEN` + `DISCORD_CLIENT_ID`).
- В Discord Developer Portal поле **Interactions Endpoint URL должно оставаться пустым** — иначе конфликт с Gateway listener.

**Нет** ongoing auto-role / автоматической выдачи Discord-ролей за онгоинги.

### Telegram

| Канал | Роль |
|-------|------|
| Bot token + username | Привязка deep-link + notify + 2FA delivery |
| Webhook | `/api/telegram/webhook` + `TELEGRAM_WEBHOOK_SECRET` (prod: empty secret → 503) |
| `TELEGRAM_CHANNEL_ID` | Optional digest job |

Нет Login Widget / Confirm login.

---

## 16. Отключённые / удалённые функции

| Функция | Состояние |
|---------|-----------|
| **Shorts** | Отключены: `/shorts` → `/`, admin shorts → `/admin`; runtime generation/crawl не в потоке; schema legacy; **нет** ключа в `FEATURE_FLAG_KEYS` |
| **Hentai / 18+ catalog** | Dedicated раздел/меню/hanime bridge **удалены**; `/hentai*` redirect → `/catalog`; жанр «Хентай» может оставаться в общем каталоге |
| **Flutter / native mobile** | Отдельного клиента **нет** и не ведётся в этом монорепо; продукт — responsive web (+ PWA best-effort) |
| **RU/EN switcher** | Нет; сайт `lang="ru"` |
| **Discord ongoing auto-role** | Нет |
| **Telegram Login Widget** | Удалён; redirects в settings |
| **AnimeVost live API** | Soft-stub / legacy slug only |
| **User Discord Rich Presence из браузера** | Невозможно (нужен desktop RPC); есть только bot presence |

---

## 17. Переменные окружения (только имена)

Секреты **не** документируются. Шаблон: `deploy/oracle/.env.production.example` → `apps/web/.env.local` на VM.

### Core

- `DATABASE_URL`, `AUTH_SECRET`
- `SITE_URL`, `NEXT_PUBLIC_SITE_URL`
- `SHIKIMORI_USER_AGENT`
- `ANICLI_API_URL`, `ANILIBRIA_API_BASE`
- `ANILIBERTY_API_URL`, `NEXT_PUBLIC_ANILIBRIA_CDN`

### Providers

- `KODIK_TOKEN`, `KODIK_API_HOSTS` (optional)
- `ALLOHA_TOKEN`, `ALLOHA_SECRET_TOKEN`

### Discord

- `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`
- `DISCORD_BOT_TOKEN`
- `DISCORD_THREADS_WEBHOOK_URL`
- `DISCORD_DROP_WEBHOOK_URL`

### Telegram

- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`
- `TELEGRAM_CHANNEL_ID` (optional MVP digest)

### Shikimori OAuth

- `SHIKIMORI_OAUTH_CLIENT_ID`, `SHIKIMORI_OAUTH_CLIENT_SECRET`, `SHIKIMORI_OAUTH_REDIRECT_URI`

### SMTP

- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`

### Jobs / flags / build / admin CLI

- `CRON_SECRET`
- `FEATURE_DISABLE_THREADS`, `FEATURE_DISABLE_NEW_PLAYER_UI`
- `CHETMEDIA_LOW_RAM_BUILD`
- `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (только `create-admin.ts`)
- `NODE_ENV`
- `REDIS_URL` (required in production for rate limits — §22 / D12)
- `RATE_LIMIT_TRUST_FORWARDED` (optional; trust XFF / X-Real-IP behind a stripping proxy)
- `SENTRY_DSN` / `ERROR_TRACKING_DSN` (optional; intent for external error reporter — §25; no vendor SDK required)

---

## 18. Деплой, QA, notify (Cursor rules)

Правила агента в `.cursor/rules/` (не публичный сайт):

| Rule file | Назначение |
|-----------|------------|
| `production-access.mdc` | IP `16.16.78.165`, SSH `ubuntu`, Cloudflare/AWS; ключ **вне репо** (путь не дублируем здесь) |
| `post-approval-deploy.mdc` | После approve задачи: push → SSH `git pull` → `sudo bash …/deploy/oracle/build-web.sh` |
| `post-deploy-qa.mdc` | После деплоя: live checklist на https://chetmedia.com (open, UI, catalog, speed, no build errors/warnings) **до** Discord |
| `post-update-notify.mdc` | После зелёного QA: Devblog + `whats-new.ts`, Discord DM Nanda; Mark/Bes только по явному yes (или all-three exception). DM только через `apps/web/scripts/discord-dm.mjs` (UTF-8; не PowerShell→plink с кириллицей) |

### Production facts

| | |
|--|--|
| IP | `16.16.78.165` (AWS) |
| SSH | `ubuntu@…`; SSH-ключ локально (PuTTY `.ppk` / OpenSSH), **не в репозитории** — путь не документируем |
| Типичный APP_ROOT | `/opt/chetmedia` или `/home/ubuntu/Cheterin-Media` |
| Deploy kit | `deploy/oracle/` (имя историческое; хост — **AWS**) |

### Rebuild

```bash
cd $APP_ROOT && git pull && sudo bash deploy/oracle/build-web.sh
```

Pipeline: pull → stop web/bridge → clear `.next/cache` → `npm run build` → verify `BUILD_ID` → restart → nginx reload.

### Cloudflare checklist (edge) — Phase G

Перед/после деплоя с orange-cloud CF — сверить дашборд и ответы:

| Check | Expected |
|-------|----------|
| **Caching → Cache Rules** | **Bypass** for URI Path starts with `/api/` (не Cache Everything на API) |
| **Speed → Optimization → Rocket Loader** | **Off** (ломает hls.js) |
| **Network → WebSockets** | **On** (комнаты / live) |
| **SSL/TLS** | Full или Full (strict) — не Flexible |
| App headers | Mutable `/api/*` → `Cache-Control: private, no-store` via `proxy.ts` (`lib/http/cache-control.ts`); allowlist: `/api/avatar/{uuid}`, `/api/profile/banner/{uuid}`, `/api/threads/file/…` |
| HLS probe | `cf-cache-status: DYNAMIC\|BYPASS` + `Cache-Control: no-store` on `/api/proxy/hls` |

Полная CF-таблица (DNS/SSL): `deploy/oracle/README.md` §6.

### Residual: origin firewall / CF-only (ops, not code DoD)

`CF-Connecting-IP` для rate-limit **доверен по дизайну** (accepted). Harden at the **network** layer: origin (`16.16.78.165`) `:443`/`:80` только Cloudflare IP ranges (SG / ufw / nginx allow / tunnel) — иначе клиент может подставить заголовок в обход edge. **Код это не enforce’ит**; при смене CF ranges обновить allowlist.

### Systemd

| Unit | Роль |
|------|------|
| `chetmedia-web.service` | `next start` :3000 |
| `chetmedia-bridge.service` | `server.py` :5055 |
| `chetmedia-jobs.service` + `.timer` | `/api/jobs/cron` ~10 мин |
| `chetmedia-discord-presence.service` | Bot presence + slash |

### Локально

```bash
npm run anicli   # terminal 1
npm run dev      # terminal 2 → 127.0.0.1:3000
cd apps/web && npm run create-admin
```

**Docs-only ship:** допустимо пропустить Devblog/`whats-new` и Discord DM, если нет пользовательски видимого product change (как этот документ).

---

## 19. Changelog / devblog

Продуктовая история: `/devblog` ← `apps/web/src/lib/changelog/entries.ts`.
«Что нового» modal ← `apps/web/src/lib/whats-new.ts`.
Audit + Android TV working draft deleted 2026-09-27 after massive Devblog sync (both plans agent-doable complete).

Краткая линия 2026:

- 07 — старт Next+SQLite, каталог/плеер, аккаунты
- 08 — комнаты, Чредс, Cinema, Drop Night, CF/РФ, Telegram link/2FA, Shorts off, legal, hentai catalog removed, ghost eps
- 09-03…04 — кабинет **9** вкладок (вкл. «Данные»), admin groups + instant tabs, mega/feature packs, Discord slash `/info`…
- 09 (позже) — search aliases, franchise collapse в «Оформление», catalog aliases / Shippuuden suppress + Naruto mainline seeds
- 09 (ops) — await SQLite backup download; `/status` reachable during maintenance; `/admin`+auth exempt so maintenance can be toggled off
- 09-22…27 — audit A/B/C + Phase D (аккаунт, загрузки, просмотр через сайт, поиск/списки/плеер) + Android TV shell `/tv` + sideload/updater path — см. Devblog волны `2026-09-27-android-tv-mvp`, `2026-09-27-stability-proxy`, `2026-09-22-audit-wave-ship`

Использовать entries как историю продукта, не как API.

---

## 20. Ключевые решения «почему так»

| Решение | Почему |
|---------|--------|
| On-disk catalog snapshot | Маленький диск VPS; Next fetch-cache растёт без контроля |
| Same-origin `/api/proxy/hls` | РФ через CF; CORS/hotlink; Alloha остаётся iframe |
| HLS policy helper (`hls-policy.ts`) | Одна точка allowlist + SSRF soft-guard; без `includes`/слабого `endsWith` |
| Upload sniff (`uploads/sniff.ts`) | Не доверять `File.type`; magic bytes JPEG/PNG/WebP/GIF на avatar/banner/threads |
| Upload sanitize (`uploads/sanitize.ts` + sharp) | Re-encode после sniff: strip metadata, resize edge, reject pixel bombs; fail-closed |
| Порядок anilibria→kodik→… | AL основной HLS; остальные запас |
| Strict anilibria_id + aired bounds | Меньше франшизных mismatch и «призрачных» серий |
| Telegram bot link, не Login Widget | Привязка под контролем сайта |
| Discord OAuth login, bot Gateway отдельно | User RPC из браузера невозможен |
| Interactions Endpoint URL empty | Slash обрабатывает Gateway process |
| Separate Drop webhook | Не смешивать анонсы дропов с Чредс |
| SQLite + jobs timer | Простой ops без Redis |
| Feature flags + env force-off | Rollback без редеплоя |
| Admin single shell + `?tab=` | Меньше full reload; группы IA |
| Settings 9 tabs | Меньше скролла одного гигантского кабинета; импорты в «Данные» |
| Catalog aliases map | Канонические slug/id вместо дублей Shippuuden и т.п. |
| Deploy kit `oracle/` на AWS | История OCI→AWS; скрипты валидны |
| `await db.backup()` before close | better-sqlite3 backup is async; early close → `backup_failed` / «connection is not open» |
| `/status` exempt from MaintenanceGate | Техработы не должны скрывать публичный статус (ссылка на splash ведёт сюда) |
| `/admin` + auth exempt from MaintenanceGate | Иначе нельзя выключить техработы из UI (локдаун) |
| Admin password reset = admin-only; no admin→admin | Security plan Phase A — мод не сбрасывает пароли; админ не трогает чужой admin |
| Guest room host = HttpOnly host-token | Phase A2 — не доверять клиентскому `hostName` |
| Room membership cookie + strong codes | Phase B — код комнаты ≠ право чатить/очередь |
| Resolve + HLS quotas via same RL/IP helpers | Phase C — паритет с D12 Redis в prod |
| Episode cursor after external fanout | Phase E — transient Discord/TG fail не «хоронит» серию |
| Online vacuum without closing singleton | Phase F — см. §24a |
| Discord OAuth login без TOTP | Accepted-by-design (§0 security plan) — Discord = фактор входа |

---

## 21. Карта важных файлов

| Файл | Зачем |
|------|-------|
| `README.md` | Продуктовый обзор + ссылка на этот doc |
| `docs/TECHNICAL.md` | Этот документ |
| `apps/web/package.json` | Зависимости / scripts |
| `apps/web/AGENTS.md` | Next fetch-cache warning |
| `apps/web/src/lib/db/schema.ts` | Полная схема (Drizzle) |
| `apps/web/src/lib/db/migrate.ts` | Versioned migrate runner (`schema_migrations`) |
| `apps/web/src/lib/db/migrations/` | Ordered migrations (`001_baseline`, …) |
| `apps/web/src/lib/db/vacuum.ts` | Online vacuum / wal_checkpoint (Phase F; no `closeDb`) |
| `apps/web/scripts/db-migrate.ts` | CLI `npm run db:migrate` |
| `apps/web/src/lib/jobs/queue.ts` | Job types |
| `apps/web/src/lib/settings/tabs.ts` | Settings IA |
| `apps/web/src/lib/admin/tabs.ts` | Admin groups/tabs |
| `apps/web/src/proxy.ts` | Next 16 network boundary: maintenance gate, A/B cookie, `x-request-id` |
| `apps/web/src/lib/observability/*` | Request id, structured JSON logs, `reportError` + optional reporter hook (§25) |
| `apps/web/src/lib/features/flags.ts` | Flags |
| `apps/web/src/lib/watch/sources.ts` | Providers / episode caps |
| `apps/web/src/lib/anime/season-label.ts` | RU season labels |
| `apps/web/src/lib/catalog/snapshot.ts` | Snapshot IO |
| `apps/web/src/lib/catalog/aliases.ts` | Slug redirects, suppress, franchise mainline seeds |
| `apps/web/src/lib/anime/franchise-cour.ts` | Cour/part parse + `sameAnime` / season-card filter for franchise rails |
| `apps/web/src/lib/anime/related.ts` | Soft-load franchise rail (AL + Shiki + seeds); remap respects cour parts |
| `apps/web/src/lib/search/rank.ts` | `normalizeTitleKey` (ё→е, RU 0–99 words↔digits) + title rank |
| `apps/web/src/lib/search/fuzzy.ts` | Search aliases (jjk, aot, …) |
| `apps/web/src/lib/search/franchise-collapse.ts` | Collapse seasons in search/top |
| `apps/web/scripts/check-search-normalize.ts` | Invariants for search normalize |
| `apps/web/src/lib/lists/xml-import.ts` | Shiki/MAL XML import |
| `apps/web/src/lib/lists/anixart-import.ts` | Anixart bookmarks import |
| `apps/web/src/lib/proxy/hls-policy.ts` | HLS proxy allowlist / SSRF / size / Content-Type |
| `apps/web/src/lib/proxy/quota.ts` | `/api/proxy/*` byte + concurrent quotas + traffic logs |
| `apps/web/src/app/api/proxy/hls/route.ts` | HLS same-origin proxy route |
| `apps/web/src/lib/uploads/sniff.ts` | Image upload magic-bytes sniff (JPEG/PNG/WebP/GIF) |
| `apps/web/src/lib/uploads/sanitize.ts` | Sharp re-encode / strip metadata / dimension caps |
| `apps/web/src/lib/uploads/quota.ts` | Avatar/banner upload throttle / ban |
| `apps/web/src/lib/uploads/cleanup.ts` | Account avatar/banner deletion + referenced thread-media orphan sweep |
| `apps/web/scripts/check-account-delete-media.ts` | D7 account-delete media and orphan-sweep invariants |
| `apps/web/src/components/watch-player.tsx` | Player |
| `apps/web/scripts/discord-presence.mjs` | Presence + slash |
| `apps/web/scripts/register-discord-commands.mjs` | Slash registration |
| `apps/web/scripts/discord-dm.mjs` | One-shot UTF-8 release DM (agent notify) |
| `apps/web/src/lib/changelog/entries.ts` | Devblog |
| `apps/web/src/lib/whats-new.ts` | One-time «Что нового» banner |
| `apps/web/src/lib/cookies/consent.ts` | Cookie consent once-key + helpers |
| `apps/web/src/components/cookie-consent-banner.tsx` | RU cookie consent плашка |
| `apps/web/src/components/legal-page.tsx` | Shared legal layout / TOC / LegalAdminBlock |
| `apps/web/src/lib/legal/version.ts` | `LEGAL_DOC_VERSION` → `legal_ack_v{N}` |
| `apps/web/src/lib/http/rate-limit.ts` | Sliding-window limiter: Redis **required** in prod; memory only non-prod (§22 / D12) |
| `apps/web/scripts/smoke-rate-limit.ts` | Unit smoke for rate-limit (CI; includes D12 prod fail-closed + XFF) |
| `apps/web/playwright.config.ts` + `e2e/` | Blocking minimal Playwright smoke in CI; broader coverage remains backlog |
| `apps/web/scripts/e2e-smoke.mjs` | Skip-friendly Playwright runner |
| `.github/workflows/ci.yml` | Blocking lint / typecheck / smoke / schema / build / Playwright e2e |
| `apps/web/scripts/check-schema.ts` | Clean SQLite schema smoke for CI |
| `apps/web/scripts/check-migrations.ts` | D14 versioned migrate invariants |
| `docs/TEST-PLAN.md` | CI + smoke + e2e posture |
| `apps/web/src/app/api/admin/db/restore/route.ts` | Admin SQLite restore (C1 harden; §24) |
| `apps/web/src/app/api/admin/db/backup/route.ts` | Admin SQLite snapshot download |
| `apps/web/src/lib/maintenance/gate.ts` | Server maintenance gate (D2); mutating API → 503 |
| `apps/web/src/proxy.ts` | Next 16 network boundary: maintenance gate, A/B cookie, `x-request-id` (§25) |
| `apps/web/src/lib/observability/*` | Request id, structured JSON logs, `reportError` + optional reporter hook |
| `apps/web/src/components/maintenance-gate.tsx` | Client maintenance splash; exempt `/status`, `/admin`, auth |
| `services/anicli/server.py` | Bridge |
| `services/anicli/unified_catalog.py` | Kodik/unified crawl |
| `deploy/oracle/README.md` | Prod kit guide (исторически OCI; live host — AWS) |
| `deploy/oracle/build-web.sh` | Rebuild |
| `deploy/oracle/nginx/chetmedia.conf` | nginx site template + security headers (B8) |
| `apps/web/src/app/robots.ts` | `/robots.txt` (C2) |
| `apps/web/src/app/sitemap.ts` | `/sitemap.xml` + chunked anime URLs from catalog snapshot (C2) |
| `apps/web/src/lib/seo/page-metadata.ts` | Shared OG/Twitter/canonical builder (C3) |
| `apps/web/src/lib/seo/json-ld.tsx` | TVSeries / VideoObject JSON-LD helpers (C3) |
| `.cursor/rules/production-access.mdc` | SSH / IP (секреты путей ключей — только там, не в публичном doc) |
| `.cursor/rules/post-approval-deploy.mdc` | Push + deploy |
| `.cursor/rules/post-deploy-qa.mdc` | Live QA |
| `.cursor/rules/post-update-notify.mdc` | Devblog + Discord DM |
| `.cursor/rules/maintenance-deploy.mdc` | SQLite `site_maintenance` around rebuilds |

---

## 22. Rate limit (Redis in prod / memory in dev) — D12

Module: `apps/web/src/lib/http/rate-limit.ts`.

| API | Role |
|-----|------|
| `clientIpFromHeaders` / `clientIpFromHeaderList` | Prefer `CF-Connecting-IP`; XFF / X-Real-IP **only** if `RATE_LIMIT_TRUST_FORWARDED=1` |
| `rateLimitKey(route, …parts)` | Stable per-route keys (`login:ip:…`, `reports:ip:…`) |
| `allowRateLimit` / `isRateLimited` / `consumeRateLimit` / `inspectRateLimit` | Async; Redis when reachable; memory **only** non-prod; prod fail-closed if Redis down |
| `consumeRateLimitMemory` / `inspectRateLimitMemory` | Sync in-memory helpers (unit smoke) |
| `isRateLimitRedisRequired()` | `true` when `NODE_ENV=production` |
| `rateLimitBackendConfigured()` | `"redis"` if `REDIS_URL` set **or** required in prod; else `"memory"` |
| `probeRateLimitBackend()` | Live health: `{ backend, ok, required, configured }` — wired as admin `rateLimitBackend` |
| `rateLimitHeaders(result)` | `X-RateLimit-Limit|Remaining|Reset` + `Retry-After` on deny |

**Env:**

| Var | Role |
|-----|------|
| `REDIS_URL` | **Required in production** for shared auth/HLS/OTP limits. Non-prod: optional (unset → memory). |
| `RATE_LIMIT_TRUST_FORWARDED` | `1`/`true`/`yes` to trust `X-Forwarded-For` / `X-Real-IP`. Default off (spoofable). CF header always trusted. |

**Production:** missing or unreachable Redis → async APIs **deny** (fail-closed); health `rateLimitBackend=unavailable`, `rateLimitBackendOk=false`. Site still boots (does **not** refuse boot); set `REDIS_URL` before serving traffic.

**Non-production:** unset → process-local `Map`. URL set but Redis down → warn once, fall back to memory.

**Multi-instance:** With Redis, async APIs share a sliding-window ZSET store. Without Redis in prod, limits fail-closed instead of N× softer memory buckets.

Login presets: `LOGIN_IP_RATE`, `LOGIN_ACCOUNT_FAIL_RATE`. OTP send: `OTP_SEND_*`.

**Phase C parity:** `lib/watch/resolve-guard.ts` and `lib/proxy/quota.ts` use the same `clientIpFromHeaders` + Redis-backed counters in production (fail-closed) as D12 — not a separate in-memory XFF-trusting path.

### Ops: where to get Redis (prod)

**Why:** auth / HLS / OTP rate limits must be shared across Node workers / processes. Process-local memory would let each worker enforce its own softer cap (bypass).

**Simplest on this single VPS:** bind Redis to localhost only — no cloud account needed.

```bash
sudo apt-get update && sudo apt-get install -y redis-server
# ensure bind 127.0.0.1 (default Ubuntu package) — do NOT expose 6379 publicly
sudo systemctl enable --now redis-server
redis-cli ping   # → PONG
```

In production `apps/web/.env.local` (never commit):

```bash
REDIS_URL=redis://127.0.0.1:6379
```

Then restart `chetmedia-web` so systemd reloads `EnvironmentFile`.

**Alternative:** managed Redis (e.g. Upstash) if you later leave the single-VM layout — put the provider URL in `REDIS_URL`. Prefer localhost Redis for the current AWS VPS.

**Do not** commit real `REDIS_URL` values or Redis passwords into git.

---

## 23. CI / smoke / test posture

- GitHub Actions: `.github/workflows/ci.yml` — hard: lint errors, `tsc`, `smoke`, `check:invariants`, `build`. Soft: Playwright (`test:e2e:ci`, `continue-on-error`; missing browsers → exit 2).
- Unit smoke (no server): `npm run smoke` + `npm run check:invariants`.
- Health live probes (D13): `npm run check:health-probes` — Discord `@me` / Telegram `getMe`, timeout+cache; admin-only; public status has no secrets.
- Practical HTTP smoke (needs local Next + bridge): `python scripts/smoke.py`.
- Playwright: `e2e/smoke.spec.ts`. Local: `npx playwright install chromium` then `npm run test:e2e`. Intentional skip: `PLAYWRIGHT_SKIP=1`.
- Residual: broader catalog/title Playwright suite.
- This chunk does **not** ship to production by itself; push/deploy remains a separate user-approved ship.

---

## 24. Operational safety: DB restore policy

Code lives in `apps/web/src/app/api/admin/db/restore/route.ts` + helpers in `apps/web/src/lib/admin/db-restore.ts` (C1 + D3). Agents must not weaken these gates.

### Required workflow

1. **Enable maintenance** (`site_maintenance.enabled`) before restore — UI mega toggle or SQLite per `maintenance-deploy.mdc`. Users see splash; `/admin` + auth stay reachable.
2. Admin uploads a `.db` with header `x-restore-confirm: yes-restore-db`.
3. **Size / stream (D3):** reject when declared `file.size` exceeds `DB_RESTORE_MAX_BYTES` (default 512 MiB) **before** reading body bytes; stream upload to a temp file via `streamFileToDisk` (chunked `pipeline`, hard cap re-enforced as bytes arrive — never `file.arrayBuffer()`). Oversized / failed uploads clean up partial temps; response must **not** expose `backupPath`.
4. Server probes the upload: `PRAGMA integrity_check` must be `ok`; required tables must exist (`users`, `sessions`, `episode_progress`, `comments`, `user_lists`, `site_maintenance`, `admin_audit_log`, …).
5. Stage as `*.incoming` → rename onto live DB path; previous file kept as `.bak` for rollback if swap fails.
6. `writeAdminAudit(db_restore)` after successful file swap.
7. **Restart** `chetmedia-web` — **required**. Response sets `restartRequired: true`. Do **not** rely on `getDb()` reopen alone in a still-running Node process; WAL/handles can stay stale until systemd restart.
8. Run live sanity (home + catalog + login if possible), then **disable maintenance**.

Check: `npx tsx scripts/check-db-restore.ts` + `npm run check:db-vacuum` (from `apps/web`).

### Rollback

- If probe fails: reject upload; live DB untouched.
- If rename/swap fails: restore from `.bak` sidecars as implemented in the route.
- If post-restart the site is unhealthy: re-enable maintenance, restore the previous backup via the same path (or copy known-good backup onto the DB path offline), restart, QA, then disable maintenance.

### Out of scope / deferred

- CLI/systemd-only restore path (HTTP admin-only remains).
- Regular scheduled restore drills (backlog).
- Wiring additional sibling `check-*` into `npm run check:invariants` when new scripts land (D8).

**nginx body size (done):** template default `10m`; `client_max_body_size 200m` only on `/api/admin/db/restore`. App still caps via `DB_RESTORE_MAX_BYTES` (default 512 MiB) — effective upload ceiling is the tighter of nginx vs app (currently **200m** at the edge).

---

## 24a. SQLite vacuum under traffic (Phase F)

**Problem (R4):** nightly `db_vacuum` used to `closeDb()` then open a second `better-sqlite3` handle for `VACUUM`. Under live traffic that dropped the process singleton — auth/catalog requests failed or raced a reopen while VACUUM held locks.

**Current path**

| Piece | Behavior |
|-------|----------|
| Job | `db_vacuum` only in 03–05 MSK (`lib/jobs/queue.ts` + cron enqueue) |
| Helper | `lib/db/vacuum.ts` → `runDbVacuumOnline` on `getSqlite()` singleton |
| Steps | `PRAGMA wal_checkpoint(TRUNCATE)` then `VACUUM` on the **open** handle |
| Forbidden | `closeDb()` from the vacuum job; second `new Database(getDbPath())` for vacuum |

`closeDb()` remains **restore-only** (file swap under maintenance). After restore, **restart web** (§24) — do not treat singleton reopen as the recovery story.

### Manual offline vacuum (optional, heavy reclaim)

If online VACUUM is insufficient (disk pressure / corruption drill):

1. Enable `site_maintenance`.
2. `sudo systemctl stop chetmedia-web` (and pause jobs timer if desired).
3. `sqlite3 /opt/chetmedia/apps/web/data/chetmedia.db 'PRAGMA wal_checkpoint(TRUNCATE); VACUUM;'`
4. Start web, QA, disable maintenance.

Check: `npm run check:db-vacuum` — policy assert + open-handle functional vacuum.

---

## 25. Observability — request IDs + structured errors (MVP)

Module: `apps/web/src/lib/observability/*`. Wired in `src/proxy.ts` + critical Route Handlers.

| Piece | Role |
|-------|------|
| `x-request-id` | Accept safe inbound id or mint UUID; echo on response; forward into request headers for Route Handlers |
| `structuredLog` | One JSON object per line (`ts`, `level`, `msg`, optional `requestId` / `err` / …) |
| `reportError` | Structured-log + optional `registerErrorReporter` callback |
| `apiErrorResponse` / `withApiErrorBoundary` | `{ error, requestId, issues? }` + header; auto-logs on status ≥ 500; boundary wraps unexpected throws |
| `errorTrackingConfigured` | `true` when `SENTRY_DSN` or `ERROR_TRACKING_DSN` is set |
| `instrumentation.ts` | On server start, if a DSN env is set, registers the optional reporter slot (no vendor SDK bundled) |

**Wired routes (Phase H):** auth OTP + passkey verify, `/api/jobs/cron`, `/api/proxy/hls`, `/api/admin/db/restore`. Bridge outages also `reportError` from `lib/anicli/client.ts` (`bridge_unavailable`).

**Env (optional):** `SENTRY_DSN` / `ERROR_TRACKING_DSN` — documents intent only. **No** `@sentry/*` package is required. Swap the empty reporter in `instrumentation.ts` when adding a vendor SDK.

Check: `npm run check:observability` (also in `check:invariants`).

---

*Конец документа. При расхождении с кодом приоритет у кода и свежего `git log`.*
