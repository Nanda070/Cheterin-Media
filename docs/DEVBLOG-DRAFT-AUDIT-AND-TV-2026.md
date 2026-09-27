# Devblog draft — Audit wave + Android TV plan (2026)

> **Рабочий черновик** для публичного Devblog (русский, product-facing bullets + короткие техзаметки).  
> **Источники:** `docs/AUDIT-PLAN-2026-09.md` + `docs/PLAN-ANDROID-TV-APK-2026-09.md` + связанные локальные/запушенные коммиты + `apps/web/src/lib/changelog/entries.ts`.  
> **Lifecycle:** обновлять по мере закрытия пунктов планов. Когда **оба** плана полностью закрыты **и** сайт-Devblog (`entries.ts` + `whats-new.ts`) массово обновлён из этого черновика → **удалить этот файл**.  
> **Публичные bullets:** только понятный UX/product для обычных пользователей — не infra/ops-жаргон. Env/CI/DB-механику — в «техзаметки / hashes» или опустить. См. `.cursor/rules/devblog-draft-sync.mdc` (BAD vs GOOD).

---

## Оглавление

1. [Meta / lifecycle](#1-meta--lifecycle)
2. [Security / auth / uploads / proxy](#2-security--auth--uploads--proxy)
3. [Player / mobile](#3-player--mobile)
4. [Catalog / lists / notify / search / SEO](#4-catalog--lists--notify--search--seo)
5. [Ops / reliability — что сказать пользователям](#5-ops--reliability--что-сказать-пользователям)
6. [Android TV / APK plan — статус](#6-android-tv--apk-plan--статус)
7. [Хронологический конспект для `entries.ts`](#7-хронологический-конспект-для-entriests)
8. [Ещё в работе](#8-ещё-в-работе)
9. [Удалить этот файл когда…](#9-удалить-этот-файл-когда)
10. [Техзаметки / hashes (для агентов)](#10-техзаметки--hashes-для-агентов)

---

## 1. Meta / lifecycle

| | |
|---|---|
| Назначение | Агрегат всего уже сделанного по двум планам → позже одна (или несколько) крупных записей Devblog |
| Язык черновика | Русский (можно копировать bullets почти как есть) |
| Не писать сюда | Private monorepo / «код не зеркалится» / source-split (см. `.cursor/rules/no-private-source-docs.mdc`) |
| Публичный APK home | [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) — Releases + project info |
| Когда удалить | Оба плана DONE **и** massive update `entries.ts` + `whats-new.ts` из этого файла |
| Sync | **synced to entries.ts** + `whats-new.ts` (2026-09-27) — публичные волны перенесены; **не удалять** черновик, пока residuals sibling / оба плана не закрыты формально |

**Срез статуса (2026-09-27):** Phase A/B/C аудита — закрыты; Phase D: D1–D15 — DONE (часть ещё local / не на проде); Android TV — Phase 0–5 MVP DONE (`/tv` + shell + CI + sideload/updater); **первый публичный APK** — [`shell-v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0) на Releases.  
**Parent note:** после ship QA и закрытия residuals можно удалить этот файл (чеклист §9); пока residuals в работе — держать.

---

## 2. Security / auth / uploads / proxy

### Product-facing (для Devblog / What’s new)

- Режим просмотра чужого аккаунта: смотреть можно, менять данные от его имени — нельзя.
- Вход через Discord/Shikimori надёжнее: нельзя «подсунуть» привязку чужому аккаунту, пока смотришь чужой профиль.
- После смены или сброса пароля остальные сессии выходят — остаются только текущие устройства.
- Регистрация по коду: предпросмотр не тратит попытки; спам с одного IP режется; по ответам API нельзя угадать, занят ли email.
- Вход: лимиты при подборе пароля + подтверждение приложением-аутентификатором; **Passkeys** (Face ID / отпечаток) в настройках и на странице входа.
- Аватар, баннер и картинки Чредс перекодируются на сервере; метаданные срезаются; слишком большие стороны ужимаются; «бомбы» по пикселям и поддельные файлы отклоняются.
- Просмотр через сайт безопаснее: поток и ключи не уходят мимо ChetMedia на чужие адреса; лишняя нагрузка на прокси режется, обычный просмотр не ломается.
- Удаление аккаунта: с диска уходят аватар и баннер; «осиротевшие» картинки Чредс подчищаются сразу и ночью.
- В режиме обслуживания сайт не принимает изменения «сзади» — только показывает заставку, пока обновляется.
- Восстановление из бэкапа — только в обслуживании и с проверками, без падения сервера на огромном файле; большие загрузки разрешены только для этого пути.

### Техзаметки

- См. [§10](#10-техзаметки--hashes-для-агентов) → Security / auth / uploads / proxy.

---

## 3. Player / mobile

### Product-facing

- Сравнение источников **A|B** под плеером (две озвучки/качества, общий таймкод).
- Индикатор **доверия источников** (насколько стабильно открывались за период) в меню провайдеров и «Ещё».
- Мобильный плеер: закрываемый оверлей продолжения; компактный chrome; шторка настроек снизу поверх нижней панели; тап по кадру показывает/прячет управление.

### Техзаметки

- См. [§10](#10-техзаметки--hashes-для-агентов) → Player / mobile.

---

## 4. Catalog / lists / notify / search / SEO

### Product-facing

- Поиск удобнее: ё и е не мешают; «12» ≈ «двенадцать»; лёгкий учёт склонений («тетради смерти» ≈ «Тетрадь смерти»); запросы длиннее 120 символов обрезаются.
- Уведомления о новых сериях — когда эпизод **реально выложен**, а не по плану сезона «12/13/24».
- На главной — полка «Потому что…» с объяснением общих жанров.
- В списке: массово вкл/выкл уведомления по вкладке; массовый перенос и удаление тайтлов; экспорт в JSON/CSV.
- В комментариях: цитаты, @упоминания и уведомления в колокольчик.
- Страницы тайтлов лучше открываются в поиске и при шаринге в соцсети (нормальные превью и описание).

### Техзаметки

- См. [§10](#10-техзаметки--hashes-для-агентов) → Catalog / search / SEO.

---

## 5. Ops / reliability — что сказать пользователям

Большая часть этой волны — внутренняя надёжность. В публичный Devblog — только короткие user-benefit bullets; детали — в [§10](#10-техзаметки--hashes-для-агентов).

### Product-facing (если нужна пара строк в Devblog)

- Сайт стабильнее под нагрузкой и при пиках входа.
- Фоновые задачи не «зависают» и не запускаются дважды из‑за сбоев.
- Ночью подчищаются просроченные сессии, коды регистрации и лишние файлы.
- В админке видно, живы ли Discord/Telegram-боты по-настоящему (не только «токен прописан»).
- Обновления схемы данных на деплое — с бэкапом перед миграцией.
- Если что-то сломалось, поддержку проще найти сбой по номеру запроса.

### Техзаметки

- См. [§10](#10-техзаметки--hashes-для-агентов) → Ops / CI / jobs / health / DB.

---

## 6. Android TV / APK plan — статус

**Решено / зафиксировано (не путать с «APK уже в сторах»):**

- План: тонкое **приложение-оболочка** открывает сайт; отдельно — удобный режим под телевизор (страница `/tv`, параметр или поддомен).
- **Phase 0 DONE (2026-09-27):** выбран минимальный WebView на Kotlin (не Capacitor — сайт remote, пульт и обновления проще без Cap). Spike: `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`.
- **Phase 1 каркас DONE (2026-09-27):** оболочка `apps/android-shell` открывает сайт, кнопка «назад» по истории страниц; локально собирается debug APK (`npm run tv:build`).
- **Phase 2 каркас DONE (2026-09-27):** приложение видно в ряду приложений на Android TV; на телевизоре открывается страница под ТВ (`/tv`); пульт play/pause не «съедается» оболочкой.
- **Phase 3 MVP DONE (2026-09-27):** на `/tv` — крупный каталог с навигацией пультом, карточка тайтла с кнопкой «Смотреть», выбор серии и просмотр с крупными кнопками Play/Pause и перемотки. Обычный сайт на телефоне и компьютере без изменений.
- **Phase 4 DONE (2026-09-27):** сборка APK в CI; первый скачиваемый signed Release [`shell-v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0) (`app-release.apk`).
- **Phase 5 sideload docs DONE (2026-09-27):** понятная инструкция — скачать APK с Releases, разрешить установку из источника, поставить на телефон или Android TV (ADB по желанию).
- **Phase 5 in-app updater DONE (2026-09-27):** приложение само проверяет публичные Releases и предлагает скачать/установить новую версию (нужно разрешить установку из источника).
- Просмотр через сайт (hls.js + proxy): в современном System WebView — условный GO; встроенные iframe-провайдеры на TV — известный пробел.
- Пульт (D-pad): на `/tv` — spatial focus по сетке; soft-launch ближе (остаётся проверка на реальном ТВ).
- Телевизор стартует на `https://chetmedia.com/tv`; телефон — на главную.
- В scope: phone/tablet → Android TV / Google TV / Fire TV; Tizen/webOS — later; iOS — out of scope.
- **Автообновление (решение):** основной канал — публичные GitHub Releases [`chetmedia.com`](https://github.com/Nanda070/chetmedia.com); сайт/CDN — опционально для удобства.
- **Phase 4c DONE (2026-09-23):** README зеркала `Nanda070/chetmedia.com` обновлён — продукт, сайт, Releases/APK, auto-update, TV/sideload, disclaimers.

- **Не сделано (не заявлять в публичном Devblog как shipped на проде без ship):**
- Phase 1–2/5 — каркасы DONE; residual: on-device QA; Play/Amazon.
- Phase 3 — MVP + **code residuals DONE** (поиск/логин, HLS-prefer, dock); residual: on-device D-pad QA, subdomain.
- On-device residual: HLS play/seek/fullscreen + smoke с пультом + phone QA (нет AVD/устройства на машине сборки).
- **Release APK live** — [`shell-v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0).

---

## 7. Хронологический конспект для `entries.ts`

Готовые блоки (можно склеить в одну massive entry или оставить волнами).  
**Только product/UX** — копировать в `entries.ts` / What’s new. Хэши и тикеты — в [§10](#10-техзаметки--hashes-для-агентов).

### 2026-09-22 — Аудит-волна A/B/C

- Безопаснее аккаунт: просмотр чужого профиля без права менять его данные; вход через Discord/Telegram аккуратнее; после смены пароля остальные сессии выходят; предпросмотр кода регистрации не тратит попытки.
- Вход: защита от подбора + код из приложения-аутентификатора; Passkeys (Face ID / отпечаток).
- Аватар, баннер и картинки Чредс перекодируются на сервере; метаданные срезаются; «бомбы» по пикселям и поддельные файлы отклоняются.
- Просмотр через сайт безопаснее: чужие адреса и утечки ключей мимо ChetMedia режутся.
- Уведомления о новых сериях — по реально выложенным эпизодам, не по плану сезона.
- Поиск: ё/е, числительные, лёгкие склонения; слишком длинные запросы обрезаются.
- Страницы тайтлов лучше шарятся и находятся в поиске (нормальные превью).
- На главной — «Потому что…» с общими жанрами; в списках — массовые уведомления и правки, экспорт; в комментариях — цитаты и @упоминания.
- Плеер: сравнение источников A|B и индикатор доверия; экспорт списков.
- Сайт стабильнее под нагрузкой; ночью подчищаются просроченные сессии и лишние файлы.

### 2026-09-23 — Phase D + мобильный плеер

- Привязку Discord/Shikimori нельзя сделать «за» чужой аккаунт, пока смотришь чужой профиль.
- В обслуживании сайт не принимает скрытые изменения — только заставка обновления.
- Восстановление из бэкапа аккуратнее и не валит сервер огромным файлом.
- Фоновые задачи переживают сбои и не дублируются.
- Коды регистрации: лимит по IP и одинаковые ответы (нельзя угадать, занят ли email).
- Мобильный плеер: закрываемый оверлей продолжения, компактное управление, шторка настроек над нижней панелью.

### 2026-09-24 — очистки, API, качество

- Внешние интеграции: ключ API только в заголовке — не светится в ссылках и логах.
- Удаление аккаунта убирает аватар и баннер; осиротевшие картинки Чредс подчищаются.
- Сборки и проверки в репозитории строже — меньше шансов выкатить сломанное.
- Меньше блокирующих ошибок в плеере и интерфейсе.

### 2026-09-27 — прокси, надёжность, миграции

- Сайт стабильнее под нагрузкой на проде (лимиты без «дыр» при пиках).
- Потоки через сайт ещё безопаснее: адрес CDN проверяется один раз, лишние редиректы не пускаются; ключи и куски плейлиста идут через ChetMedia.
- В админке видно, живы ли Discord/Telegram по-настоящему; публичная страница статуса без секретов.
- Обновления данных на деплое — с бэкапом перед миграцией.

### Android TV (отдельный абзац / будущая entry — только факты)

- Зафиксирован план приложения-оболочки и режима под телевизор; публичный дом Releases — `chetmedia.com`.
- README зеркала обновлён под sideload, Releases и автообновление.
- **Phase 0:** выбран тонкий WebView; путь через сайт ожидаемо ок; iframe-провайдеры и пульт — блокеры до отдельного TV-интерфейса.
- **Phase 1:** есть debug-оболочка для телефона (открывает сайт); проверка на устройстве и публикация Releases — ещё впереди.
- **Phase 2:** приложение можно поставить на Android TV — оно появляется в списке приложений на ТВ; на телевизоре сразу открывается режим под большой экран (страница `/tv`); кнопки пульта play/pause доходят до плеера.
- **Phase 3:** на телевизоре удобный режим: крупный каталог, выбор серии и просмотр с большими кнопками управления с пульта; обычный сайт на телефоне и ПК не менялся.
- **Phase 4:** готовим публичные сборки приложения — скачивать APK для телефона и Android TV можно будет с Releases (пока пайплайн готов, первый файл появится после публикации).
- **Phase 5:** понятная установка с Releases на телефон и ТВ; приложение умеет само предложить обновление с Releases (после появления первого APK).

### 2026-09-27 — Android TV Phase 0 + Phase 1 каркас

- Spike: свой WebView вместо Capacitor; телевизор стартует на `/tv`; отдельный TV-интерфейс обязателен до soft-launch с пульта.
- Отчёт: `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`.
- Phone shell: тонкое приложение открывает ChetMedia; сборка debug APK из репозитория.

### 2026-09-27 — Android TV Phase 2 leanback

- На Android TV приложение видно в лаунчере (рядом с другими ТВ-приложениями), со своим баннером.
- На телевизоре открывается страница под ТВ; на телефоне по-прежнему обычный сайт.
- Пульт: play/pause и транспортные кнопки не перехватываются оболочкой — уходят в страницу/плеер.

### 2026-09-27 — Android TV Phase 3 TV UI

- На телевизоре — отдельный режим: крупные карточки каталога, понятная кнопка «Смотреть», выбор серии пультом.
- Во время просмотра — крупные кнопки Play/Pause и перемотки (±10 сек), переход к соседним сериям.
- Обычный сайт на телефоне и компьютере без изменений; лишние меню и треды в TV-режиме не мешают.

### 2026-09-27 — Android TV Phase 4 CI / Releases path

- Готовим публичные сборки приложения для телефона и Android TV — скачивать можно с Releases на GitHub.
- **Первый signed APK live:** [`shell-v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0).

### 2026-09-27 — первый публичный APK (`shell-v0.2.0`)

- На Releases появился скачиваемый APK для телефона и Android TV (sideload).
- Приложение можно ставить по инструкции из README; in-app updater сможет видеть новые версии.

### 2026-09-27 — Android TV Phase 5 sideload path

- APK для телефона и Android TV скачивается с публичных Releases (одна ссылка на Latest).
- Установка вручную: разрешить «установку из этого источника» / unknown apps, открыть файл и подтвердить — на телефоне и на ТВ одинаково.
- По желанию можно поставить через ADB.

### 2026-09-27 — Android TV Phase 5 in-app updater

- Приложение само проверяет публичные Releases и предлагает скачать и установить новую версию.
- Нужно разрешить установку из этого источника; дальше обновление идёт как обычный APK.

---

## 8. Ещё в работе

Кратко, чтобы черновик не врал:

| Область | Статус |
| --- | --- |
| AUDIT D1–D15 | DONE в коде (часть local); не считать «на проде», пока нет ship |
| AUDIT residual **DONE code** | CSP Report-Only; Zod rooms/imports + **admin mega / admin APIs**; DLQ; catalog/title + `/tv` + HLS play soft + passkey options Playwright; D14 `--down` CLI; **error tracking / request IDs MVP**; **proxy quotas + restore-only body size** |
| AUDIT residual **blocked / later** | Enforcing CSP; Passkey ceremony e2e; Postgres; full Sentry/alerts (hook ready) |
| Ops | Prod `CHETMEDIA_AUTO_MIGRATE=0` (2026-09-27); android-shell README PAT rotation docs |
| Android TV Phase 0–5 MVP | DONE каркасы; Devblog synced |
| Android TV Phase 3 residuals **DONE code** | Поиск/логин на `/tv`, предпочтение HLS, богаче dock, smokes |
| Android TV **residuals** | On-device QA; Play/Amazon; subdomain |
| Push/deploy | Sibling owns ship; residuals local only |

---

### 2026-09-27 — Residuals (добавить в Devblog при ship)

- На телевизоре: поиск и вход с крупными полями под пульт.
- На ТВ плеер предпочитает прямой поток (HLS), а не встроенное окно; если открыт только embed — понятная подсказка.
- Управление просмотром на ТВ: видно Play/Паузу, время и прогресс серии.
- Сайт аккуратнее принимает данные комнат и импортов списков (меньше «битых» запросов).
- Сбойные фоновые задачи можно перезапустить; старые подчищаются сами.
- Просмотр через сайт: защита от лишней нагрузки на поток — обычный просмотр как раньше.
- Крупные загрузки на сайт ограничены; полный бэкап базы по-прежнему можно восстановить в админке.
- Админ-панель надёжнее отклоняет кривые запросы (обслуживание сайта, пользователи, жалобы, тикеты) — меньше случайных сбоев при управлении.
- При сбоях поддержку проще найти проблему по номеру запроса.

---

## 9. Удалить этот файл когда…

Чеклист (все пункты обязательны):

- [ ] `docs/AUDIT-PLAN-2026-09.md` — все целевые пункты закрыты (включая D9/D13 или явно SKIP)
- [ ] `docs/PLAN-ANDROID-TV-APK-2026-09.md` — фазы 0–5 по DoD (или план формально закрыт/отменён)
- [x] `apps/web/src/lib/changelog/entries.ts` — massive entry(ies) перенесены из этого черновика (**synced** 2026-09-27)
- [x] `apps/web/src/lib/whats-new.ts` — обновлён под тот же ship (`2026-09-27-audit-tv-wave`)
- [ ] После выполнения выше **и** закрытия обоих планов — **удалить** `docs/DEVBLOG-DRAFT-AUDIT-AND-TV-2026.md` и убрать указатели из обоих plan docs (parent после ship QA / residuals)

---

## 10. Техзаметки / hashes (для агентов)

Не копировать в публичный Devblog / What’s new. Тикеты, коммиты, env, CI, nginx, DB-механика.

### Security / auth / uploads / proxy

- A1 `requireMutableUser` · A3 login/TOTP · A5/A5b sniff+sharp · A6 HLS policy · B1–B4 OAuth/TG/sessions/OTP · D1 OAuth actor · D2 `proxy.ts` gate · D3 stream restore · D6 OTP IP · D7 media cleanup (`7563cf0`) · D9 DNS TOCTOU pin (`962c6a8`, `check:hls-dns`) · D10 playlist rewriter · D11 fan key (`2c2683e`) · D12 Redis-required RL prod (`d9b685a`).
- HLS: CDN allowlist, SSRF/private IP / DNS rebinding — resolve once, connect to verified IP with `Host`/`SNI`, max 1 allowlisted redirect; body limits; playlist `URI=` rewrite via proxy; **byte/concurrent quotas + `[proxy]` logs** (`lib/proxy/quota.ts`, `check:proxy-quota`).
- Fan API: `X-Api-Key` header only (not `?key=`).
- Maintenance: mutating API server-side gate, not UI-only splash.
- Restore: maintenance-only, integrity + schema probe, streamed upload size limit (no OOM); nginx **200m only** on `/api/admin/db/restore` (server default 10m).

### Player / mobile

- C9 side-by-side + `provider_sla_samples` / `GET /api/watch/source-trust`; mobile chrome fixes 2026-09-23; D15 — 0 blocking lint errors в player/UI; **React Compiler `src/` warnings cleared** (2026-09-27: `useSyncExternalStore` / derive-during-render / `queueMicrotask` mount loads / refs via effect).

### Catalog / search / SEO

- A4 `normalizeTitleKey` · EP-NOTIFY `new-episodes.ts` · C6 because · C7 notify-bulk · C8 bulk-edit · C9 quotes · C2–C3 SEO (`robots`, chunked `sitemap`, `metadataBase`, canonical / OG / Twitter / JSON-LD TVSeries/VideoObject).

### Ops / CI / jobs / health / DB

- A7 atomic claim · D4 leases · D5 cron dedupe · C5 cleanup · B8/B9 · C4→D8 CI (`5639b87`) · D12 Redis RL · D13 live probes (`5639b87`) · D14 migrations (`fdc1380`) · D15 lint.
- Health: SQLite open + disk size; Discord/TG token-present **and** live probes (`getMe` / Discord REST, timeout+cache) admin-only; public `/status` unchanged/no secrets.
- CI Ubuntu: lint errors / tsc / build / smoke + `check:invariants` hard-fail; Playwright e2e soft (`continue-on-error`), no silent skip without browsers.
- Playwright soft: `catalog-watch-hls` (catalog→watch; soft-skip without bridge/CDN) + `passkey-options` (login options API, no ceremony); `local-qa` ignored in default config.
- Prod rate-limit via Redis (`REDIS_URL`); without Redis in prod — fail-closed.
- DB: versioned `schema_migrations` + `npm run db:migrate` (+ optional `--down`); pre-migrate `*.bak.pre-migrate.*`; CI `check:migrations`; baseline has no down (restore `.bak`); **prod** `CHETMEDIA_AUTO_MIGRATE=0` (2026-09-27).
- Android shell README: optional fine-scoped `CHETMEDIA_RELEASES_PAT` rotation steps (secret value never in git/chat).
- nginx: XCTO / Referrer-Policy / X-Frame-Options / Permissions-Policy + **CSP Report-Only** (players allowlist); enforcing CSP deferred; **body 10m** default / **200m** restore-only.
- Jobs DLQ: `listFailedJobs` / `retryFailedJob` / `pruneFinishedJobs` (14d) + admin UI; checks `check:job-dlq`.
- Zod rooms/imports + `check:rooms-imports-zod`; admin mega + admin mutating APIs + `check:admin-zod`; D14 `db:migrate --down` / restore `.bak` when no down.
- Observability MVP: `lib/observability/*` + `proxy.ts` `x-request-id`; `structuredLog` / `reportError` / `apiErrorResponse`; optional `SENTRY_DSN`/`ERROR_TRACKING_DSN` + `registerErrorReporter` (no vendor SDK); `check:observability`.
- TV: `pick-source` preferNative; `/tv/search` `/tv/login`; dock chrome; `check:watch-source-pick`.

### Хроно ↔ тикеты (быстрый указатель)

| Дата | Тикеты / hashes |
| --- | --- |
| 2026-09-22 | A/B/C волна (см. планы) |
| 2026-09-23 | D1–D6 + mobile player |
| 2026-09-24 | D11 `2c2683e` · D7 `7563cf0` · D8 · D15 |
| 2026-09-27 | D12 `d9b685a` · D9 `962c6a8` · D10 `c419022` · D8 residual / D13 `5639b87` · D14 `fdc1380` · Android TV Phase 0 `0152997` · Phase 1 `a6abcb9` · Phase 2 `9d53e2a` · Phase 3 `042d59d` + docs `baf8ac2` · Phase 4 `585088f` · Phase 5 docs `da49250` · Phase 5 updater (this commit) |

### Android TV / shell

- Phase 2: `LEANBACK_LAUNCHER` + `android:banner` (`tv_banner`); `TV_START_URL` default `/tv`; UA `ChetMediaTVShell/<versionCode>`; audio focus + media transport → WebView; version `0.2.0` / code `2`.
- Phase 3: routes `/tv`, `/tv/[slug]`, `/tv/[slug]/[episode]`; `HideWhenTv` chrome; spatial `TvFocusGrid`; `TvPlayerDock`; `WatchPlayer` `pathPrefix="/tv"`; proxy `?tv=1` → `mapPathToTv`; `npm run check:tv-links`; shared `loadAnimeTitle`.
- Phase 4: `.github/workflows/android-tv-shell.yml`; `ANDROID_VERSION_*` + release signing env; `decode-keystore.sh`; `publish-mirror-release.mjs` → `Nanda070/chetmedia.com`; `RELEASE-NOTES.template.md`; secrets names in README / TECHNICAL.
- Phase 5: README § Sideload; `UpdateChecker` + `ApkInstaller` + FileProvider; `REQUEST_INSTALL_PACKAGES`; `UPDATE_RELEASES_API` / `ENABLE_SIDELOAD_UPDATER`; release notes `versionCode: N`; `check-update-semver.mjs`.
- Residual: on-device D-pad/HLS smoke; Play/Amazon later. First live signed Release: `shell-v0.2.0` (2026-09-27).
- CI fixes for first ship: workflow path + setup-android v4; gradlew +x; SigningConfig Kotlin DSL shadowing.
- Phase 3 residuals **DONE code (2026-09-27):** `/tv/search`, `/tv/login`, `preferNativeSources`, dock progress/iframe note, `check:tv-links` / `check:watch-source-pick`, e2e `/tv`.

---

*Последнее обновление черновика: 2026-09-27 — Zod admin mega / admin APIs + residuals; **synced to entries.ts** / `whats-new.ts` earlier; draft kept for formal plan close.*
