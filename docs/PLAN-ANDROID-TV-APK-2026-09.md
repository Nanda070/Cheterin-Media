# ChetMedia — план: WebView/shell APK + Smart/Android TV

> ## Agent-doable work — FORMALLY COMPLETE (2026-09-27)
>
> Phase **0–5** MVP + code residuals — **DONE**. First public signed Release [`shell-v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0); unified Latest **[`v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/v0.2.0)** (APK + Windows). Phase **4c** README зеркала — **DONE**.  
> **User-only residuals (SKIP / not agent):** on-device phone/TV QA (HLS/D-pad); Play / Amazon store listings; TV DNS / subdomain `tv.chetmedia.com`; optional site `/downloads` CDN mirror.  
> **No push/deploy** from this close — ship only on explicit user ask.
>
> Devblog: TV/shell waves in `entries.ts` + `whats-new.ts`. Working draft deleted (lifecycle complete).  
> **Spike report:** `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`.

**Date:** 2026-09-23 (progress updated 2026-09-27)  
**Scope:** Android / Google TV / Fire TV через **APK-оболочку** (custom WebView — см. Phase 0), которая грузит сайт ChetMedia; опциональный TV frontend-mode; **auto-update** через **публичные** GitHub Releases зеркала `chetmedia.com` (first-class) и опционально site/CDN.  
**Constraints:** не полный native rewrite; не продавать PWA как основной продукт; без секретов в репо; store/policy — осознанный риск.  
**This document:** plan + progress. Реализация — локальные коммиты по фазам; **no push/deploy** без явной команды.  
**Related:** Desktop shell + Discord Rich Presence + общая страница скачиваний — `docs/PLAN-DESKTOP-DISCORD-RPC-DOWNLOADS-2026-09.md` (Windows/mac + site `/downloads`; тот же Releases home `chetmedia.com`).

---

## Прогресс

- **2026-09-27 — Formal close (agent-doable):** Phases 0–5 + code residuals **DONE**. User-only leftovers marked **SKIP / user** below (on-device QA, Play/Amazon, TV DNS/subdomain, optional CDN downloads). Devblog draft removed after massive sync. Local commits only; no push/deploy.
- **2026-09-27 — PAT rotation docs:** `apps/android-shell/README.md` § Optional rotate `CHETMEDIA_RELEASES_PAT` (fine-scoped `contents:write` only on `chetmedia.com`; no token rotate in-chat).

| Phase | Item | Status |
| --- | --- | --- |
| 0 | Research / spike (WebView HLS, D-pad) | **DONE** (2026-09-27) — `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`; **SKIP / user:** on-device verify |
| 1 | Android phone/tablet APK shell | **DONE** каркас (2026-09-27) — `apps/android-shell`, `assembleDebug` OK; **SKIP / user:** on-device QA |
| 2 | Android TV leanback shell + launcher | **DONE** каркас (2026-09-27) — LEANBACK_LAUNCHER + banner + `TV_START_URL`; **SKIP / user:** on-device TV QA |
| 3 | TV UI mode на сайте (`/tv` / `?tv=1` / subdomain) | **DONE** MVP + residuals (2026-09-27) — search/login IME, HLS-prefer, richer dock; **SKIP / user:** on-device QA, TV DNS/subdomain |
| 4 | CI / automation (build APK, signing, **mirror-publish → chetmedia.com Releases**) | **DONE** (2026-09-27) — secrets set; tag `shell-v0.2.0`; [Release + APK](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0) |
| 4c | Refresh & improve README on public mirror `Nanda070/chetmedia.com` | **DONE** (2026-09-23) — README updated via `gh` |
| 5 | Sideload / store + **in-app auto-update** (version check → download → install) | **DONE** MVP (2026-09-27) — README sideload + Releases updater; first APK live; **SKIP / user:** Play/Amazon |

*(Отметки обновлять по мере локальных коммитов / ship.)*  
**2026-09-27 — Devblog:** MVP TV + shell + residuals polish **synced** в `entries.ts` / `whats-new.ts`; working draft **deleted** (formal plan close).  
**2026-09-27 — Phase 3 residuals (local):** `/tv/search` + `/tv/login` (крупные поля), `preferNativeSources` на TV watch, dock с прогрессом + iframe-подсказкой, smokes (`check:tv-links`, `check:watch-source-pick`, e2e `/tv`, semver CI step). On-device / TV DNS — **SKIP / user**.

### User-only residuals (SKIP)

| Item | Owner |
| --- | --- |
| On-device phone + Android TV QA (HLS play/seek, D-pad, launcher) | **SKIP / user** |
| Google Play / Amazon Appstore listings | **SKIP / user** |
| TV DNS / subdomain `tv.chetmedia.com` | **SKIP / user** |
| Optional `chetmedia.com/downloads` CDN mirror of APK | **SKIP / user** (Releases already primary); full downloads page (APK + desktop) tracked in `docs/PLAN-DESKTOP-DISCORD-RPC-DOWNLOADS-2026-09.md` Phase 5 |

---

## Оглавление

| Раздел | Содержание |
| --- | --- |
| **1)** Цель и non-goals | Что делаем / что сознательно не делаем |
| **2)** Архитектура | APK shell → URL; опциональный TV mode |
| **3)** Платформы | Android TV / Google TV / Fire TV; Tizen/webOS = phase 2 |
| **4)** Фазы 0–5 | Чекбоксы, effort, зависимости, DoD (вкл. **4c** README зеркала) |
| **5)** Автоматизация | Скрипты, CI, mirror Releases, env, артефакты |
| **5a)** Auto-update | Public mirror Releases (+ опц. site/CDN); version check flow |
| **6)** Риски | Players, HLS, focus, stores, keyboard, dual-repo / Releases |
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
- Заложить **auto-update**: CI публикует APK в **публичные** GitHub Releases зеркала `chetmedia.com`; клиент умеет проверить версию → скачать (Releases и/или опц. site/CDN) → установить (sideload / PackageInstaller).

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

### Решения (Phase 0 — зафиксировано 2026-09-27)

| Вопрос | Решение | Заметки |
| --- | --- | --- |
| Shell | **Minimal custom WebView (Kotlin)** — не Capacitor | Remote URL only; leanback/updater проще без Cap runtime. См. spike. |
| Start URL | Phone: `https://chetmedia.com`; TV: `https://chetmedia.com/tv` | Override `START_URL` / `TV_START_URL` в сборке |
| TV mode | Path **`/tv` primary**; `?tv=1` debug; subdomain later | Phase 3 обязателен до TV soft-launch |
| Auth / cookies | WebView cookie jar = как браузер | Same-site / Secure уже на сайте |
| Deep links | Опционально позже (`chetmedia://…`) | Не блокер Phase 1–2 |
| UA hint | `ChetMediaTVShell/<versionCode>` | Сайт может детектить позже |

### Stub folder (Phase 1 — создан)

`apps/android-shell/` — Kotlin WebView Activity + Gradle wrapper + README; root scripts `npm run tv:build` / `tv:install`.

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

- [x] Сравнить Capacitor vs minimal custom WebView (размер APK, WebView version, TV leanback hooks). → **custom WebView**
- [x] Проверить **HLS в WebView** (код-анализ + ожидания): hls.js path = условный GO; iframe = known gap. On-device residual → Phase 1/2.
- [x] Проверить **D-pad / focus** (код-анализ): нет spatial nav → NO-GO TV soft-launch без Phase 3.
- [x] Зафиксировать минимальный `TV_START_URL` (`/tv`) и нужен ли сразу TV UI mode → **да, Phase 3 обязателен**.
- [x] Spike-отчёт: `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`.

**DoD Phase 0:** есть письменный выбор shell-стека + список блокеров HLS/D-pad; решение «нужен ли Phase 3 до TV soft-launch». ✅ **DONE** 2026-09-27 (residual: on-device HLS/D-pad smoke при появлении AVD/устройства).

---

### Phase 1 — Android phone/tablet APK shell

**Effort:** M · **Depends on:** Phase 0 (выбор Capacitor/custom).

- [x] Каркас проекта shell (`apps/android-shell` — Kotlin WebView Activity).
- [x] `START_URL` → `https://chetmedia.com` (Gradle `-PSTART_URL` / env / `local.properties`).
- [x] Back button → WebView history; hardware back не убивает сессию сразу.
- [x] Debug сборка локально (`assembleDebug`); `versionName` `0.1.0` / `versionCode` `1`.
- [x] README: как собрать APK на Windows/Linux (`apps/android-shell/README.md`); root `npm run tv:build`.
- [ ] Residual: on-device QA (логин / каталог / watch) — нужен телефон или эмулятор.

**DoD Phase 1:** debug APK открывает сайт, логин/каталог/watch работают на телефоне не хуже Chrome (с оговорками iframe); инструкция сборки в репо.  
✅ Каркас + debug APK + README — **DONE** 2026-09-27; on-device smoke — residual.

---

### Phase 2 — Android TV leanback shell + launcher

**Effort:** M–L · **Depends on:** Phase 1 + Phase 0 D-pad findings.

- [x] Leanback / TV launcher intent (`LEANBACK_LAUNCHER` / banner) — single APK; leanback/touchscreen `required=false`.
- [x] Отдельный start URL для TV: `TV_START_URL` default `https://chetmedia.com/tv` (runtime UI mode / `FEATURE_LEANBACK`); override `-PTV_START_URL` / env. Until Phase 3, `/tv` may 404 — documented; fallback override to home OK.
- [x] Banner / icon assets под TV launcher (`res/drawable/tv_banner.xml` + existing launcher icon).
- [ ] Residual: проверка на Android TV emulator + (желательно) реальном Google TV / Fire TV stick — нет AVD/устройства на машине сборки.
- [x] Аудио/медиа basics: audio focus + media transport keys forwarded to WebView (не глотает remote play/pause); full MediaSession — later if needed.
- [x] Known D-pad / focus gaps documented in `apps/android-shell/README.md` (Phase 3 required for soft-launch).

**DoD Phase 2:** APK появляется в TV launcher; D-pad доходит до карточек и плеера; известные дыры focus задокументированы или закрыты workaround’ами.  
✅ Launcher wiring + TV URL + banner + media-key pass-through + gaps doc — **DONE** 2026-09-27 (`assembleDebug` OK); on-device launcher/D-pad smoke — residual until AVD/device.

---

### Phase 3 — TV UI mode на сайте

**Effort:** L · **Depends on:** Phase 0 (нужность) · желательно параллельно с Phase 2.

Варианты детекта (выбрать один primary):

- путь `/tv` (или `/tv/...`);
- query `?tv=1`;
- subdomain `tv.chetmedia.com` (DNS/Cloudflare — ops отдельно).

- [x] Упрощённый layout: крупные карточки, меньше chrome, один primary CTA «Смотреть».
- [x] Focus management: `tabIndex` / roving tabindex / spatial nav; видимый focus ring.
- [x] Watch flow: выбор эпизода + плеер без мелких hover-only контролов (dock Play/Pause/±10s).
- [x] Скрыть/упростить: треды, сложные настройки, hover menus (TV shell без SiteHeader/footer/tabbar).
- [x] Shell передаёт hint (fixed path `/tv`; `?tv=1` → redirect; UA `ChetMediaTVShell/` детектится) — desktop/mobile без регрессий.
- [ ] **SKIP / user:** on-device D-pad smoke; TV DNS / subdomain later. **Code residuals DONE:** TV search/login IME; prefer HLS vs iframe (`preferNativeSources`); richer dock chrome.

**DoD Phase 3:** с пульта можно: открыть каталог → тайтл → эпизод → play/pause/seek на 10-foot UI; desktop/mobile без регрессий.  
✅ MVP **DONE** 2026-09-27 (`/tv`, `/tv/[slug]`, `/tv/[slug]/[episode]`, spatial grid, player dock); on-device residual.

---

### Phase 4 — CI / automation (+ mirror-publish)

**Effort:** M · **Depends on:** Phase 1 (есть android project); доступ к secrets для зеркала Releases.

**Репозитории (dual-repo по роли):**

| Роль | Repo |
| --- | --- |
| Build / CI (APK assemble) | `https://github.com/Nanda070/Cheterin-Media` |
| APK + project info (Releases home) | `https://github.com/Nanda070/chetmedia.com` |

APK и release notes публикуются в **`Nanda070/chetmedia.com` Releases**. Unauthenticated `releases/download` **работает** для end users.

- [x] Скрипты: `npm run tv:build` / `tv:build:release` / `tv:publish-mirror` → gradle assemble + mirror helper.
- [x] GitHub Actions **в main repo**: `.github/workflows/android-tv-shell.yml` — Ubuntu + JDK 17 + Android SDK; debug on PR/push; release on tags / dispatch.
- [x] Env: `TV_START_URL` / `START_URL`; версия из git tag / `ANDROID_VERSION_CODE` / `ANDROID_VERSION_NAME`.
- [x] Artifact upload в Actions: debug + release `.apk`.
- [x] Signing: env/secrets placeholders in README + `decode-keystore.sh` — ключи не в git.
- [x] **Mirror-publish:** release job → `publish-mirror-release.mjs` → GitHub Release в `Nanda070/chetmedia.com` (тот же tag), APK + notes from `RELEASE-NOTES.template.md`.
- [x] Secret `CHETMEDIA_RELEASES_PAT` (или аналог): documented by **name** in README — fine-scoped `contents:write` только на зеркало; **никогда не коммитить значение**.
- [ ] (Опционально / recommended UX) дублировать APK на сайт: `chetmedia.com/downloads/…` или CDN — см. §5a; **не** обязателен, т.к. public Releases уже дают unauthenticated download. Residual until Phase 5 UX if desired.
- [x] **Residual blocker (ops):** 5 Actions secrets + tag `shell-v0.2.0` — **DONE** 2026-09-27; signed APK mirrored to [`Nanda070/chetmedia.com` Releases](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0) (`app-release.apk`). Secret **values** never in git; names only in README.

**DoD Phase 4:** PR/main собирает debug APK артефакт; release pipeline умеет опубликовать signed APK + notes в Releases `chetmedia.com`; README описывает secrets **без значений**.  
✅ **DONE** 2026-09-27 (code path + first live signed Release `shell-v0.2.0`).

---

### Phase 4c — Актуализация и улучшение README зеркала `chetmedia.com`

**Effort:** S · **Depends on:** dual-repo layout (уже зафиксирован); можно делать **до** Phase 4 CI — README зеркала самодостаточен для visitors / sideload. **Разрешено во время общей паузы** (docs-only, без shell-кода).

**Repo:** [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) — публичный home для APK Releases + project info. Не документировать privacy/source-split других репо (см. `.cursor/rules/no-private-source-docs.mdc`).

**План only в этом репо:** правки README делаются в **другом** репозитории (`chetmedia.com`); здесь только чеклист и прогресс. Если `gh` нет доступа — черновик в `docs/chetmedia-com-README-DRAFT.md`, Phase 4c остаётся ☐.

- [x] **Обновить README** на `Nanda070/chetmedia.com` (актуализация + ясная структура для end users и sideload). *(2026-09-23 via `gh` API; scrub private-source wording 2026-09-23)*
- [x] Сохранить существующий product blurb (каталог / плеер / кабинет / Watch Party) — не сносить в «пустой APK-only» landing.
- [x] Добавить блок **Releases / APK** (placeholder OK, пока нет билда): ссылка на [Releases](https://github.com/Nanda070/chetmedia.com/releases), «APK скоро / sideload через Latest».
- [x] Описать репо как **публичный APK / project home** — без упоминаний private monorepo / «код не зеркалится».
- [x] Ссылка на сайт [https://chetmedia.com](https://chetmedia.com) + Discord community.

**README должен покрывать:**

| Тема | Содержание |
| --- | --- |
| Что такое ChetMedia | Кратко: аниме-каталог / стриминг Cheterin Group |
| Сайт | Ссылка на [https://chetmedia.com](https://chetmedia.com) |
| Как получить APK | GitHub **Releases** этого репо (`releases/download` / Latest); placeholder, если артефакта ещё нет |
| Auto-update | Заметка: shell умеет (или будет уметь) проверять версию → скачать → установить; ручной путь через Releases тоже ок |
| Android TV / sideload | Установка на телефон / TV; unknown sources / «установка из этого источника»; ADB при необходимости |
| Disclaimers | Sideload / store policy; не класть секреты; честные ограничения WebView/shell |
| Contribute / issues | Discord / Issues по продукту — без privacy/source-split таблиц |

**DoD Phase 4c:** README зеркала читается как landing для sideload-пользователя; ссылки на сайт и Releases рабочие; без рекламы private source / «не зеркалится».

---

### Phase 5 — Store packaging / sideload + auto-update

**Effort:** M–L (+ календарь store review) · **Depends on:** Phase 2–3 usable; Phase 4 signing + mirror-publish path.

- [x] Sideload: короткая инструкция (скачать → установить unknown sources / ADB) — **DONE** 2026-09-27 в `apps/android-shell/README.md` (раздел **Sideload**); подписанный release APK — [`shell-v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0).
- [x] **Канал раздачи для end users (first-class):** публичные GitHub Releases `Nanda070/chetmedia.com` (`releases/download` без auth) — задокументирован как primary download URL; опц. сайт CDN / `chetmedia.com/downloads` — later. Первый файл — **live** 2026-09-27.
- [x] **In-app / shell updater** (вариант §5a A — public Releases API):
  - [x] Version check: локальный `versionCode` / semver vs latest Releases API (`UPDATE_RELEASES_API`).
  - [x] Prompt: «Доступно обновление» + текущая → новая versionName.
  - [x] Download APK (HTTPS) → cache `updates/`.
  - [x] Install: `ACTION_VIEW` + FileProvider + `REQUEST_INSTALL_PACKAGES` (unknown sources on O+).
- [ ] **SKIP / user:** Google Play (phone и/или TV): listing, privacy, content rating — **policy review** отдельно; Play In-App Updates — отдельная ветка; set `ENABLE_SIDELOAD_UPDATER=false` for Play flavor.
- [ ] **SKIP / user:** Amazon Appstore / Fire TV (опционально).
- [x] Versioning policy (docs): `versionCode` in release notes (`versionCode: N`); `versionName` = tag / semver; bump via CI inputs.

**DoD Phase 5:** есть публичный sideload канал (минимум: Releases `chetmedia.com`) **или** store listing в review/live; пользователи (или хотя бы sideload-тестеры) получают **понятный update path** (ручной download с Releases/сайта и/или in-app prompt → install).  
✅ Sideload docs + in-app updater path — **DONE** 2026-09-27; first live APK [`shell-v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0).

---

## 5) Автоматизация (реализовано Phase 4)

### Репозитории и артефакты

| Repo | Роль |
| --- | --- |
| Build repo (this tree) | GitHub Actions собирает APK (`.github/workflows/android-tv-shell.yml`) |
| `Nanda070/chetmedia.com` | GitHub Releases: APK assets + release notes + project info (+ **README** — см. Phase **4c**) |

**Правило:** end-user / in-app download **может** идти напрямую с unauthenticated GitHub Releases URL `chetmedia.com` — «голый» `releases/download` для случайных пользователей **работает**. Site/CDN / свой `update.json` — **опционально / recommended** для nicer UX (branding, контроль CDN, меньше зависимость от github.com), но **не** единственный путь.

### Локально

| Команда | Назначение |
| --- | --- |
| `npm run tv:build` | `assembleDebug` |
| `npm run tv:build:release` | `assembleRelease` (needs signing env) |
| `npm run tv:install` | `adb installDebug` |
| `npm run tv:publish-mirror -- --apk … --tag vX.Y.Z` | Upload APK to `chetmedia.com` Releases |

### Env / config

| Variable | Назначение |
| --- | --- |
| `TV_START_URL` / `START_URL` | Стартовые HTTPS URL |
| `ANDROID_VERSION_NAME` | строка версии (semver) |
| `ANDROID_VERSION_CODE` | integer для сторов / сравнения updater’ом |
| `ANDROID_KEYSTORE_PATH` + pass/alias (CI: `ANDROID_KEYSTORE_BASE64` + passwords) | Release signing — **не коммитить** |
| `CHETMEDIA_RELEASES_PAT` (CI only) | PAT / App token с `contents:write` на `Nanda070/chetmedia.com` — **secret name only in README** |
| (опц.) `UPDATE_MANIFEST_URL` | URL публичного JSON manifest на chetmedia.com (Phase 5) |

### CI (landed)

Workflow: `.github/workflows/android-tv-shell.yml`

- **Debug:** PR / push (paths under `apps/android-shell`) / dispatch → `assembleDebug` → artifact `chetmedia-shell-debug`.
- **Release:** tags `shell-v*` / `v[0-9]*` or dispatch with `build_release` → decode keystore → `assembleRelease` → artifact; on tag (or dispatch `publish_mirror`) → `publish-mirror-release.mjs` → unified **`v{semver}`** on `Nanda070/chetmedia.com` (same Release as Windows installers; primary Latest [`v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/v0.2.0)).
- Secrets required for release/mirror — see `apps/android-shell/README.md` (names only).

### Mirror-publish (Phase 4)

1. Tag / bump `versionCode` + `versionName` (CI inputs or tag `v0.x.y` / `shell-v0.x.y`).
2. CI собирает signed APK.
3. CI создаёт/обновляет Release в `chetmedia.com` с тем же tag; кладёт APK + notes.
4. (Опционально / recommended UX) копирует APK на `https://chetmedia.com/downloads/…` — later.
5. Updater (Phase 5) читает **latest Release** `chetmedia.com` — без токена у end user.

### Версионирование

- `versionCode` монотонно растёт с каждым store/sideload билдом (источник истины для in-app compare).
- `versionName` = semver, совпадает с git tag / Release tag зеркала.
- Changelog пользователя — Devblog / what’s-new на сайте; shell notes в GitHub Release — кратко «что в APK».

---

## 5a) Auto-update (public mirror Releases → клиент)

Unauthenticated download APK с GitHub Releases `chetmedia.com` — **viable first-class path** для end users. Site/CDN остаётся optional/recommended для nicer UX.

### Стратегии (выбрать primary на Phase 5 spike)

| Вариант | Как | Кому подходит | Минусы |
| --- | --- | --- | --- |
| **A. Public GitHub Releases** (first-class) | CI публикует APK в `Nanda070/chetmedia.com` Releases; shell / инструкция качает `…/releases/download/…` или latest via public Releases API; опц. `update.json` на сайте только как convenience wrapper | Все sideload-пользователи | Зависимость от github.com CDN; UX «скачай с GitHub» менее брендирован |
| **B. Site/CDN mirror** (optional / recommended UX) | CI дополнительно кладёт APK в `chetmedia.com/downloads/…` (или CDN); публичный `GET /api/android/update` или static `update.json` с `versionCode`, `versionName`, `apkUrl`, `sha256`, notes | Все sideload-пользователи; nicer branding | Нужен ops path на прод (nginx/static + HTTPS) |
| **C. Authenticated updater через chetmedia.com** | Пользователь уже залогинен на сайте; API отдаёт signed short-lived download URL на APK | Зарегистрированные юзеры | Сложнее; TV login UX |

**Вердикт плана (черновик):** primary = **A** (Releases на `chetmedia.com`); **B** — optional/recommended для nicer UX и своего CDN; **C** — опционально позже. Токен в APK для чтения Releases **не нужен**. End-user download целится в `chetmedia.com` Releases (и опц. сайт/CDN).

### Version check flow (in-app / shell)

```
App start / periodic (idle)
    │
    ▼
GET update source (A: GitHub Releases API / latest asset URL
                   или B: chetmedia.com JSON)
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

- [x] CI mirror-publish APK + notes → `Nanda070/chetmedia.com` Releases (workflow + script; PAT secret name documented).
- [x] Публичный канал APK: **Releases зеркала** (first-class) — `shell-v0.2.0` + `app-release.apk` live 2026-09-27; опц. downloads/CDN later.
- [x] README зеркала актуален (Phase **4c**): продукт, сайт, Releases, auto-update, TV/sideload, disclaimers — без private-source wording. *(2026-09-23)*
- [x] Update source (`versionCode` / semver / `apkUrl`) — public Releases API (`UPDATE_RELEASES_API`); optional site manifest later.
- [x] Shell: check → prompt → download → `ACTION_VIEW` / FileProvider install (`UpdateChecker` / `ApkInstaller`).
- [x] Документация sideload + TV «unknown sources» / «установка из этого источника» — **DONE** 2026-09-27 (`apps/android-shell/README.md` § Sideload); Play flavor: `ENABLE_SIDELOAD_UPDATER=false`.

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
| **Wrong download target** | End user или updater смотрит не туда / тащит CI artifacts вместо Releases | Primary updater: `chetmedia.com` Releases (§5a A); site/CDN optional; не класть PAT в APK |
| **PAT / mirror token leak** | `CHETMEDIA_RELEASES_PAT` в логах/форках (write в public mirror) | CI secrets only; fine scope `contents:write` на зеркало; rotate при утечке — steps in `apps/android-shell/README.md` § Optional rotate |
| **Updater vs Play policy** | Sideload updater в Play-билде = reject | ProductFlavor / flag: GitHub updater только sideload |
| **Public APK mirror exposure** | Любой может скачать/зеркалить APK; project info на open repo | Ожидаемо для sideload; не класть секреты/keystore в `chetmedia.com`; только APK + notes + публичная info |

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
| 5 Sideload / store / updater | **1–2 недели** engineering + **недели** review | Sideload + public Releases раньше store; site/CDN optional; in-app updater ~+3–5 дней |

**Сквозной MVP (shell + usable TV watch, sideload):** примерно **6–10 недель** calendar time при фокусе; store live — плюс неопределённость review/policy.

---

## 8) Критерии готовности (сводка)

| Phase | Definition of Done (кратко) |
| --- | --- |
| **0** | Выбор стека (**custom WebView**) + отчёт HLS/D-pad; Phase 3 обязателен до TV soft-launch — **DONE** 2026-09-27 (`SPIKE-ANDROID-TV-SHELL-2026-09.md`) |
| **1** | Phone debug APK → сайт usable; README сборки — каркас **DONE** 2026-09-27; on-device residual |
| **2** | TV launcher + D-pad wiring; gaps записаны — каркас **DONE** 2026-09-27; on-device residual |
| **3** | 10-foot flow каталог→watch; нет регресса desktop/mobile — MVP **DONE** 2026-09-27; on-device residual |
| **4** | CI собирает APK; mirror-publish в `chetmedia.com` Releases; first live signed Release `shell-v0.2.0` — **DONE** 2026-09-27 |
| **4c** | README зеркала `chetmedia.com` актуален: сайт, Releases APK, TV/sideload, auto-update note, disclaimers (без private-source) — **DONE** 2026-09-23 |
| **5** | Sideload канал (public Releases `chetmedia.com`, опц. сайт/CDN) **или** store; in-app check→download→install **или** явная ручная инструкция — **DONE** MVP 2026-09-27 (docs + updater + first APK; Play/Amazon residual) |

Общий «продукт готов к мягкому запуску TV»: Phase **2 + 3** DoD зелёные, Phase **5** хотя бы sideload + понятный update path (Releases download и/или сайт и/или updater).

---

## 9) Progress (tracking)

Дублирует таблицу в начале — отмечать здесь по ходу работ:

- [x] **P0** Research / spike (WebView HLS, D-pad, выбор **custom WebView**) — DONE 2026-09-27; report `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md`; residual on-device verify
- [x] **P1** Android phone/tablet APK shell + README — DONE каркас 2026-09-27 (`apps/android-shell`, `npm run tv:build`); residual on-device QA
- [x] **P2** Android TV leanback shell + launcher intent — DONE каркас 2026-09-27 (`LEANBACK_LAUNCHER`, banner, `TV_START_URL`, media keys); residual on-device TV QA
- [x] **P3** TV UI mode на сайте (`/tv` + `?tv=1` redirect) — DONE MVP 2026-09-27; residual on-device / search / iframe
- [x] **P4** CI: `tv:build` / release, versioning, artifact upload, signing placeholders — **DONE** 2026-09-27
- [x] **P4 residual blocker:** 5 Actions secrets + tag `shell-v0.2.0` → first signed APK on [`chetmedia.com` Releases](https://github.com/Nanda070/chetmedia.com/releases/tag/shell-v0.2.0) — **DONE** 2026-09-27
- [x] **P4b** Mirror-publish: CI → GitHub Releases `Nanda070/chetmedia.com` (script + workflow; опц. site `/downloads` later)
- [x] **P4c** Refresh & improve README on public `Nanda070/chetmedia.com` (product blurb, site link, Releases APK, auto-update note, Android TV / sideload, disclaimers — no private-source wording) — **DONE** 2026-09-23
- [x] **P5** Sideload instruction docs (download from `chetmedia.com` Releases, unknown sources, ADB optional, phone + TV) — **DONE** 2026-09-27; first public APK asset + Play/Amazon — residual / later
- [x] **P5b** Auto-update: public Releases API → version check → prompt → download → system installer — **DONE** 2026-09-27 (`UpdateChecker` / `ApkInstaller`); live until first Release has an APK asset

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

Делаем **тонкий APK shell (custom WebView) + опциональный TV mode сайта**, не native rewrite и не PWA-as-product. APK и release notes живут в **Releases** `Nanda070/chetmedia.com`; CI в build-репо собирает и публикует туда. End-user download и auto-update могут идти **напрямую с GitHub Releases** (unauthenticated); **сайт/CDN** — optional/recommended для nicer UX, не единственный путь. Критический путь: **spike HLS/D-pad (DONE) → phone shell → TV launcher → TV UI → CI + mirror → sideload + auto-update**. Сторы и non-Android TV OS — после доказанного sideload MVP.
