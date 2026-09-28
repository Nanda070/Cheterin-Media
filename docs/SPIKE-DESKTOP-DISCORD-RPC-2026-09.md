# Spike — Desktop shell + Discord Rich Presence (Phase 0)

**Date:** 2026-09-28  
**Plan:** `docs/PLAN-DESKTOP-DISCORD-RPC-DOWNLOADS-2026-09.md`  
**Scope:** выбор стека (Tauri vs Electron), classic RPC PoC, bridge contract, artwork approach, блокеры.  
**Environment note:** Discord Desktop running on Windows; Rust/cargo available; Node 24. IPC pipe `discord-ipc-0` reachable. Application ID confirmed (same ChetMedia Discord app as site OAuth/bot).

---

## 1) Tauri 2 vs Electron

| Критерий | **Tauri 2** | **Electron** |
| --- | --- | --- |
| WebView | System **WebView2** (Win) / WKWebView (mac) | Bundled Chromium |
| Размер installer | Обычно **намного меньше** (десятки MB vs 100+) | Тяжелее |
| Auto-update | `@tauri-apps/plugin-updater` + custom Releases mirror | `electron-updater` mature |
| Discord RPC | Rust crate / **`tauri-plugin-drpc`** (fork of `discord-rich-presence`) | npm `discord-rpc` — проще старт |
| Паритет с Android shell | Тонкий shell + remote URL — ближе по духу | Тяжелее runtime |
| WebView HLS / iframe | Как Android WebView: **hls.js path GO**; iframe — known gap | Ближе к Chrome; всё равно iframe UX issues |
| WebView2 runtime | Должен быть на Win 10/11 (обычно есть) | Не нужен |
| Риск команды | Чуть больше Rust surface | Знакомый JS, больше memory / AV noise |

### Вердикт (зафиксировано)

**Primary shell = Tauri 2** в `apps/desktop-shell/` (каркас — Phase 1).

**Почему не Electron сейчас:** размер, паритет с thin Android shell, официальный updater plugin, готовый путь RPC (`tauri-plugin-drpc` или тонкий wrap вокруг `discord-rich-presence`). PoC IPC уже доказан Node-скриптом; перенос в Rust/Tauri — Phase 2 wiring, не spike-блокер.

**Fallback:** Electron только если Phase 1 упрётся в WebView2/HLS regression, которую Chromium shell чинит быстрее стоимости веса — маловероятно для MVP.

---

## 2) Game SDK vs classic `discord-rpc` (2026)

| Подход | Статус | Для ChetMedia desktop |
| --- | --- | --- |
| **Classic Discord IPC** (`SET_ACTIVITY` via named pipe / unix socket) | Жив; libs: npm `discord-rpc`, Rust `discord-rich-presence` / `tauri-plugin-drpc` | **Primary** |
| **Legacy Game SDK** | Archived / deprecated; Discord рекомендует Social SDK | Не брать |
| **Discord Social SDK** | Official path для «игр»; C++/auth-heavy; overkill для thin WebView shell | Не для MVP |

**Вердикт:** classic IPC Rich Presence. **Bot token не нужен.** Application ID публичен. Не путать с Gateway bot presence (`discord-presence.mjs`) и OAuth login на сайте.

---

## 3) Discord Application / client_id

| Поле | Значение | Secret? |
| --- | --- | --- |
| Application / Client ID | `1533660325725868084` | **Нет** — OK в desktop config / `DISCORD_RPC_CLIENT_ID` / reuse `DISCORD_CLIENT_ID` |
| Public key | `67becbffae24d9d4d05845a04c91f4d6f262a782219753f17dc3471302e0be6c` | Нет; нужен для **interactions HTTP verify**, **не** для classic `setActivity` |
| Bot token | (prod `.env.local` only) | **Да** — **никогда** не класть в desktop app / git / docs |

**Одна Discord Application** на OAuth + bot + desktop Rich Presence — ок (разные поверхности; RPC использует только Application ID).

### Rich Presence Art Assets (Dev Portal)

Upload still required for branded `large_image` **keys** (e.g. `chetmedia`):

1. [Discord Developer Portal](https://discord.com/developers/applications) → Application `1533660325725868084`.
2. **Rich Presence** → **Art Assets**.
3. Upload 1–2 images (рекомендация Discord ~1024×1024), имя ключа lowercase (e.g. `chetmedia`).
4. Cover image optional for invites (не MVP).

Без upload: **текст + timestamps + buttons** всё равно работают; large image может не отрисоваться / игнорировать ключ. Phase 2 MVP = static brand key + title text (план artwork **C**).

External CDN URLs: возможны в новых Discord docs / Social SDK путях; для classic IPC + MVP **не полагаться** — сначала static asset keys; CDN polish → Phase 6.

---

## 4) RPC PoC (выполнено)

Путь: `apps/desktop-shell/poc/`

| Check | Result |
| --- | --- |
| `npm run probe` | **PASS** — `\\.\pipe\discord-ipc-0` OPEN |
| `npm run presence` (client_id=`1533660325725868084`) | **PASS** — SET_ACTIVITY «Playing ChetMedia» + button → `https://chetmedia.com`; CLEAR ok (user nandak070) |
| Bot token | Not used |

```powershell
cd apps\desktop-shell\poc
npm install
npm run probe
npm run presence
```

Поведение:

- **Discord закрыт** → IPC probe fail / login fail → soft degrade (Phase 2: reconnect backoff).
- **Несколько клиенты Discord** → обычно первый доступный pipe (`ipc-0`); edge cases residual.
- **CLEAR** после hold — PoC вызывает `clearActivity` перед exit.

---

## 5) Bridge site → shell → RPC

Сайт **не** говорит с Discord напрямую.

### Рекомендуемый контракт (Phase 1–2)

1. Shell injects bridge flag + thin listener (предпочтительно):
   - `window.ChetMediaDesktop = { version, postPresence, clearPresence }` **или**
   - `window.postMessage({ source: "chetmedia-desktop", type: "presence", payload }, "*")` в обе стороны с origin check на `https://chetmedia.com`.
2. Сайт emit **только** если:
   - UA содержит `ChetMediaDesktop/<version>`, **или**
   - `window.ChetMediaDesktop` определён.
3. Payload (conceptual):

```ts
type PresencePayload = {
  title: string;
  episode?: string | number;
  slug: string;
  watchUrl: string;       // https://chetmedia.com/...
  startedAt?: number;     // ms
  endsAt?: number;        // ms
  imageUrl?: string;      // poster — Phase 6; MVP ignore / static key
  state?: "watching" | "browsing" | "idle";
};
```

4. Native maps → `SET_ACTIVITY` (`details`/`state`, timestamps, large image key `chetmedia`, buttons → `watchUrl`).
5. Clear: leave watch, long idle, window close, opt-out (Phase 6).

| Bridge option | Вердикт |
| --- | --- |
| Inject `window.ChetMediaDesktop` + invoke | **Primary** (Tauri `invoke` / events) |
| `postMessage` | OK fallback / debug; нужен filter by source |
| Custom URL scheme | Later (deep links); не для Presence spam |

---

## 6) Artwork / large image (MVP)

| Подход | MVP |
| --- | --- |
| **C. Generic ChetMedia art + title text** | **Yes** — upload key `chetmedia` once |
| A. Per-title Dev Portal keys | No — не масштабируется |
| B. CDN / external URL | Phase 6 if stack confirms |

---

## 7) WebView / RPC blockers

| # | Blocker | Severity | Mitigation |
| --- | --- | --- | --- |
| B1 | Discord Desktop must be running | Expected | Docs + soft error; reconnect |
| B2 | WebView2 missing on rare Win installs | Low | Installer / Evergreen WebView2 note |
| B3 | iframe players ≠ Chrome chrome | Medium | Same as Android; hls.js primary |
| B4 | Art asset key missing | Low | Text Presence still works; upload assets |
| B5 | SmartScreen unsigned exe | Phase 3 | Signing + sideload docs |
| B6 | Social SDK churn | Low | Stick to classic IPC abstraction |

**Go/no-go Phase 1:** **GO** for Tauri Windows shell.

---

## 8) Stub layout (Phase 1 — create then)

```
apps/desktop-shell/
  poc/                 # Phase 0 Node IPC PoC (kept for smoke)
  src-tauri/           # Tauri 2
  README.md
```

Root scripts (имена уточнить в Phase 1): `npm run desktop:dev` / `desktop:build`.

UA hint: `ChetMediaDesktop/<version>` (паритет `ChetMediaShell/` / `ChetMediaTVShell/`).

---

## 9) DoD Phase 0 — checklist

- [x] Сравнение Tauri 2 vs Electron → **Tauri 2**
- [x] Spike classic discord-rpc IPC (probe + set-activity PoC)
- [x] Discord Desktop required / closed-client behaviour documented
- [x] Game SDK vs discord-rpc → classic IPC; Game SDK skip
- [x] Bridge sketch: inject + payload contract
- [x] Artwork: static asset MVP + Dev Portal upload note
- [x] Application ID зафиксирован (`1533660325725868084`); bot token out of desktop
- [x] Spike-отчёт (этот файл)

**Phase 0 status:** **DONE**. Next = **Phase 1** Windows Tauri shell → `https://chetmedia.com`.
