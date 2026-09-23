# ChetMedia — план: WebView/shell APK + Smart/Android TV

**Date:** 2026-09-23  
**Scope:** Android / Google TV / Fire TV через **APK-оболочку** (Capacitor или custom WebView), которая грузит сайт ChetMedia; опциональный TV frontend-mode.  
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
| 4 | CI / automation (build APK, signing placeholders) | ☐ TODO |
| 5 | Store packaging / sideload distribution | ☐ TODO |

*(Отметки обновлять по мере локальных коммитов / ship.)*

---

## Оглавление

| Раздел | Содержание |
| --- | --- |
| **1)** Цель и non-goals | Что делаем / что сознательно не делаем |
| **2)** Архитектура | APK shell → URL; опциональный TV mode |
| **3)** Платформы | Android TV / Google TV / Fire TV; Tizen/webOS = phase 2 |
| **4)** Фазы 0–5 | Чекбоксы, effort, зависимости, DoD |
| **5)** Автоматизация | Скрипты, CI, env, артефакты (план) |
| **6)** Риски | Players, HLS, focus, stores, keyboard |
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

### Non-goals (сейчас)

- ❌ Полный native rewrite (свой плеер, каталог, auth на Kotlin/Swift).
- ❌ Позиционировать **PWA / «Добавить на экран»** как основной продукт вместо APK.
- ❌ iOS App Store / Apple TV в этом плане.
- ❌ Tizen / webOS как Phase 1 (только пометка на phase 2+).
- ❌ Обход DRM / «пиратский» обход политик сторов; юридическая упаковка контента — вне scope инженерии оболочки.
- ❌ Замена текущего web-стека (Next.js) на отдельное TV-приложение с другой кодовой базой.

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

### Phase 4 — CI / automation

**Effort:** M · **Depends on:** Phase 1 (есть android project).

- [ ] Скрипты: `npm run tv:build` (или `pnpm`/`workspace`) → gradle assemble.
- [ ] GitHub Actions: Ubuntu + JDK + Android SDK; matrix debug (обязательно) / release (когда ключи).
- [ ] Env: `TV_START_URL`, версия из git tag / `ANDROID_VERSION_CODE`.
- [ ] Artifact upload: `.apk` (и позже `.aab` если Play).
- [ ] Signing: **placeholders** only в CI secrets docs — ключи не в git.

**DoD Phase 4:** PR/main собирает debug APK артефакт; README описывает secrets без значений.

---

### Phase 5 — Store packaging / sideload

**Effort:** M–L (+ календарь store review) · **Depends on:** Phase 2–3 usable; Phase 4 signing path.

- [ ] Sideload: подписанный release APK + короткая инструкция (скачать → установить unknown sources / ADB).
- [ ] Google Play (phone и/или TV): listing, privacy, content rating — **policy review** отдельно.
- [ ] Amazon Appstore / Fire TV (опционально).
- [ ] Versioning policy: semver сайта ≠ `versionCode`; bump checklist.

**DoD Phase 5:** есть публичный sideload канал **или** store listing в review/live; update path для пользователей понятен.

---

## 5) Автоматизация (план, без реализации)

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
| `ANDROID_VERSION_NAME` | строка версии |
| `ANDROID_VERSION_CODE` | integer для сторов |
| Signing secrets (CI only) | keystore path/pass/alias — **не коммитить** |

### CI (sketch)

```yaml
# .github/workflows/android-tv-shell.yml (будущее)
# on: push paths: apps/android-shell/**
# jobs:
#   - matrix: [debug]
#   - setup-java 17, android-sdk
#   - npm ci && npm run tv:build
#   - upload-artifact: *-debug.apk
```

Release job — отдельно, когда появятся secrets; matrix phone vs `leanback` productFlavor — опционально.

### Версионирование

- `versionCode` монотонно растёт с каждым store/sideload билдом.
- Changelog пользователя — через существующий Devblog / what’s-new на сайте (shell сам по себе тонкий).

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

---

## 7) Оценки сроков

Один знакомый с Android + web разработчик; без ожидания store review:

| Phase | Диапазон | Комментарий |
| --- | --- | --- |
| 0 Spike | **3–7 дней** | Зависит от устройств и iframe-сюрпризов |
| 1 Phone shell | **1–2 недели** | После выбора стека |
| 2 TV leanback | **1–2 недели** | Параллельно с началом Phase 3 |
| 3 TV UI mode | **2–4 недели** | Самый большой кусок продукта |
| 4 CI | **3–7 дней** | После стабильного gradle |
| 5 Sideload / store | **1–2 недели** engineering + **недели** review | Sideload можно раньше store |

**Сквозной MVP (shell + usable TV watch, sideload):** примерно **6–10 недель** calendar time при фокусе; store live — плюс неопределённость review/policy.

---

## 8) Критерии готовности (сводка)

| Phase | Definition of Done (кратко) |
| --- | --- |
| **0** | Выбор стека + отчёт HLS/D-pad; список блокеров |
| **1** | Phone debug APK → сайт usable; README сборки |
| **2** | TV launcher + D-pad до плеера; gaps записаны |
| **3** | 10-foot flow каталог→watch; нет регресса desktop/mobile |
| **4** | CI собирает и заливает debug APK; secrets только placeholders |
| **5** | Sideload инструкция **или** store submission; versioning checklist |

Общий «продукт готов к мягкому запуску TV»: Phase **2 + 3** DoD зелёные, Phase **5** хотя бы sideload.

---

## 9) Progress (tracking)

Дублирует таблицу в начале — отмечать здесь по ходу работ:

- [ ] **P0** Research / spike (WebView HLS, D-pad, выбор Capacitor vs custom)
- [ ] **P1** Android phone/tablet APK shell + README
- [ ] **P2** Android TV leanback shell + launcher intent
- [ ] **P3** TV UI mode на сайте (`/tv` | `?tv=1` | subdomain)
- [ ] **P4** CI: `tv:build`, versioning, artifact upload, signing placeholders
- [ ] **P5** Sideload distribution (+ опционально Play / Amazon)

### Зависимости (граф)

```
P0 ──► P1 ──► P2 ──► P5
         │      ▲
         │      │
         └──► P3 (желательно до soft-launch TV)
         └──► P4 (после P1; усиливает P5)
```

Tizen / webOS — **отдельная ветка** после Android TV MVP, не блокирует P0–P5.

---

## Summary verdict

Делаем **тонкий APK shell + опциональный TV mode сайта**, не native rewrite и не PWA-as-product. Критический путь: **spike HLS/D-pad → phone shell → TV launcher → TV UI → CI → sideload**. Сторы и non-Android TV OS — после доказанного sideload MVP.
