# ChetMedia desktop shell (Phase 1–3)

Thin **Windows** Tauri 2 + WebView2 shell → `https://chetmedia.com` (same idea as `apps/android-shell`).

- **UA:** `ChetMediaDesktop/<version>`
- **Discord Rich Presence:** own Application ID `1533660325725868084` (public; **no bot token**). Classic IPC only — no `partyId` / `partySize` / `joinSecret`.
- **Public installers home:** [Nanda070/chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) — **only** this repo (same mirror as Android APK). Auto-update and `/downloads` use that Releases API — **not** Cheterin-Media Releases.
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
# from repo root
npm run desktop:build          # release installers (NSIS / MSI)
npm run desktop:build:debug    # debug bundle
npm run desktop:build:release  # alias of desktop:build

# or: cd apps\desktop-shell && npm run desktop:build
```

Bundles: `apps/desktop-shell/src-tauri/target/release/bundle/` (NSIS / MSI).

Publish of installers → **only** [chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases).

## Config

| Env | Default | Notes |
| --- | --- | --- |
| `START_URL` | `https://chetmedia.com` | Main WebView URL |
| `DISCORD_RPC_CLIENT_ID` | `1533660325725868084` | Public Application ID (not a secret) |
| `UPDATE_RELEASES_API` | `…/Nanda070/chetmedia.com/releases` | Public list API for in-app updater; empty / `0` / `false` disables |
| `CHETMEDIA_DESKTOP_UPDATER` | (on) | Set `0` / `false` to disable updater without clearing API URL |

Never put bot tokens / OAuth secrets / signing keys / PAT in this app or git.

## Auto-update (Phase 3)

On launch the shell checks the **public** GitHub Releases API for Windows installers on unified `v*` tags (and legacy `desktop-v*`; ignores `shell-v*`). Desktop semver comes from `desktopVersion:` in release notes (or the installer filename), so a unified `v0.2.0` can still ship desktop `0.1.0` without a false bump. If a newer semver is available:

1. Prompt: «Обновить до {version}?»
2. Download preferred installer (NSIS `*-setup.exe`, else `.exe`, else `.msi`)
3. Verify `sha256` when present (asset digest or release-notes line)
4. Run installer and exit the shell

No token in the client. Network / hash errors show a dialog and do not loop silently.

Release notes machine line (for humans + parsers):

```text
desktopVersion: 0.1.0
```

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

## CI (GitHub Actions)

Workflow: `.github/workflows/desktop-shell.yml`

| Trigger | What |
| --- | --- |
| PR / push touching `apps/desktop-shell/**` | `tauri build --debug` → artifact `chetmedia-desktop-debug` |
| Tag `desktop-v*` or `v[0-9]*` | release installers → artifact + **mirror-publish** to unified `v{semver}` on `chetmedia.com` |
| `workflow_dispatch` | Optional release build + optional mirror (inputs) |

Tag scheme: git tags may be **`desktop-v0.1.0`** or **`v0.1.0`**; mirror target is always **`v0.1.0`** (same Release as Android APK). Include `desktopVersion: X.Y.Z` in notes.

### GitHub secrets to add (values never in git)

Add under the **build** repo → Settings → Secrets and variables → Actions:

| Secret name | What to put |
| --- | --- |
| `CHETMEDIA_RELEASES_PAT` | Fine-scoped PAT or GitHub App token with **`contents:write` only** on [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) (same secret as Android shell CI) |
| `WINDOWS_CERTIFICATE_BASE64` | Optional: base64 of Authenticode PFX/P12 |
| `WINDOWS_CERTIFICATE_PASSWORD` | Optional: cert password |

Until `CHETMEDIA_RELEASES_PAT` exists, debug CI still works; mirror-publish fails with a clear error. Unsigned builds are OK for MVP (SmartScreen may warn).

### How to cut a release

1. Bump version locally if needed (`apps/desktop-shell/package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`) — CI also applies version from the tag.
2. Commit on the branch you ship from.
3. Tag and push the tag only when you intend to run CI + mirror (Phase 3 local work uses local commits; push when ready):

```powershell
git tag desktop-v0.1.0
# git push origin desktop-v0.1.0   # when you want CI to build + publish
# Or coordinated: git tag v0.2.0 && git push origin v0.2.0  (Android + Desktop both mirror to v0.2.0)
```

4. Confirm the Release on [chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) — primary UX is unified **`v*`** (APK + Windows). Legacy `desktop-v*` / `shell-v*` kept as superseded.
5. Smoke: install → open Discord → watch → updater idle (same version → no prompt).

### Mirror-publish (manual)

With `gh` + PAT in env:

```powershell
$env:CHETMEDIA_RELEASES_PAT = "…"   # do not commit
npm run desktop:publish-mirror -- --tag v0.1.0 path\to\ChetMedia_0.1.0_x64-setup.exe
```

Publishes **only** to [Nanda070/chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) (prefer unified `v*` tag shared with Android).

## Phase 0 PoC

```powershell
cd apps\desktop-shell\poc
npm install
npm run probe
npm run presence
```

Needs Discord Desktop. Application ID only — no bot token.

## Tests

```powershell
# Node smoke (updater parse / semver) — no secrets
cd apps\desktop-shell
npm run check:update-semver

# Rust unit tests (Presence + updater helpers)
cd apps\desktop-shell\src-tauri
cargo test -p chetmedia-desktop --lib
```
