# Spike — Android TV / APK shell (Phase 0)

**Date:** 2026-09-27  
**Plan:** `docs/PLAN-ANDROID-TV-APK-2026-09.md`  
**Scope:** выбор стека + блокеры HLS / D-pad + go/no-go (без store, без signing).  
**Environment note:** на dev-машине есть Android SDK (`ANDROID_HOME`) + JDK 17 (`C:\Users\adnan\sdk\jdk-17`); **нет** AVD / подключённого устройства → on-device HLS/D-pad verify остаётся residual Phase 1/2.

---

## 1) Capacitor vs minimal custom WebView

| Критерий | Capacitor | Custom WebView Activity |
| --- | --- | --- |
| Start URL = remote `https://chetmedia.com` | Да (server URL) | Да (нативно) |
| Польза sync web assets | **Низкая** — сайт уже hosted; не нужен static export Next.js в APK | Не нужна |
| Размер APK / deps | Больше (Cap runtime + plugins) | Меньше |
| Leanback / `LEANBACK_LAUNCHER` | Через правки `android/` вручную | Полный контроль |
| Back / media session / PackageInstaller updater | Плагины или custom Java/Kotlin | Прямой Kotlin |
| Скорость старта Phase 1 | Быстрее «hello world», но лишний слой | Чуть больше boilerplate, проще модель |
| CI (`tv:build`) | Gradle через Cap android project | Тот же Gradle |

### Вердикт (зафиксировано)

**Primary shell = minimal custom WebView (Kotlin)** в `apps/android-shell/`.

**Почему не Capacitor сейчас:** продукт грузит **удалённый** сайт; главный плюс Cap (локальный web bundle + sync) не используется. Leanback, back-stack, audio focus и sideload updater проще держать в тонком Android-проекте без Cap runtime.

**Не исключено позже:** Cap только если понадобится богатый plugin ecosystem и это окупит вес — пересмотр после Phase 1–2, не блокер.

---

## 2) HLS / playback в WebView (код-анализ + ожидания)

### Что делает сайт сейчас

- Основной путь: **`<video>` + hls.js** (`apps/web/src/lib/player/hls.ts`, `watch-player.tsx`) через прокси `/api/proxy/hls` (allowlist, DNS pin).
- Fallback / часть провайдеров: **`type === "iframe"`** — внешний embed (`allow="autoplay; fullscreen;…"`).
- Watch Party / room: iframe-источники **отфильтровываются** (нужен native HLS).
- Progressive MP4 тоже поддерживается.

### Ожидания в Android System WebView (современный Chrome WebView)

| Сценарий | Ожидание | Риск |
| --- | --- | --- |
| hls.js + MSE на WebView 100+ | **Go** — обычно работает как Chrome | Старый OEM / Fire OS WebView без MSE → fail |
| Native HLS (`canPlayType`) | Не полагаться на Android (в отличие от Safari) | — |
| Проксированный HLS same-origin | **Go** — cookies/CORS как в браузере | Нужны корректные cookie / Secure |
| iframe-провайдеры | **Частичный go** — play часто ок; fullscreen / D-pad / postMessage **ломаются** | Главный TV-риск |
| Fullscreen API | Зависит от WebView settings + Activity | Нужен `SUPPORT_MULTIPLE_WINDOWS` / media playback flags |
| Audio focus / remote play-pause | WebView слабо интегрирован с TV media session | Phase 2 basics |

### Блокеры / mitigation

1. **Iframe players на TV** — D-pad и chrome сайта не контролируют embed. Mitigation: TV mode предпочитает non-iframe HLS; UI-метка «источник только touch/мышь»; room-паттерн уже фильтрует iframe.
2. **Устаревший System WebView** — document min WebView / Android version; sideload FAQ.
3. **Autoplay policy** — `mediaPlaybackRequiresUserGesture=false` в shell (TV remote «OK» = gesture).
4. **On-device verify residual** — прогнать play / seek / fullscreen на phone WebView + Android TV emulator, когда появится AVD/устройство.

**Go/no-go HLS:** **условный GO** для hls.js-пути; iframe — **known gap**, не стоп для phone shell, стоп для «comfortable TV watch» без фильтра источников / Phase 3.

---

## 3) D-pad / focus (код-анализ)

### Состояние сайта

- Есть глобальный `:focus-visible` ring (`globals.css`) — база для клавиатуры.
- **Нет** spatial navigation / roving tabindex по каталогу / карточкам.
- Карточки и меню заточены под pointer + hover; много chrome (треды, настройки, hover menus).
- Плеер: keyboard shortcuts на `window` (desktop), mobile chrome отдельный; **не** TV remote spatial model.
- Модалки / sheets легко создают **focus trap** без явного restore на карточку.

### Блокеры

| # | Проблема | Где больно | Mitigation |
| --- | --- | --- | --- |
| F1 | Нет spatial nav по сетке тайтлов | Каталог / home | Phase 3: крупные карточки + roving tabindex / CSS spatial |
| F2 | Hover-only / мелкие hit-targets | Меню провайдеров, настройки | Phase 3: упростить; крупные CTA |
| F3 | Модалки / overlays | Login, what’s-new, sheets | Меньше модалок в TV mode; focus restore |
| F4 | Iframe focus sink | Watch iframe | Prefer HLS; не отдавать focus в iframe без выхода |
| F5 | Поиск / логин с IME пульта | Auth | Крупные поля; позже QR / login-on-phone |
| F6 | WebView не мапит все media keys | Play/pause remote | Phase 2: MediaSession hooks где возможно |

**Go/no-go D-pad на текущем UI:** **NO-GO для soft-launch TV** без Phase 3 (или очень узкого watch-only deep link). Phone shell (touch) — **GO**.

---

## 4) `TV_START_URL` и нужен ли Phase 3 до TV soft-launch

| Решение | Значение |
| --- | --- |
| Default phone `START_URL` | `https://chetmedia.com` |
| Default TV `TV_START_URL` (Phase 2+) | `https://chetmedia.com/tv` (path primary) |
| Alternate detect | `?tv=1` как fallback / debug; subdomain — ops later |
| Shell hint | UA suffix `ChetMediaTVShell/<versionCode>` (сайт может читать позже) |

### Нужен ли Phase 3 до TV soft-launch?

**Да.** Soft-launch Android TV без 10-foot UI = раздражающий desktop-сайт с пультом.  
Порядок: Phase 1 phone shell → Phase 2 leanback launcher (можно временно грузить обычный сайт + documented gaps) → **Phase 3 обязателен** перед заявлением «можно смотреть с пульта».  
Параллелить Phase 2 и 3 — ок.

---

## 5) Stub / каркас (следующий шаг = Phase 1)

Предлагаемый путь (создавать в Phase 1, не в этом spike-коммите):

```
apps/android-shell/
  README.md          # build Windows/Linux, JDK 17, ANDROID_HOME
  app/               # Kotlin WebView Activity
  gradle files
```

Root scripts (позже): `npm run tv:build` → `gradlew assembleDebug`.

---

## 6) DoD Phase 0 — checklist

- [x] Сравнение Capacitor vs custom WebView → **custom WebView**
- [x] HLS blockers зафиксированы (код + ожидания; on-device residual)
- [x] D-pad blockers зафиксированы → Phase 3 обязателен для TV soft-launch
- [x] `TV_START_URL` / detect path зафиксированы
- [x] Spike-отчёт (этот файл)
- [ ] Residual: on-device / emulator HLS play+seek+fullscreen + D-pad smoke (нужен AVD или устройство)

**Phase 0 status:** **DONE** (письменный выбор + блокеры); residual device verify → трекать в Phase 1/2.
