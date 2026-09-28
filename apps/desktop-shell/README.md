# ChetMedia desktop shell (Phase 1)

Thin **Windows** Tauri 2 + WebView2 shell → `https://chetmedia.com` (same idea as `apps/android-shell`).

- **UA:** `ChetMediaDesktop/<version>`
- **Presence:** Phase 2 stub only — Application ID `1533660325725868084` (public; **no bot token**)
- Plan / spike: `docs/PLAN-DESKTOP-DISCORD-RPC-DOWNLOADS-2026-09.md`, `docs/SPIKE-DESKTOP-DISCORD-RPC-2026-09.md`

## How to run

**Requirements:** Node 20+, Rust stable (MSVC), WebView2, VS C++ Build Tools.

```powershell
# from repo root
npm run desktop:dev

# or
cd apps\desktop-shell
npm install
npm run desktop:dev
```

Optional start URL:

```powershell
$env:START_URL = "https://chetmedia.com"
npm run desktop:dev
```

## Build

```powershell
npm run desktop:build
# or: cd apps\desktop-shell && npm run desktop:build
```

Bundles: `apps/desktop-shell/src-tauri/target/release/bundle/` (NSIS / MSI).

## Config

| Env | Default | Notes |
| --- | --- | --- |
| `START_URL` | `https://chetmedia.com` | Main WebView URL |
| `DISCORD_RPC_CLIENT_ID` | `1533660325725868084` | Public; Phase 2 |

Never put bot tokens / OAuth secrets / signing keys in this app or git.

## External links (Phase 1)

- Top-level `http`/`https` → **stay in WebView** (OAuth works, Android parity)
- `target=_blank` off-site → system browser
- `mailto:` / `tel:` → system handler

## Phase 0 PoC

```powershell
cd apps\desktop-shell\poc
npm install
npm run probe
npm run presence
```

Needs Discord Desktop. Application ID only — no bot token.
