# ChetMedia — план: Desktop shell + Discord Rich Presence + downloads

**Date:** 2026-09-27  
**Scope:** Устанавливаемый **desktop-клиент** (Windows `.exe` primary; macOS later), который грузит сайт ChetMedia в WebView/shell (аналог Android shell) и выставляет **Discord Rich Presence** с заголовком активности **ChetMedia** через **своё** Discord Application (`client_id`). Плюс **auto-update** через публичные GitHub Releases зеркала [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) и страница **скачиваний** на сайте (APK / Windows / macOS).  
**Constraints:** не PreMiD как brand header; не browser-only Presence (технически невозможно — см. `TECHNICAL.md` §16); без секретов в репо; без private-source wording в публичных docs (`no-private-source-docs.mdc`).  
**This document:** plan + progress. Реализация — локальные коммиты по фазам; **no push/deploy** без явной команды.  
**Related:** Android / TV shell + Releases — `docs/PLAN-ANDROID-TV-APK-2026-09.md` (общий канал Releases / будущая `/downloads`).

---

## Прогресс

*(Первый публичный ship: tag `desktop-v0.1.0` 2026-09-28; unified Latest [`v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/v0.2.0) = APK + Windows.)*

| Phase | Item | Status |
| --- | --- | --- |
| 0 | Spike: Tauri vs Electron, RPC bridge, Presence assets | **DONE** (2026-09-28) — `docs/SPIKE-DESKTOP-DISCORD-RPC-2026-09.md`; stack=**Tauri 2**; PoC `apps/desktop-shell/poc` |
| 1 | Windows shell (WebView → chetmedia.com) | **DONE** (2026-09-28) — Tauri 2 `apps/desktop-shell` |
| 2 | Discord Rich Presence (own Application) | **DONE** (2026-09-28) — classic IPC + site bridge; client_id only; no party fields |
| 3 | CI + GitHub Releases + auto-update | **DONE** (2026-09-28) — unified Latest **[`v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/v0.2.0)** (APK + Windows); legacy `desktop-v0.1.0` superseded |
| 4 | macOS shell (optional) | ☐ |
| 5 | Site `/downloads` (or `/apps`) + nav | **DONE** / LIVE (2026-09-28) |
| 6 | Polish (UX, errors, docs, Devblog) | **partial** — Devblog / What’s new with first release; residual opt-out/artwork/TECHNICAL |

---

## Оглавление

| Раздел | Содержание |
| --- | --- |
| **1)** Цель и non-goals | Что делаем / что сознательно не делаем |
| **2)** Архитектура | Discord App → desktop shell → site bridge → RPC |
| **3)** Паритет с Android TV планом | Shell / Releases / updater / downloads |
| **4)** Фазы 0–6 | Чекбоксы, effort, зависимости, DoD |
| **5)** Автоматизация | CI, mirror Releases, signing, env |
| **5a)** Auto-update | Public Releases → version check → install |
| **6)** Secrets / ops | Что публично, что в CI secrets |
| **7)** Риски и residuals | Discord Desktop, Linux, SDK vs rpc |
| **8)** Оценки сроков | Диапазоны |
| **9)** Критерии готовности | Сводка DoD |
| **10)** Progress | Трекинг (дубль таблицы выше) |

---

## 1) Цель и non-goals

### Цель

- Дать пользователям **Windows-приложение** (`.exe` / installer), которое открывает ChetMedia в тонком WebView/shell — тот же продукт, что в браузере, без native rewrite.
- Показывать в Discord **Rich Presence / Recent Activity** с брендом **ChetMedia** (own Discord Application), пока пользователь смотрит на сайте внутри shell:
  - название тайтла, эпизод;
  - прогресс (timestamps start/end или elapsed);
  - artwork (large image);
  - кнопки → watch URL на `https://chetmedia.com/...`.
- Заложить **auto-update** по образцу Android shell Phase 4/5: CI → публичные Releases `chetmedia.com` → клиент version check → download → install.
- Страница на сайте (**`/downloads`** или **`/apps`**): установить APK / Windows / macOS (когда готов) — ссылки на публичные Releases, sideload-заметки, без private-monorepo wording.

### Non-goals (сейчас)

- ❌ **Browser-only / extension Presence** как основной продукт — Discord не даёт user Rich Presence из вкладки браузера; нужен desktop RPC (или сторонняя цепочка вроде PreMiD).
- ❌ **PreMiD как brand header** — допустим только как **опциональный эксперимент** / fallback для браузерных юзеров; в Presence должно быть видно **ChetMedia**, не «PreMiD». Основной путь — own Discord Application + desktop client.
- ❌ Замена bot presence (`chetmedia-discord-presence` / `discord-presence.mjs`) — это presence **бота**, не пользователя; desktop RPC — отдельный канал.
- ❌ Полный native rewrite плеера / каталога / auth.
- ❌ Linux desktop в Phase 1 (residual / later).
- ❌ macOS как blocker Windows MVP (Phase 4 optional).
- ❌ Store listings (Microsoft Store / Mac App Store) в MVP — sideload + GitHub Releases first.
- ❌ Хранить Discord bot token / signing keys / PAT в этом плане или в git — только **имена** secrets.
- ❌ Рекламировать private source / «код не зеркалится» в README зеркала, `/downloads`, Discord, commits — см. `no-private-source-docs.mdc`. Публичный home для APK/exe = [`Nanda070/chetmedia.com` Releases](https://github.com/Nanda070/chetmedia.com/releases).

---

## 2) Архитектура

```
┌──────────────────────────────────────────┐
│  Discord Desktop (локальный IPC)         │
│  • Rich Presence / Recent Activity       │
│  • Application: ChetMedia (client_id)    │
└──────────────────▲───────────────────────┘
                   │ discord-rpc / IPC
┌──────────────────┴───────────────────────┐
│  Desktop shell (Tauri preferred /        │
│  Electron alt)                           │
│  • WebView → https://chetmedia.com       │
│  • Bridge: inject JS / postMessage       │
│  • Updater → chetmedia.com Releases      │
└──────────────────┬───────────────────────┘
                   │ HTTPS
                   ▼
┌──────────────────────────────────────────┐
│  chetmedia.com                           │
│  • player emits presence payload         │
│  • /downloads — APK / exe / mac links     │
└──────────────────────────────────────────┘
```

### Discord Developer Portal

| Элемент | Назначение |
| --- | --- |
| **Application** «ChetMedia» | Own app; `client_id` / Application ID — **публичен** (вшивается в desktop client) |
| Rich Presence assets | Ключи large/small image (или CDN URLs — см. Phase 2 spike) |
| Bot token | **Не нужен** для classic user Rich Presence через RPC |
| OAuth (`DISCORD_CLIENT_*`) | Уже есть для логина сайта — **не** путать с RPC Application (можно одно App на всё, но scopes разные) |

### Desktop shell: Tauri vs Electron

| | **Tauri 2** (рекомендация плана) | **Electron** |
| --- | --- | --- |
| WebView | System WebView2 (Win) / WKWebView (mac) | Встроенный Chromium |
| Размер | Обычно **намного меньше** | Десятки–100+ MB |
| Auto-update | Официальные updater plugins / custom Releases | `electron-updater` mature |
| discord-rpc | Нужен Rust crate **или** sidecar / node helper | `discord-rpc` npm — проще |
| Паритет с Android | Тонкий shell + remote URL — ближе по духу | Тяжелее, но привычнее web-команде |
| Риск | WebView2 must be present on Win; RPC binding | Memory / AV false positives |

**Вердикт плана (зафиксировано Phase 0):** primary = **Tauri 2** для Windows MVP; Electron — fallback only if Phase 1 WebView2/HLS regresses. Spike: `docs/SPIKE-DESKTOP-DISCORD-RPC-2026-09.md`.

### Bridge site → RPC

Сайт **не** говорит с Discord напрямую. Shell:

1. Инжектит небольшой bridge script **или** слушает `postMessage` / `window.ChetMediaDesktop`.
2. Плеер / watch page шлёт payload, когда есть активный просмотр:

```ts
// conceptual — не финальный API
type PresencePayload = {
  title: string;
  episode?: string | number;
  slug: string;
  watchUrl: string;       // https://chetmedia.com/...
  startedAt?: number;     // ms
  endsAt?: number;        // ms (duration-aware)
  imageUrl?: string;      // poster / still
  state?: "watching" | "browsing" | "idle";
};
```

3. Native слой мапит payload → `SET_ACTIVITY` (details/state, timestamps, assets, buttons).
4. При уходе со watch / pause long idle / закрытии окна — `CLEAR_ACTIVITY` (политика Phase 2).

### Artwork / large image keys

| Подход | Плюсы | Минусы |
| --- | --- | --- |
| **A. Discord asset keys** | Надёжно в Presence UI | Нужен upload в Dev Portal; не масштабируется на весь каталог |
| **B. CDN / external URL** (если API позволяет в выбранном SDK) | Динамические постеры | Зависит от Discord API limits / SDK |
| **C. Generic ChetMedia art + title text** | MVP без asset pipeline | Меньше «вау» в Recent Activity |

**Вердикт плана:** Phase 2 MVP = **C** (бренд + текст) + 1–2 static assets; **B/A** — polish Phase 6, если spike подтвердит.

### Stub folder (ожидаемый)

`apps/desktop-shell/` (или `apps/desktop/`) — Tauri/Electron project + README; root scripts вроде `npm run desktop:dev` / `desktop:build` (имена уточнить в Phase 1).

---

## 3) Паритет с Android TV планом

| Возможность | Android (`PLAN-ANDROID-TV-APK-…`) | Desktop (этот план) |
| --- | --- | --- |
| Thin shell → site | Custom WebView APK | Tauri/Electron WebView |
| Start URL | `START_URL` / `TV_START_URL` | `https://chetmedia.com` (+ optional deep link later) |
| UA / hint | `ChetMediaShell/` / `ChetMediaTVShell/` | `ChetMediaDesktop/<version>` |
| Public Releases home | [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) | **Тот же** repo Releases (другие assets / tags) |
| Mirror-publish CI | `publish-mirror-release.mjs` + `CHETMEDIA_RELEASES_PAT` | Переиспользовать паттерн; отдельные tags e.g. `desktop-v*` |
| Auto-update | Releases API → versionCode → download → install | Releases API → semver → download → installer / replace |
| Site downloads page | Optional residual `/downloads` CDN | **Phase 5 first-class** (APK + exe + mac) |
| Store | Play / Amazon = user residual | MS Store / Mac App Store = later residual |
| Extra product | TV UI `/tv`, leanback | Discord Rich Presence (own App) |

---

## 4) Фазы плана

Effort: **S** ≤2–3 дня · **M** ~1–1.5 нед · **L** ~2–3 нед · **XL** >3 нед (один разработчик).

### Phase 0 — Research / spike

**Effort:** S–M · **Depends on:** Discord Desktop на машине разработки; доступ создать Application в Discord Dev Portal (или использовать существующее ChetMedia app).

**Status: DONE** (2026-09-28). Spike: `docs/SPIKE-DESKTOP-DISCORD-RPC-2026-09.md`. Client ID (public): `1533660325725868084` (same ChetMedia app). PoC: `apps/desktop-shell/poc` — IPC probe + SET_ACTIVITY verified.

- [x] Сравнить **Tauri 2 vs Electron** (размер, updater, discord-rpc binding, WebView HLS/iframe parity с Chrome) → **Tauri 2**.
- [x] Spike **classic discord-rpc** (IPC): SET_ACTIVITY с `client_id`, timestamps, buttons → watch URL; без bot token.
- [x] Проверить: Discord Desktop **must be running**; поведение при закрытом Discord / нескольких клиентах.
- [x] Game SDK vs `discord-rpc` (npm/crate): что проще поддерживать в 2026; deprecation notes → classic IPC; Game SDK skip.
- [x] Набросок bridge: inject vs `postMessage` vs custom URL scheme; минимальный контракт payload.
- [x] Artwork: static asset vs CDN URL — MVP static key `chetmedia` (upload Art Assets in Dev Portal); CDN Phase 6.
- [x] Spike-отчёт: `docs/SPIKE-DESKTOP-DISCORD-RPC-2026-09.md`.

**DoD Phase 0:** письменный выбор shell-стека + working PoC Presence (хотя бы «Playing ChetMedia» + button); список блокеров WebView/RPC. ✅

---

### Phase 1 — Windows shell (WebView)

**Effort:** M · **Depends on:** Phase 0 (выбор Tauri/Electron).

**Status: DONE** (local 2026-09-28). Tauri 2 shell in `apps/desktop-shell` (Windows). Discord Presence left stubbed for Phase 2 (`presence.rs` + public `client_id` only; no bot token).

- [x] Каркас `apps/desktop-shell` (Windows target).
- [x] `START_URL` → `https://chetmedia.com` (env / build config).
- [x] Окно: min size, title **ChetMedia**, иконка бренда.
- [x] External links: **leave-in-webview** for top-level http(s) (OAuth parity with Android); `target=_blank` off-site → system browser; mailto/tel → system handler (documented in README).
- [x] UA hint: `ChetMediaDesktop/<version>`.
- [x] Debug/dev запуск на Windows; README сборки.
- [x] Smoke: debug build + bundles ok (`chetmedia-desktop.exe` / NSIS / MSI); manual login/catalog/watch checklist in README (iframe caveats as Android).

**DoD Phase 1:** локальный Windows build открывает сайт; README описывает dev/build без секретов. ✅

---

### Phase 2 — Discord Rich Presence

**Effort:** M · **Depends on:** Phase 0 PoC + Phase 1 shell; Discord Application создан.

**Status: DONE** (local 2026-09-28). Classic IPC in `apps/desktop-shell` (`presence.rs` + inject `bridge.js`); site emit from watch player (`lib/desktop/*`) when UA/`ChetMediaDesktop`/`?desktop=1`. Client ID `1533660325725868084` only — **no bot token**; **no** partyId/partySize/partyMax/joinSecret. `large_image`: HTTPS poster URL first, else asset key `chetmedia`. Installers/APK/auto-update Releases home remains [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com/releases) (Phase 3).

- [x] Вшить **Application ID** (`client_id`) — публичная константа / env `DISCORD_RPC_CLIENT_ID` (не secret).
- [x] Connect RPC при старте shell; reconnect backoff если Discord ещё не запущен.
- [x] Bridge: сайт → shell → `SET_ACTIVITY` / `CLEAR_ACTIVITY`.
- [x] Поля: `details` / `state` (title, episode), timestamps, large image (HTTPS poster → fallback `chetmedia`), buttons → `watchUrl` («Смотреть»).
- [x] Политика clear: уход со watch, pause, закрытие окна (best-effort).
- [x] Сайт: безопасный emit только внутри desktop UA / bridge flag / `?desktop=1` (не слать мусор в обычном браузере).
- [x] Документация: что видит пользователь в Discord (Recent Activity / Playing) — `apps/desktop-shell/README.md`.

**DoD Phase 2:** при просмотре эпизода в shell Discord показывает **ChetMedia** + title/episode + кнопка на chetmedia.com; в обычном браузере поведение без регрессий. ✅

---

### Phase 3 — CI + GitHub Releases + auto-update

**Effort:** M · **Depends on:** Phase 1 usable binary; secrets для signing + mirror (как Android).

**Status: DONE** (local 2026-09-28). Workflow `.github/workflows/desktop-shell.yml` (Windows debug artifact; release + mirror on `desktop-v*`). Mirror → [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) only via `CHETMEDIA_RELEASES_PAT`. In-app updater in `apps/desktop-shell/src-tauri/src/updater.rs` (Releases list API → semver → download → install; no token). `/downloads` picks latest `desktop-v*` asset when present. Secrets **by name** in `apps/desktop-shell/README.md`.

**Репозитории (по роли):**

| Роль | Repo |
| --- | --- |
| Build / CI (desktop assemble) | этот tree (GitHub Actions) |
| Exe / APK + project info (Releases home) | [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) |

**Hard rule:** Windows installers **and** Android APK publish **only** to [`Nanda070/chetmedia.com` Releases](https://github.com/Nanda070/chetmedia.com/releases). Desktop auto-update **must** check/download from that same repo’s Releases API — **not** Cheterin-Media Releases. Site `/downloads` already links there — keep it.

Unauthenticated `releases/download` для end users **работает** (как у APK).

- [x] Скрипты: `desktop:build` / `desktop:build:debug` / `desktop:build:release` / `desktop:publish-mirror`.
- [x] GitHub Actions: Windows runner → debug + release installer artifacts.
- [x] Tag scheme: unified mirror **`v*`** (APK + Windows in one Release); git triggers still accept `desktop-v*` / `shell-v*` (legacy).
- [x] Signing: optional Authenticode secrets by **name** in README (`WINDOWS_CERTIFICATE_*`); **never commit keys**.
- [x] Mirror-publish → `Nanda070/chetmedia.com` Releases (`CHETMEDIA_RELEASES_PAT`).
- [x] In-app updater: Releases list → installer assets on `v*` / `desktop-v*` → `desktopVersion:` / semver → download → sha256 (if present) → run installer (Android-style, custom Rust).
- [x] Release notes template + `desktopVersion:` machine line.

**DoD Phase 3:** CI собирает Windows artifact; pipeline умеет положить его в Releases `chetmedia.com`; shell умеет предложить обновление с public API **без** токена у end user. ✅

---

### Phase 4 — macOS (optional)

**Effort:** M–L · **Depends on:** Phase 1–2 стабильны на Windows; Apple signing identity.

- [ ] macOS target в том же desktop project.
- [ ] WebView (WKWebView) smoke: login / watch / Presence.
- [ ] Notarization / signing (secrets names only).
- [ ] CI + mirror `.dmg` / `.app.zip` в те же Releases (отдельный asset).
- [ ] Updater path для mac.

**DoD Phase 4:** testers на macOS ставят билд с Releases и видят Presence; не блокер Windows soft-launch.

---

### Phase 5 — Site downloads page + nav

**Effort:** S–M · **Depends on:** хотя бы Android Releases live (уже есть) + desktop asset или честный «скоро».

Маршрут: **`/downloads`** (preferred) или **`/apps`** — выбрать один primary; второй → redirect.

- [x] Страница на chetmedia.com: блоки **Android APK**, **Windows**, **macOS** (mac — «скоро», пока Phase 4 не готов).
- [x] Ссылки на [Releases](https://github.com/Nanda070/chetmedia.com/releases) / latest assets; sideload notes (unknown sources / SmartScreen).
- [x] Коротко: зачем desktop (Discord Presence) vs APK (TV/phone) vs браузер.
- [x] Nav / footer link «Скачать» / «Приложения».
- [x] Copy **без** private-monorepo / «исходники не зеркалятся» — публичный project/Releases home = `chetmedia.com` repo.
- [x] Опционально: deep-link «открыть в приложении» later — не блокер.
- [x] Обновить README зеркала `Nanda070/chetmedia.com`: секция Desktop / Downloads (как Phase 4c Android) — без private-source wording. *(черновик local: `docs/chetmedia-com-README-DRAFT.md` + `tmp/chetmedia-com-README.md`; push на зеркало — отдельно, не в этом коммите)*

**DoD Phase 5:** пользователь с сайта находит APK и Windows (и mac placeholder); ссылки ведут на публичные Releases; тон соответствует `no-private-source-docs.mdc`. ✅ local 2026-09-28

---

### Phase 6 — Polish

**Effort:** S–M · **Depends on:** Phases 1–3 (+5).

- [ ] UX: Presence toggle в настройках shell / сайта; «не показывать в Discord».
- [ ] Лучше artwork (CDN keys), pause/resume timestamps, browsing vs watching states.
- [ ] Ошибки: Discord не установлен / RPC failed — тихий degrade, не ломать watch.
- [ ] SmartScreen / Gatekeeper docs; false-positive AV notes.
- [ ] Devblog + what’s-new (русские user-facing bullets) при soft-launch.
- [ ] TECHNICAL.md: desktop RPC vs bot presence — короткая пометка.
- [ ] Linux residual note (не в MVP).

**DoD Phase 6:** soft-launch checklist зелёный; docs и Discord UX не стыдно показывать наружу.

---

## 5) Автоматизация

### Репозитории и артефакты

| Repo | Роль |
| --- | --- |
| Build repo (this tree) | GitHub Actions собирает desktop (+ уже android-shell) |
| `Nanda070/chetmedia.com` | GitHub Releases: APK + **desktop** assets + release notes + project info |

**Правило:** end-user download идёт с unauthenticated GitHub Releases `chetmedia.com`. Site `/downloads` — **branding + инструкции**, не единственный бинарный хост (можно позже CDN-mirror как Android §5a B).

### Локально (черновик имён)

| Команда | Назначение |
| --- | --- |
| `npm run desktop:dev` | Dev shell + hot reload |
| `npm run desktop:build` | Windows debug/release artifact |
| `npm run desktop:publish-mirror` | Upload exe → `chetmedia.com` Releases |

### CI (целевое)

- **PR/push:** build check на Windows (paths under `apps/desktop-shell`).
- **Tags `desktop-v*` / `v*`:** signed build → artifact → mirror-publish to unified `v{semver}`.
- Секреты — §6; values never in git.

### Версионирование

- `versionName` / semver = git tag `desktop-vX.Y.Z`.
- Machine line в release body (например `desktopVersion: 0.1.0` или numeric `versionCode`) — для updater compare; согласовать с Android, но **не** смешивать APK `versionCode` пространство без префикса/отдельного tag.

---

## 5a) Auto-update (public mirror Releases → клиент)

Primary = **тот же паттерн**, что Android §5a A:

```
App start / periodic (idle)
    │
    ▼
GET GitHub Releases API list (installer assets on v* / desktop-v*; desktopVersion line)
    │  fields: tag / semver, assetUrl (.exe / installer), sha256?, notes?
    ▼
Compare remote > local
    ▼
Prompt: «Обновить до {version}?»
    ▼
Download → verify hash (если есть) → run installer / Tauri updater
    ▼
Relaunch
```

- Токен в клиенте **не нужен**.
- Ошибки сети / 404 / hash mismatch → понятное сообщение, без silent loop.
- Переиспользовать идеи из `apps/android-shell` (`UpdateChecker`, release notes `versionCode:` line, `UPDATE_RELEASES_API`) — адаптировать под semver + exe asset name.

| Вариант | Статус |
| --- | --- |
| **A. Public GitHub Releases** | First-class |
| **B. Site/CDN mirror** | Optional UX (Phase 5 page может просто линковать A) |
| **C. Authenticated download** | Out of scope MVP |

---

## 6) Secrets / ops

| Имя / объект | Где | Примечание |
| --- | --- | --- |
| Discord **Application ID** (`client_id`) | Клиент / публичный env | **OK в репо** — не secret |
| Discord **bot token** | Уже для notify/Gateway | **Не нужен** для classic RPC Presence |
| `CHETMEDIA_RELEASES_PAT` | GitHub Actions | `contents:write` на зеркало Releases — **secret name only** |
| Windows code-signing cert + password | CI secrets | Не коммитить; SmartScreen reputation копится со временем |
| macOS Developer ID + notarization | CI secrets (Phase 4) | Не коммитить |
| `DISCORD_CLIENT_SECRET` / OAuth | Сайт `.env.local` | Не путать с RPC; не класть в desktop |

Ops checklist:

- [x] Discord Application «ChetMedia» confirmed — Application ID `1533660325725868084` (public; same as OAuth/bot app). Classic RPC needs **ID only** (no bot token in desktop).
- [ ] Загрузить 1–2 Rich Presence **Art Assets** (e.g. key `chetmedia`) в Dev Portal — still needed for large image.
- [x] Задокументировать Application ID в README desktop-shell (Phase 1).
- [x] CI secrets для mirror + signing — по именам в README (`apps/desktop-shell/README.md`; same PAT as Android).
- [x] Не писать в публичные материалы про private monorepo — Releases home = `chetmedia.com`.

---

## 7) Риски и residuals

| Риск | Почему больно | Митигация |
| --- | --- | --- |
| **Discord Desktop required** | RPC IPC не работает без клиента Discord | Docs + soft error; PreMiD experiment only for browser users |
| **Game SDK vs discord-rpc** | Deprecation / API drift | Phase 0 spike; pin library; abstraction layer |
| **SmartScreen / unsigned exe** | «Windows protected your PC» | Signing + reputation; clear sideload docs |
| **WebView ≠ Chrome** | iframe players / HLS сюрпризы (как Android) | Smoke watch; reuse site proxy paths |
| **Presence spam / privacy** | Юзеры не хотят светить тайтл | Opt-out toggle Phase 6 |
| **Asset limits** | Нельзя залить все постеры в Dev Portal | Static brand art MVP; CDN later |
| **Tag/asset collision** | Historically `shell-v*` vs `desktop-v*`; now unified **`v*`** + asset types | One Latest release; `desktopVersion:` / `versionCode:` in notes |
| **Linux later** | Часть аудитории | Residual; Flatpak/AppImage не в MVP |
| **PreMiD confusion** | Два Presence источника | Brand rule: own App only in desktop; PreMiD не в маркетинге как ChetMedia app |
| **Private-source wording leak** | Нарушение `no-private-source-docs.mdc` | Reviews на `/downloads` + mirror README |

### Residuals (после MVP)

- Linux desktop package.
- Microsoft Store / Mac App Store.
- Deep links `chetmedia://watch/...`.
- Dynamic per-title Discord assets / CDN.
- Optional PreMiD presence script (experiment) — **не** замена desktop.

---

## 8) Оценки сроков

Один разработчик, знакомый с web + базовым desktop; без store review:

| Phase | Диапазон | Комментарий |
| --- | --- | --- |
| 0 Spike | **3–7 дней** | Tauri/Electron + RPC PoC |
| 1 Windows shell | **1–1.5 недели** | После выбора стека |
| 2 Discord Presence | **3–7 дней** | Bridge + player hooks |
| 3 CI + updater | **1–2 недели** | Signing + mirror по Android-образцу |
| 4 macOS | **1–2 недели** | Optional; notarization calendars |
| 5 `/downloads` | **2–5 дней** | Можно параллельно с 3, когда есть хотя бы placeholder |
| 6 Polish | **3–7 дней** | Soft-launch |

**Сквозной MVP (Windows shell + Presence + Releases updater + downloads page):** примерно **4–8 недель** calendar time при фокусе.

---

## 9) Критерии готовности (сводка)

| Phase | Definition of Done (кратко) |
| --- | --- |
| **0** | Выбор стека + PoC Presence + spike doc |
| **1** | Windows shell → сайт usable; README сборки |
| **2** | Watching in shell → Discord показывает ChetMedia + title/ep + button |
| **3** | CI → `chetmedia.com` Releases; in-app update path |
| **4** | macOS optional: install + Presence + asset на Releases |
| **5** | `/downloads` (или `/apps`) + nav; APK/Windows links; no private-source copy |
| **6** | Opt-out, docs, Devblog; degrade без Discord |

Общий soft-launch: Phase **1 + 2 + 3 + 5** зелёные; **4** и часть **6** можно после первой публичной Windows сборки.

---

## 10) Progress (tracking)

Дублирует таблицу в начале — отмечать здесь по ходу работ:

- [x] **P0** Spike: Tauri vs Electron, RPC, assets, bridge contract — DONE 2026-09-28
- [x] **P1** Windows desktop shell + README — DONE local 2026-09-28
- [x] **P2** Discord Rich Presence (own Application) + site bridge — DONE local 2026-09-28
- [x] **P3** CI + mirror-publish + auto-update (**only** Releases `Nanda070/chetmedia.com`; not Cheterin-Media) — DONE; unified Latest **[`v0.2.0`](https://github.com/Nanda070/chetmedia.com/releases/tag/v0.2.0)** (APK + exe + msi); legacy `desktop-v0.1.0` / `shell-v0.2.0` superseded
- [ ] **P4** macOS (optional)
- [x] **P5** Site `/downloads` or `/apps` + nav + mirror README desktop section — LIVE with first release 2026-09-28
- [~] **P6** Polish: Devblog / What’s new shipped with first release; residual: opt-out, artwork, TECHNICAL note

### Зависимости (граф)

```
P0 ──► P1 ──► P2 ──► P6
         │      ▲
         │      │
         └──► P3 ──► (updater needs Presence? no — parallel OK after P1)
         └──► P5 (page can ship with APK links before exe exists)
              P4 (mac) after P1–P2; not on critical path
```

---

## Summary verdict

Делаем **тонкий desktop shell (Tauri preferred) + own Discord Application Rich Presence + Releases auto-update + site downloads page**. Browser-only Presence — **no**; PreMiD — только optional experiment, не brand header. Бинарники и APK живут в **Releases** [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com); страница `/downloads` указывает туда же. Критический путь: **spike → Windows WebView → RPC bridge → CI/updater → `/downloads`**. macOS и Linux — после Windows MVP. Не использовать private-monorepo language в публичных материалах.
