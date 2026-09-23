# ChetMedia — план: WebView/shell APK + Smart/Android TV

**Date:** 2026-09-23  
**Scope:** Android / Google TV / Fire TV через **APK-оболочку** (Capacitor или custom WebView), которая грузит сайт ChetMedia; опциональный TV frontend-mode; **auto-update** через Releases зеркала `chetmedia.com` + site/CDN.  
**Constraints:** не полный native rewrite; не продавать PWA как основной продукт; без секретов в репо; store/policy — осознанный риск.  
**This document:** research + plan only. Реализация кода — отдельными задачами после spike; **no push/deploy** из этого документа.

---

## Прогресс

| Phase | Item | Status |
| --- | --- | --- |
| 0 | Research / spike (WebView HLS, D-pad) | ☐ TODO |
| 1 | Android phone/tablet APK shell | ☐ TODO |
| 2 | Android TV leanback shell + launcher | ☐ TODO |
| 3 | TV UI mode на сайте (`/tv` / `?tv=1` / subdomain) | ☐ TODO |
| 4 | CI / automation (build APK, signing, **mirror-publish → chetmedia.com Releases**) | ☐ TODO |
| 5 | Sideload / store + **in-app auto-update** (version check → download → install) | ☐ TODO |

*(Отметки обновлять по мере локальных коммитов / ship.)*

---

## Оглавление

| Раздел | Содержание |
| --- | --- |
| **1)** Цель и non-goals | Что делаем / что сознательно не делаем |
| **2)** Архитектура | APK shell → URL; опциональный TV mode |
| **3)** Платформы | Android TV / Google TV / Fire TV; Tizen/webOS = phase 2 |
| **4)** Фазы 0–5 | Чекбоксы, effort, зависимости, DoD |
| **5)** Автоматизация | Скрипты, CI, mirror Releases, env, артефакты |
| **5a)** Auto-update | Private repos → публичная раздача APK; version check flow |
| **6)** Риски | Players, HLS, focus, stores, keyboard, private GitHub |
| **7)** Оценки сроков | Диапазоны |
| **8)** Критерии готовности | Сводка DoD |
| **9)** Progress | Трекинг (дубль таблицы выше) |

---

## 1) Цель и non-goals

### Цель

- Дать пользователям **устанавливаемый APK** (телефон / планшет / Android TV), который открывает ChetMedia в WebView/shell.
- На TV — **leanback-совместимый** launcher + комфортный просмотр с пульта (D-pad), без переписывания всего продукта на Kotlin/Compose.
- При необходимости — **упрощённый TV UI** на стороне сайта (отдельный маршрут / флаг / subdomain), заточенный под 10-foot UI и фокус.
- Заложить **повторяемую сборку** (локально + CI) и путь к sideload / store.
- Заложить **auto-update**: CI публикует APK в GitHub Releases зеркала `chetmedia.com`, клиент умеет проверить версию → скачать → установить (sideload / PackageInstaller).

### Non-goals (сейчас)

- ❌ Полный native rewrite (свой плеер, каталог, auth на Kotlin/Swift).
- ❌ Позиционировать **PWA / «Добавить на экран»** как основной продукт вместо APK.
- ❌ iOS App Store / Apple TV в этом плане.
- ❌ Tizen / webOS как Phase 1 (только пометка на phase 2+).
- ❌ Обход DRM / «пиратский» обход политик сторов; юридическая упаковка контента — вне scope инженерии оболочки.
- ❌ Замена текущего web-стека (Next.js) на отдельное TV-приложение с другой кодовой базой.
- ❌ Хранить реальные PAT / keystore / `DISCORD_BOT_TOKEN` в этом плане или в git — только **имена** secrets.

---

## 2) Архитектура

```
┌─────────────────────────────────────┐
│  APK shell (Capacitor или custom    │
│  Android WebView + Leanback launcher│
│  для TV)                            │
│  • start URL: TV_START_URL          │
│  • UA / query / path hint для TV    │
└─────────────────┬───────────────────┘
                  │ HTTPS
                  ▼
┌─────────────────────────────────────┐
│  chetmedia.com  или  tv. / /tv      │
│  • обычный сайт (phone shell)       │
│  • optional `tv` frontend mode      │
│    (крупный UI, focus, watch-only)  │
└─────────────────────────────────────┘
```

### Решения (черновик)

| Вопрос | Предложение | Заметки |
| --- | --- | --- |
| Shell | **Capacitor** (быстрее старт) **или** тонкий custom WebView Activity | Spike Phase 0 выбирает; оба грузят URL |
| Start URL | `https://chetmedia.com` по умолчанию; override `TV_START_URL` | Dev/staging без хардкода prod-only |
| TV mode | `/tv`, `?tv=1` или subdomain | Один канал детекта в shell + на сайте |
| Auth / cookies | WebView cookie jar = как браузер | Same-site / Secure уже на сайте |
| Deep links | Опционально позже (`chetmedia://…`) | Не блокер Phase 1–2 |

### Stub folder (когда начнём код)

Предлагаемое место (не создавать в этом коммите): `apps/android-shell/` или `apps/tv-shell/` — Capacitor/`android/` + README «build with `npm run tv:build`». Документ только фиксирует имя.

---

## 3) Платформы

| Платформа | В scope? | Как |
| --- | --- | --- |
| **Android phone / tablet** | Phase 1 | APK shell, touch UI сайта |
| **Android TV / Google TV** | Phase 2 | Leanback launcher, D-pad, TV start URL / TV mode |
| **Fire TV** | Phase 2+ | Тот же APK (sideload / Amazon позже); проверить WebView/HLS на Fire OS |
| **Tizen (Samsung)** | Phase 2 **external** / later | Web app / Tizen package — **не** этот APK |
| **webOS (LG)** | Phase 2 **external** / later | Аналогично Tizen |
| iOS / tvOS | Out of scope | Отдельный план при необходимости |

---

## 4) Фазы плана

Effort: **S** ≤2–3 дня · **M** ~1–1.5 нед · **L** ~2–3 нед · **XL** >3 нед (один разработчик, без store review wait).

### Phase 0 — Research / spike

**Effort:** S–M · **Depends on:** доступ к устройству/эмулятору Android TV + тестовый HLS URL с prod/staging.

- [ ] Сравнить Capacitor vs minimal custom WebView (размер APK, WebView version, TV leanback hooks).
- [ ] Проверить **HLS в WebView** (текущий плеер / iframe providers): play, seek, fullscreen, audio focus.
- [ ] Проверить **D-pad / focus**: навигация по каталогу и плееру без мыши; где focus trap ломается.
- [ ] Зафиксировать минимальный `TV_START_URL` и нужен ли сразу TV UI mode.
- [ ] Короткий spike-отчёт (раздел Progress или issue): go/no-go по WebView игрокам.

**DoD Phase 0:** есть письменный выбор shell-стека + список блокеров HLS/D-pad; решение «нужен ли Phase 3 до TV soft-launch».

---

### Phase 1 — Android phone/tablet APK shell

**Effort:** M · **Depends on:** Phase 0 (выбор Capacitor/custom).

- [ ] Каркас проекта shell (Capacitor sync или WebView Activity).
- [ ] `TV_START_URL` / `START_URL` → `https://chetmedia.com` (конфиг сборки).
- [ ] Back button → WebView history; hardware back не убивает сессию сразу.
- [ ] Debug/release сборки локально; версия в `versionName` / `versionCode`.
- [ ] README: как собрать APK на Windows/Linux.

**DoD Phase 1:** debug APK открывает сайт, логин/каталог/watch работают на телефоне не хуже Chrome (с оговорками iframe); инструкция сборки в репо.

---

### Phase 2 — Android TV leanback shell + launcher

**Effort:** M–L · **Depends on:** Phase 1 + Phase 0 D-pad findings.

- [ ] Leanback / TV launcher intent (`LEANBACK_LAUNCHER` / banner).
- [ ] Отдельный start URL или query/path для TV (если Phase 3 ещё не готов — временно обычный сайт + known gaps).
- [ ] Banner / icon assets под TV launcher.
- [ ] Проверка на Android TV emulator + (желательно) реальном Google TV / Fire TV stick.
- [ ] Аудио/медиа session basics (не глотать remote play/pause, если WebView позволяет).

**DoD Phase 2:** APK появляется в TV launcher; D-pad доходит до карточек и плеера; известные дыры focus задокументированы или закрыты workaround’ами.

---

### Phase 3 — TV UI mode на сайте

**Effort:** L · **Depends on:** Phase 0 (нужность) · желательно параллельно с Phase 2.

Варианты детекта (выбрать один primary):

- путь `/tv` (или `/tv/...`);
- query `?tv=1`;
- subdomain `tv.chetmedia.com` (DNS/Cloudflare — ops отдельно).

- [ ] Упрощённый layout: крупные карточки, меньше chrome, один primary CTA «Смотреть».
- [ ] Focus management: `tabIndex` / roving tabindex / spatial nav; видимый focus ring.
- [ ] Watch flow: выбор эпизода + плеер без мелких hover-only контролов.
- [ ] Скрыть/упростить: треды, сложные настройки, hover menus.
- [ ] Shell передаёт hint (UA suffix или fixed path), сайт не ломает desktop/mobile.

**DoD Phase 3:** с пульта можно: открыть каталог → тайтл → эпизод → play/pause/seek на 10-foot UI; desktop/mobile без регрессий.

---

### Phase 4 — CI / automation (+ mirror-publish)

**Effort:** M · **Depends on:** Phase 1 (есть android project); доступ к secrets для зеркала Releases.

**Репозитории (оба private):**

| Роль | Repo |
| --- | --- |
| Код (monorepo, CI build) | `https://github.com/Nanda070/Cheterin-Media` |
| APK + project info (Releases mirror) | `https://github.com/Nanda070/chetmedia.com` |

APK **не обязан** жить в Releases основного monorepo: артефакты и release notes дублируются / публикуются в `Nanda070/chetmedia.com`.

- [ ] Скрипты: `npm run tv:build` (или `pnpm`/`workspace`) → gradle assemble.
- [ ] GitHub Actions **в main repo**: Ubuntu + JDK + Android SDK; matrix debug (обязательно) / release (когда ключи).
- [ ] Env: `TV_START_URL`, версия из git tag / `ANDROID_VERSION_CODE` / `ANDROID_VERSION_NAME`.
- [ ] Artifact upload в Actions: `.apk` (и позже `.aab` если Play).
- [ ] Signing: **placeholders** only в CI secrets docs — ключи не в git.
- [ ] **Mirror-publish:** после успешного release-билда — создать/обновить GitHub Release в `Nanda070/chetmedia.com` (тот же tag / semver), залить APK + release notes.
- [ ] Secret `CHETMEDIA_RELEASES_PAT` (или аналог): fine-scoped PAT / GitHub App token с `contents:write` **только** на зеркало `chetmedia.com` — описать в README/ops, **никогда не коммитить значение**.
- [ ] (Опционально) дублировать APK на сайт: `chetmedia.com/downloads/…` или CDN — см. §5a (нужно для unauthenticated end-user download при private GitHub).

**DoD Phase 4:** PR/main собирает debug APK артефакт; release pipeline умеет опубликовать signed APK + notes в Releases `chetmedia.com`; README описывает secrets **без значений**.

---

### Phase 5 — Store packaging / sideload + auto-update

**Effort:** M–L (+ календарь store review) · **Depends on:** Phase 2–3 usable; Phase 4 signing + mirror-publish path.

- [ ] Sideload: подписанный release APK + короткая инструкция (скачать → установить unknown sources / ADB).
- [ ] **Канал раздачи для end users** при private GitHub: сайт CDN / `chetmedia.com/downloads` **или** публичный update-manifest endpoint (не полагаться на «голый» `github.com/.../releases/download` без auth).
- [ ] **In-app / shell updater** (один из вариантов §5a):
  - [ ] Version check: сравнить локальный `versionCode` / semver с latest из API/manifest.
  - [ ] Prompt: «Доступно обновление X → Y» + краткие notes.
  - [ ] Download APK (HTTPS) → сохранить во внутреннее/cache storage.
  - [ ] Install: Android PackageInstaller / `ACTION_VIEW` + `REQUEST_INSTALL_PACKAGES` (Magisk-less sideload; TV: разрешить unknown sources / install from this source).
- [ ] Google Play (phone и/или TV): listing, privacy, content rating — **policy review** отдельно; Play In-App Updates — отдельная ветка, не смешивать с GitHub sideload updater.
- [ ] Amazon Appstore / Fire TV (опционально).
- [ ] Versioning policy: semver сайта ≠ `versionCode`; bump checklist; tag Releases зеркала = shell version.

**DoD Phase 5:** есть публичный sideload канал **или** store listing в review/live; пользователи (или хотя бы sideload-тестеры) получают **понятный update path** (ручной download с сайта и/или in-app prompt → install).

---

## 5) Автоматизация (план, без реализации)

### Репозитории и артефакты

| Repo | Visibility | Что хранит |
| --- | --- | --- |
| `Nanda070/Cheterin-Media` | **private** | Исходники monorepo, GitHub Actions build APK |
| `Nanda070/chetmedia.com` | **private** | GitHub Releases: APK assets + release notes + краткая project info |

**Правило:** end-user / in-app download **не** должен зависеть от unauthenticated GitHub asset URL — оба репо private, «голый» download с `github.com` для случайных пользователей **не работает**. Для публичной раздачи — зеркало на сайт/CDN или мелкий публичный endpoint (см. §5a).

### Локально

| Команда (предложение) | Назначение |
| --- | --- |
| `npm run tv:sync` | Capacitor sync / copy web assets если нужны |
| `npm run tv:build` | `./gradlew assembleDebug` (или release) |
| `npm run tv:install` | `adb install -r …apk` |

### Env / config

| Variable | Назначение |
| --- | --- |
| `TV_START_URL` | Стартовый HTTPS URL (prod / staging / `/tv`) |
| `ANDROID_VERSION_NAME` | строка версии (semver) |
| `ANDROID_VERSION_CODE` | integer для сторов / сравнения updater’ом |
| Signing secrets (CI only) | keystore path/pass/alias — **не коммитить** |
| `CHETMEDIA_RELEASES_PAT` (CI only) | PAT / App token с `contents:write` на `Nanda070/chetmedia.com` — **secret, не в док и не в git** |
| (опц.) `UPDATE_MANIFEST_URL` | URL публичного JSON manifest на chetmedia.com |

### CI (sketch)

```yaml
# .github/workflows/android-tv-shell.yml (будущее) — в Cheterin-Media
# on: push tags: v*  /  workflow_dispatch
# jobs:
#   build:
#     - setup-java 17, android-sdk
#     - npm ci && npm run tv:build   # → signed release APK
#     - upload-artifact: *-release.apk
#   publish-mirror:
#     needs: build
#     # gh release create|upload на Nanda070/chetmedia.com
#     # env: GH_TOKEN=${{ secrets.CHETMEDIA_RELEASES_PAT }}
#     # assets: APK + NOTES.md (тот же tag / semver)
#   # опционально: rsync/curl APK → prod downloads path / CDN
```

Debug job на PR/main — отдельно (только artifact upload, без зеркала). Release job — когда появятся signing + `CHETMEDIA_RELEASES_PAT`. Matrix phone vs `leanback` productFlavor — опционально.

### Mirror-publish (Phase 4)

1. Tag / bump `versionCode` + `versionName` в shell.
2. CI в **main** собирает signed APK.
3. CI создаёт Release в **`chetmedia.com`** с тем же tag; кладёт APK + notes.
4. (Рекомендуется для end users) копирует APK на `https://chetmedia.com/downloads/…` или отдаёт через публичный API/static JSON.
5. Updater / сайт читает **зеркало или site endpoint**, не private GitHub API без токена.

### Версионирование

- `versionCode` монотонно растёт с каждым store/sideload билдом (источник истины для in-app compare).
- `versionName` = semver, совпадает с git tag / Release tag зеркала.
- Changelog пользователя — Devblog / what’s-new на сайте; shell notes в GitHub Release — кратко «что в APK».

---

## 5a) Auto-update (private repos → раздача)

Оба репозитория **private**. План обязан закрыть вопрос: *откуда клиент скачивает APK без учётки GitHub у конечного пользователя?*

### Стратегии (выбрать primary на Phase 5 spike)

| Вариант | Как | Кому подходит | Минусы |
| --- | --- | --- | --- |
| **A. Site/CDN mirror** (рекомендуемый для публичного sideload) | CI кладёт APK в `chetmedia.com/downloads/…` (или CDN); публичный `GET /api/android/update` или static `update.json` с `versionCode`, `versionName`, `apkUrl`, `sha256`, notes | Все sideload-пользователи | Нужен ops path на прод (nginx/static + HTTPS) |
| **B. GitHub Releases API + токен в приложении** | Shell хранит fine-scoped token / читает через backend proxy; качает asset с private Release | Только **внутренние / доверенные** тестеры | Токен в APK = утечка; не для широкой публики |
| **C. Authenticated updater через chetmedia.com** | Пользователь уже залогинен на сайте; API отдаёт signed short-lived download URL на APK | Зарегистрированные юзеры | Сложнее; TV login UX |

**Вердикт плана (черновик):** primary = **A** (site manifest + CDN/downloads); **B** допустим только для closed tester builds; **C** — опционально позже. Plain unauthenticated GitHub download — **out**.

### Version check flow (in-app / shell)

```
App start / periodic (idle)
    │
    ▼
GET update manifest (A: chetmedia.com JSON)
    │  fields: versionCode, versionName, apkUrl, sha256?, notes?
    ▼
Compare remote.versionCode > local.versionCode
    │  (или semver compare как secondary)
    ▼
Prompt: «Обновить до {versionName}?» + notes
    │  [Позже] / [Обновить]
    ▼
Download apkUrl → verify sha256 (если есть)
    ▼
PackageInstaller / Intent install
    │  REQUEST_INSTALL_PACKAGES; на TV — «установка из этого источника»
    ▼
User confirms system install dialog → new version
```

- Без Magisk / root: стандартный sideload installer Android.
- Play-билды: не вызывать этот updater (конфликт с Play policy) — feature-flag / productFlavor `sideload` vs `play`.
- Ошибки сети / 404 / hash mismatch → понятное сообщение, без silent fail loop.

### Checklist (Phase 4–5, дубль для трекинга)

- [ ] CI mirror-publish APK + notes → `Nanda070/chetmedia.com` Releases (`CHETMEDIA_RELEASES_PAT`).
- [ ] Публичный канал APK (downloads/CDN **или** auth API) — не raw private GitHub.
- [ ] Update manifest (`versionCode` / semver / `apkUrl` / notes).
- [ ] Shell: check → prompt → download → PackageInstaller.
- [ ] Документация sideload + TV «unknown sources»; Play flavor без GitHub updater.

---

## 6) Риски

| Риск | Почему больно | Митигация |
| --- | --- | --- |
| **Iframe players** | Многие провайдеры в iframe; WebView ≠ Chrome; жесты/fullscreen ломаются | Spike Phase 0; fallback UI; ограничить TV mode на рабочие источники |
| **HLS** | MSE/HLS.js в старых WebView; CORS/proxy уже на сайте | Требовать актуальный System WebView; тестировать proxy path |
| **Focus trap** | Модалки, дропдауны, custom overlays ловят D-pad | Phase 3: меньше модалок; явный focus restore |
| **Store policies / copyright** | Стриминг чужого контента; UGC/DMCA; TV store строже | Sideload first; legal/ops review до Play/Amazon; честный listing |
| **Клавиатура / IME** | Поиск и логин с пульта мучительны | Крупные поля; опционально QR/login-on-phone later |
| **WebView updates** | OEM/Fire OS отстают | Min SDK + document supported devices |
| **Cookies / logout** | Очистка данных приложения ≠ «выйти на сайте» | Документировать; кнопка logout в TV UI |
| **Deep links / App Links** | Позже конфликт с браузером | Отложить до стабильного shell |
| **Private GitHub + auto-update** | Оба repo private → unauthenticated Releases download 404/401 для юзеров | Primary: site/CDN + public manifest (§5a A); не класть PAT в APK для публики |
| **PAT / mirror token leak** | `CHETMEDIA_RELEASES_PAT` в логах/форках | CI secrets only; fine scope `contents:write` на зеркало; rotate при утечке |
| **Updater vs Play policy** | Sideload updater в Play-билде = reject | ProductFlavor / flag: GitHub updater только sideload |

---

## 7) Оценки сроков

Один знакомый с Android + web разработчик; без ожидания store review:

| Phase | Диапазон | Комментарий |
| --- | --- | --- |
| 0 Spike | **3–7 дней** | Зависит от устройств и iframe-сюрпризов |
| 1 Phone shell | **1–2 недели** | После выбора стека |
| 2 TV leanback | **1–2 недели** | Параллельно с началом Phase 3 |
| 3 TV UI mode | **2–4 недели** | Самый большой кусок продукта |
| 4 CI + mirror | **3–7 дней** | После стабильного gradle; +1–2 дня на Releases mirror |
| 5 Sideload / store / updater | **1–2 недели** engineering + **недели** review | Sideload + site manifest раньше store; in-app updater ~+3–5 дней |

**Сквозной MVP (shell + usable TV watch, sideload):** примерно **6–10 недель** calendar time при фокусе; store live — плюс неопределённость review/policy.

---

## 8) Критерии готовности (сводка)

| Phase | Definition of Done (кратко) |
| --- | --- |
| **0** | Выбор стека + отчёт HLS/D-pad; список блокеров |
| **1** | Phone debug APK → сайт usable; README сборки |
| **2** | TV launcher + D-pad до плеера; gaps записаны |
| **3** | 10-foot flow каталог→watch; нет регресса desktop/mobile |
| **4** | CI собирает APK; mirror-publish в `chetmedia.com` Releases; secrets только placeholders |
| **5** | Sideload канал (сайт/CDN) **или** store; in-app check→download→install **или** явная ручная инструкция |

Общий «продукт готов к мягкому запуску TV»: Phase **2 + 3** DoD зелёные, Phase **5** хотя бы sideload + понятный update path (сайт download и/или updater).

---

## 9) Progress (tracking)

Дублирует таблицу в начале — отмечать здесь по ходу работ:

- [ ] **P0** Research / spike (WebView HLS, D-pad, выбор Capacitor vs custom)
- [ ] **P1** Android phone/tablet APK shell + README
- [ ] **P2** Android TV leanback shell + launcher intent
- [ ] **P3** TV UI mode на сайте (`/tv` | `?tv=1` | subdomain)
- [ ] **P4** CI: `tv:build`, versioning, artifact upload, signing placeholders
- [ ] **P4b** Mirror-publish: CI → GitHub Releases `Nanda070/chetmedia.com` (+ опц. site `/downloads`)
- [ ] **P5** Sideload distribution (+ опционально Play / Amazon)
- [ ] **P5b** Auto-update: public manifest / CDN → version check → prompt → download → PackageInstaller

### Зависимости (граф)

```
P0 ──► P1 ──► P2 ──► P5 ──► P5b
         │      ▲      ▲
         │      │      │
         └──► P3       │
         └──► P4 ──► P4b ──┘
              (mirror нужен до публичного updater)
```

Tizen / webOS — **отдельная ветка** после Android TV MVP, не блокирует P0–P5.

---

## Summary verdict

Делаем **тонкий APK shell + опциональный TV mode сайта**, не native rewrite и не PWA-as-product. APK и release notes живут в **Releases зеркала** `Nanda070/chetmedia.com`; CI в main собирает и публикует туда. Из‑за **private** репо end-user download идёт через **сайт/CDN + update manifest** (не голый GitHub). Критический путь: **spike HLS/D-pad → phone shell → TV launcher → TV UI → CI + mirror → sideload + auto-update**. Сторы и non-Android TV OS — после доказанного sideload MVP.
