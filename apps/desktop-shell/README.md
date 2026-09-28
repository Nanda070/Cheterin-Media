# ChetMedia desktop shell (Phase 1–2)

Thin **Windows** Tauri 2 + WebView2 shell → `https://chetmedia.com` (same idea as `apps/android-shell`).

- **UA:** `ChetMediaDesktop/<version>`
- **Discord Rich Presence:** own Application ID `1533660325725868084` (public; **no bot token**). Classic IPC only — no `partyId` / `partySize` / `joinSecret`.
- **Public installers home (Phase 3):** [Nanda070/chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) — same mirror as Android APK. Auto-update **must** use that repo’s Releases API (not Cheterin-Media Releases). Site `/downloads` already links there.
- Plan / spike: `docs/PLAN-DESKTOP-DISCORD-RPC-DOWNLOADS-2026-09.md`, `docs/SPIKE-DESKTOP-DISCORD-RPC-2026-09.md`

## How to run

**Requirements:** Node 20+, Rust stable (MSVC), WebView2, VS C++ Build Tools. Discord Desktop running for Presence.

```powershell
# from repo root
npm run desktop:dev

# or
cd apps\desktop-shell
npm install
npm run desktop:dev
```

Optional start URL (local site):

```powershell
$env:START_URL = "http://127.0.0.1:3000"
npm run desktop:dev
```

## Build

```powershell
npm run desktop:build
# or: cd apps\desktop-shell && npm run desktop:build
```

Bundles: `apps/desktop-shell/src-tauri/target/release/bundle/` (NSIS / MSI).

Publish of installers → **only** [chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) (Phase 3 CI / mirror-publish).

## Config

| Env | Default | Notes |
| --- | --- | --- |
| `START_URL` | `https://chetmedia.com` | Main WebView URL |
| `DISCORD_RPC_CLIENT_ID` | `1533660325725868084` | Public Application ID (not a secret) |

Never put bot tokens / OAuth secrets / signing keys in this app or git.

## Discord Rich Presence (Phase 2)

What users see in Discord (**Playing ChetMedia** / Recent Activity):

| Field | Source |
| --- | --- |
| Application / brand | Discord Application «ChetMedia» (`client_id`) |
| `details` | Anime title |
| `state` | Episode («Серия N») |
| Timestamps | Playback start/end → progress bar |
| `large_image` | HTTPS poster URL if available, else asset key `chetmedia` |
| Button | «Смотреть» → `https://chetmedia.com/watch/{slug}/{ep}` |

**Clear** when the user pauses, leaves watch, or closes the shell (best-effort). Soft-degrades if Discord Desktop is closed (reconnect backoff).

**Bridge:** shell injects `window.ChetMediaDesktop` + listens for `postMessage` (`source: "chetmedia-desktop"`). Site emits only inside desktop UA / bridge / `?desktop=1`.

Upload Rich Presence Art Asset key `chetmedia` in the [Discord Developer Portal](https://discord.com/developers/applications) if the fallback image is missing.

## External links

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

## Rust unit tests (Presence helpers)

```powershell
cd apps\desktop-shell\src-tauri
cargo test -p chetmedia-desktop --lib
```
