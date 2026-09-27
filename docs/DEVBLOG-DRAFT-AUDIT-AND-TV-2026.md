# Devblog draft — Audit wave + Android TV plan (2026)

> **Рабочий черновик** для публичного Devblog (русский, product-facing bullets + короткие техзаметки).  
> **Источники:** `docs/AUDIT-PLAN-2026-09.md` + `docs/PLAN-ANDROID-TV-APK-2026-09.md` + связанные локальные/запушенные коммиты + `apps/web/src/lib/changelog/entries.ts`.  
> **Lifecycle:** обновлять по мере закрытия пунктов планов. Когда **оба** плана полностью закрыты **и** сайт-Devblog (`entries.ts` + `whats-new.ts`) массово обновлён из этого черновика → **удалить этот файл**.  
> **Публичные bullets:** только понятный UX/product для обычных пользователей — не infra/ops-жаргон (`REDIS_URL`, nginx headers, Playwright, atomic claim, SQLite size…). Env/CI/DB-механику — в техзаметки или опустить. См. `.cursor/rules/devblog-draft-sync.mdc` (BAD vs GOOD).

---

## Оглавление

1. [Meta / lifecycle](#1-meta--lifecycle)
2. [Security / auth / uploads / proxy](#2-security--auth--uploads--proxy)
3. [Player / mobile](#3-player--mobile)
4. [Catalog / lists / notify / search / SEO](#4-catalog--lists--notify--search--seo)
5. [Ops / CI / jobs / health / DB](#5-ops--ci--jobs--health--db)
6. [Android TV / APK plan — статус](#6-android-tv--apk-plan--статус)
7. [Хронологический конспект для `entries.ts`](#7-хронологический-конспект-для-entriests)
8. [Ещё в работе](#8-ещё-в-работе)
9. [Удалить этот файл когда…](#9-удалить-этот-файл-когда)

---

## 1. Meta / lifecycle

| | |
|---|---|
| Назначение | Агрегат всего уже сделанного по двум планам → позже одна (или несколько) крупных записей Devblog |
| Язык черновика | Русский (можно копировать bullets почти как есть) |
| Не писать сюда | Private monorepo / «код не зеркалится» / source-split (см. `.cursor/rules/no-private-source-docs.mdc`) |
| Публичный APK home | [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) — Releases + project info |
| Когда удалить | Оба плана DONE **и** massive update `entries.ts` + `whats-new.ts` из этого файла |

**Срез статуса (2026-09-27):** Phase A/B/C аудита — закрыты; Phase D: D1–D15 — DONE (часть ещё local / не на проде); Android TV — план + Phase 4c README + **Phase 0 spike DONE** (custom WebView); Phase 1+ — next.

---

## 2. Security / auth / uploads / proxy

### Product-facing

- Impersonation: просмотр чужого аккаунта без права менять данные от его имени.
- OAuth Discord/Shikimori: CSRF `state`; привязка аккаунта только у реального админа-актора (не у impersonated target).
- Смена/сброс пароля сбрасывает остальные сессии.
- OTP регистрации: preview не сжигает попытки; лимит отправки по IP/подсети; одинаковый ответ API (нет enumeration).
- Вход: лимиты по IP/аккаунту + серверный TOTP challenge; **Passkeys** (Face ID / отпечаток) в настройках и на `/login`.
- Загрузки аватара/баннера/Чредс: проверка magic bytes + перекодирование (EXIF срезается, pixel-bomb отказ).
- HLS-прокси: жёсткий CDN allowlist, защита от SSRF/private IP / DNS rebinding — CDN-хост резолвится один раз, соединение к проверенному IP с `Host`/`SNI`, не больше одного allowlisted redirect; лимиты тела; плейлисты переписывают все `URI=` через proxy (ключи/карты/медиа не уходят мимо сайта).
- Fan API: ключ только в заголовке `X-Api-Key` (не в `?key=` — не светится в логах/Referer).
- Удаление аккаунта: с диска уходят аватар и баннер; orphan-файлы Чредс чистятся сразу и ночным cron.
- Maintenance: mutating API режется на сервере, не только splash в UI.
- Restore БД: только в maintenance, integrity + schema probe, стрим upload с лимитом размера (без OOM).

### Короткие техзаметки

- A1 `requireMutableUser` · A3 login/TOTP · A5/A5b sniff+sharp · A6 HLS policy · B1–B4 OAuth/TG/sessions/OTP · D1 OAuth actor · D2 `proxy.ts` gate · D3 stream restore · D6 OTP IP · D7 media cleanup (`7563cf0`) · D9 DNS TOCTOU pin (`962c6a8`, `check:hls-dns`) · D10 playlist rewriter · D11 fan key (`2c2683e`) · D12 Redis-required RL prod (`d9b685a`).

---

## 3. Player / mobile

### Product-facing

- Сравнение источников **A|B** под плеером (две озвучки/качества, общий таймкод).
- Индикатор **доверия источников** (стабильность resolve за период) в меню провайдеров и «Ещё».
- Мобильный плеер: закрываемый оверлей продолжения; компактный chrome; шторка настроек снизу поверх tabbar; тап по кадру показывает/прячет chrome.

### Техзаметки

- C9 side-by-side + `provider_sla_samples` / `GET /api/watch/source-trust`; mobile chrome fixes 2026-09-23; D15 — 0 blocking lint errors в player/UI.

---

## 4. Catalog / lists / notify / search / SEO

### Product-facing

- Поиск: ё→е, цифры↔слова (RU), мягкие склонения, лимит запроса 120 символов.
- Уведомления о новых сериях: детект по **реально выложенным** эпизодам, а не по плану сезона 12/13/24.
- Главная: полка «Потому что…» с общими жанрами.
- Списки: массово вкл/выкл notify по вкладке; массовый перенос/удаление тайтлов; экспорт JSON/CSV.
- Комментарии: цитаты + @упоминания + уведомления в колокольчик.
- SEO: `robots` + chunked `sitemap`; canonical / OG / Twitter / JSON-LD (TVSeries, VideoObject).

### Техзаметки

- A4 `normalizeTitleKey` · EP-NOTIFY `new-episodes.ts` · C6 because · C7 notify-bulk · C8 bulk-edit · C9 quotes · C2–C3 SEO.

---

## 5. Ops / CI / jobs / health / DB

### Product-facing / ops-visible

- Health: SQLite open + размер на диске; Discord/TG «токен задан» **и** live-пробы (`getMe` / Discord REST, timeout+cache) только в админке — configured ≠ live; публичный `/status` без изменений/секретов.
- Фоновые jobs не зависают после падения воркера (lease) и не плодятся дублями от cron.
- Nightly cleanup: просроченные sessions/OTP + orphan media.
- CI на Ubuntu: lint errors / tsc / build / smoke + `check:invariants` — **hard-fail**; Playwright e2e soft (`continue-on-error`), но без silent skip при отсутствии браузеров.
- Production rate-limit через **Redis** (`REDIS_URL`); без Redis в prod — fail-closed.
- Схема БД: versioned migrations (`schema_migrations`) + `npm run db:migrate`; перед migrate на деплое — бэкап `*.bak.pre-migrate.*`; CI `check:migrations`. Residual: нет down-SQL (откат через `.bak`); auto-migrate по умолчанию, пока не `CHETMEDIA_AUTO_MIGRATE=0`.
- nginx: XCTO / Referrer-Policy / X-Frame-Options / Permissions-Policy (CSP отложен из‑за плееров).

### Техзаметки

- A7 atomic claim · D4 leases · D5 cron dedupe · C5 cleanup · B8/B9 · C4→D8 CI (`5639b87`) · D12 Redis RL · D13 live probes (`5639b87`) · D14 migrations (`fdc1380`) · D15 lint.

---

## 6. Android TV / APK plan — статус

**Решено / зафиксировано (не путать с «APK уже в сторах»):**

- План: тонкий **APK shell** грузит сайт; опциональный TV UI mode (`/tv` / `?tv=1` / subdomain).
- **Phase 0 DONE (2026-09-27):** выбран **minimal custom WebView (Kotlin)** (не Capacitor — сайт remote, leanback/updater проще без Cap). Spike: `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`.
- HLS (hls.js + proxy): условный GO в современном System WebView; **iframe-провайдеры** — known gap на TV.
- D-pad на текущем UI: **NO-GO** для TV soft-launch без Phase 3 (нет spatial nav).
- `TV_START_URL` → `https://chetmedia.com/tv`; phone → `https://chetmedia.com`.
- Платформы в scope: phone/tablet → Android TV / Google TV / Fire TV; Tizen/webOS — later; iOS — out of scope.
- **Auto-update (решение):** primary — публичные GitHub Releases [`chetmedia.com`](https://github.com/Nanda070/chetmedia.com) (unauthenticated `releases/download`); сайт/CDN — optional nicer UX.
- **Phase 4c DONE (2026-09-23):** README зеркала `Nanda070/chetmedia.com` обновлён — продукт, сайт, Releases/APK placeholder, auto-update note, TV/sideload, disclaimers.

**Не сделано (не заявлять в публичном Devblog как shipped):**

- Phase 1 phone/tablet APK shell — **next**.
- Phase 2 TV leanback launcher.
- Phase 3 TV UI mode (`/tv`) — обязателен до soft-launch с пульта.
- Phase 4 CI + mirror-publish APK.
- Phase 5 sideload/store + in-app updater.
- On-device residual Phase 0: HLS play/seek/fullscreen + D-pad smoke (нет AVD/устройства на spike-машине).
- **APK ещё не собран и не опубликован** — план + README + spike.

---

## 7. Хронологический конспект для `entries.ts`

Готовые блоки (можно склеить в одну massive entry или оставить волнами).

### 2026-09-22 — Аудит-волна A/B/C

- Безопасность: impersonation mute, OAuth state, Telegram webhook fail-closed, сброс сессий при смене пароля, OTP preview без сжигания попыток.
- Вход: лимиты IP/аккаунт + TOTP challenge; Passkeys (WebAuthn).
- Загрузки: magic bytes + sharp (EXIF / pixel-bomb).
- HLS-прокси: CDN allowlist + SSRF-guard; Zod на progress/comments/lists/ratings; bounds episode/seconds.
- Jobs: атомарный claim; nightly cleanup; rate-limit headers + опциональный Redis.
- Notify новых серий по listed ordinals (не season plan).
- Поиск: ё/е, числа↔слова, склонения, clamp 120.
- SEO: robots/sitemap, metadataBase, canonical, Twitter, JSON-LD; nginx security headers.
- Health SQLite + Discord/TG configured; CI Ubuntu + Playwright smoke scaffold.
- Продукт: «Потому что…»; notify-bulk + mass list edit; цитаты/@; плеер A|B + trust; экспорт списков.

### 2026-09-23 — Phase D P0 + mobile player

- D1: OAuth link только у актора; impersonation не может привязать Discord/Shikimori к жертве.
- D2: maintenance режет mutating API на сервере.
- D3: restore БД стримит upload с лимитом размера.
- D4–D5: job lease/crash recovery + dedupe cron.
- D6: OTP send — лимит IP/подсеть + одинаковый API-ответ.
- Мобильный плеер: dismissible resume overlay, компактный chrome, settings sheet над tabbar.

### 2026-09-24 — D7 / D8 / D11 / D15

- D11: Fan API — только `X-Api-Key` (`2c2683e`).
- D7: удаление аккаунта чистит avatar/banner + orphan threads (verify усилен 2026-09-27, `7563cf0`).
- D8: CI = настоящий blocking gate; Playwright e2e обязателен.
- D15: 0 blocking ESLint errors (React Compiler diagnostics остаются warn).

### 2026-09-27 — D8 residual / D9 / D10 / D12 / D13 / D14

- D12: Redis обязателен для rate-limit в production (`d9b685a`); без Redis — fail-closed.
- D9: HLS DNS TOCTOU — CDN-хост резолвится один раз, connect к verified IP с `Host`/`SNI`, max 1 allowlisted redirect; smoke `check:hls-dns` (`962c6a8`).
- D10: все URI HLS-плейлиста (KEY/MAP/MEDIA/…) через `/api/proxy/hls` (`c419022`).
- D8 residual (`5639b87`): CI `check:invariants` hard-fail; Playwright soft без silent skip; lint errors блокируют.
- D13 (`5639b87`): Discord/TG live probes (`getMe` / REST, timeout+cache) только admin; public `/status` без изменений.
- D14 (`fdc1380`): versioned SQLite `schema_migrations` + `npm run db:migrate` + pre-migrate backup на деплое + CI `check:migrations`; residual — нет down-SQL (restore `.bak`), auto-migrate default до `CHETMEDIA_AUTO_MIGRATE=0`.

### Android TV (отдельный абзац / будущая entry — только факты)

- Зафиксирован план APK-оболочки + TV mode; публичный home Releases — `chetmedia.com`.
- README зеркала обновлён под sideload/Releases/auto-update.
- **Phase 0:** выбран тонкий custom WebView; hls.js-путь ожидаемо ок; iframe и D-pad — блокеры до TV UI.
- Сборка APK / TV shell / in-app updater — ещё впереди (Phase 1+).

### 2026-09-27 — Android TV Phase 0

- Spike: custom WebView вместо Capacitor; `TV_START_URL=/tv`; Phase 3 обязателен до soft-launch с пульта.
- Отчёт: `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`.

---

## 8. Ещё в работе

Кратко, чтобы черновик не врал:

| Область | Статус |
| --- | --- |
| AUDIT D1–D15 | DONE в коде (часть local); не считать «на проде», пока нет ship |
| AUDIT residual | Strict CSP; Postgres; полный Zod на все routes; DLQ; full Playwright suite; D14 residual: down-SQL / Drizzle Kit later; prod `CHETMEDIA_AUTO_MIGRATE=0` когда ops готов |
| Android TV Phase 0 | **DONE** (spike report); residual on-device verify |
| Android TV Phase 1–5 (кроме 4c) | Phase 1 next — APK ещё не shipped |
| Push/deploy части Phase D | Многое local; прод-ship только по явной команде |

---

## 9. Удалить этот файл когда…

Чеклист (все пункты обязательны):

- [ ] `docs/AUDIT-PLAN-2026-09.md` — все целевые пункты закрыты (включая D9/D13 или явно SKIP)
- [ ] `docs/PLAN-ANDROID-TV-APK-2026-09.md` — фазы 0–5 по DoD (или план формально закрыт/отменён)
- [ ] `apps/web/src/lib/changelog/entries.ts` — massive entry(ies) перенесены из этого черновика
- [ ] `apps/web/src/lib/whats-new.ts` — обновлён под тот же ship
- [ ] После выполнения выше — **удалить** `docs/DEVBLOG-DRAFT-AUDIT-AND-TV-2026.md` и убрать указатели из обоих plan docs

---

*Последнее обновление черновика: 2026-09-27.*
