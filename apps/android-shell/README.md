# ChetMedia Android shell (Phase 1–4)

Thin **WebView** APK that loads the live site. Stack choice: see `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md` (custom WebView, not Capacitor).

- **Phone / tablet:** launcher icon → `START_URL` (default site home).
- **Android TV / Google TV / Fire TV:** leanback launcher + banner → `TV_START_URL` (default `/tv`).
- **Public APK home:** [Nanda070/chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) (sideload + in-app auto-update).

## Requirements

- **JDK 17+** (`JAVA_HOME`)
- **Android SDK** (`ANDROID_HOME` or `ANDROID_SDK_ROOT`) with platform `android-35` and Build-Tools
- Windows / Linux / macOS

## Config

| Variable / property | Default | Meaning |
| --- | --- | --- |
| `START_URL` | `https://chetmedia.com` | Phone/tablet start URL (`-PSTART_URL=…` / env / `local.properties`) |
| `TV_START_URL` | `https://chetmedia.com/tv` | TV start URL when leanback / `UI_MODE_TYPE_TELEVISION` |
| `ANDROID_VERSION_NAME` / `VERSION_NAME` | `0.2.0` | Semver string (`versionName`) |
| `ANDROID_VERSION_CODE` / `VERSION_CODE` | `2` | Integer for updater / stores |
| `UPDATE_RELEASES_API` | GitHub `…/chetmedia.com/releases/latest` | Public Releases API URL (empty = disable check) |
| `ENABLE_SIDELOAD_UPDATER` | `true` | Sideload in-app updater; set `false` for future Play flavor |
| `ACCEPT_THIRD_PARTY_COOKIES` | `true` | WebView third-party cookies for iframe players; set `false` for first-party-only builds |

UA hint: phone `ChetMediaShell/<versionCode>`; TV `ChetMediaTVShell/<versionCode>`.

## Build (Windows PowerShell)

```powershell
$env:JAVA_HOME = "C:\Users\adnan\sdk\jdk-17"   # adjust
$env:ANDROID_HOME = "C:\Users\adnan\sdk\android"
cd apps\android-shell
.\gradlew.bat assembleDebug
```

APK: `app\build\outputs\apk\debug\app-debug.apk`

Custom URLs / version:

```powershell
.\gradlew.bat assembleDebug `
  -PSTART_URL=https://chetmedia.com `
  -PTV_START_URL=https://chetmedia.com/tv `
  -PANDROID_VERSION_NAME=0.2.0 `
  -PANDROID_VERSION_CODE=2
```

## From repo root

```powershell
npm run tv:build              # debug
npm run tv:build:release      # release (needs signing env — see below)
npm run tv:install            # adb installDebug
npm run tv:publish-mirror     # APK → chetmedia.com Releases (needs PAT + gh)
```

## Install (developer / local APK)

```powershell
# Phone / emulator
adb install -r app\build\outputs\apk\debug\app-debug.apk

# Android TV emulator / device (same APK)
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

## Sideload (end users)

One APK for **phone** and **Android TV / Google TV / Fire TV**. Public downloads live on GitHub Releases — no login required:

**https://github.com/Nanda070/chetmedia.com/releases**

1. Open **Latest** (or the version you want) and download the `.apk` asset.
2. Copy the file to the device (download on the device, USB, shared folder, or ADB — see below).
3. Allow install from that source, then open the APK and confirm.

### Phone / tablet

1. Download the APK from Releases (browser on the phone, or transfer from a PC).
2. When Android asks, allow **Install unknown apps** / **установка из этого источника** for the app you used (Files, Chrome, Telegram, etc.).
3. Open the APK → **Install**. After that you can turn the permission off again if you prefer.
4. Launch **ChetMedia** from the app drawer.

### Android TV / Google TV / Fire TV

1. Download the same APK (on a phone/PC, then copy to the TV, or open the Releases URL in the TV browser if available).
2. On the TV, allow installs from unknown sources / **установка из этого источника** for the file manager or browser that opens the APK (wording varies by OEM / Fire OS).
3. Open the APK → install → find **ChetMedia** in the TV apps row (leanback launcher).
4. First launch opens the TV-friendly site (`/tv`). Use the remote (D-pad) to browse and play.

### Optional: ADB install

If you have USB debugging / network ADB enabled (devs and power users):

```powershell
adb install -r path\to\chetmedia-shell.apk
```

Same command for phone and TV once `adb devices` shows the target.

### Updates

- **Manual:** download a newer APK from the same Releases page and install over the existing app (same signing key required).
- **In-app (Phase 5):** on launch the shell checks the public Releases API (no token). If a newer `versionCode` (from release notes line `versionCode: N`) or semver tag is available, it prompts → downloads the `.apk` → verifies **sha256** when GitHub asset `digest` or a release-notes `sha256: <hex>` line is present → opens the system installer (`REQUEST_INSTALL_PACKAGES` / FileProvider). Disable with `-PENABLE_SIDELOAD_UPDATER=false`.

### Notes

- Sideload is outside Google Play / Amazon; you install and update the APK yourself (or via the in-app prompt).
- Until the first signed Release is published, the Releases page may have no APK yet — the updater stays quiet (HTTP/empty assets).

## Release signing (local / CI)

**Never commit** the keystore, passwords, or base64 blobs. Gitignores `*.jks` / `*.keystore`.

| Env (name only) | Purpose |
| --- | --- |
| `ANDROID_KEYSTORE_PATH` | Absolute path to `.jks` / `.keystore` on the build machine |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias |
| `ANDROID_KEY_PASSWORD` | Key password |

When all four are set and the file exists, `assembleRelease` signs with that config. Otherwise release builds are unsigned (CI release job **fails** until secrets exist).

Create a keystore once (example — run locally, store the file offline):

```bash
keytool -genkeypair -v -keystore chetmedia-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias chetmedia
```

## CI (GitHub Actions)

Workflow: `.github/workflows/android-tv-shell.yml`

| Trigger | What |
| --- | --- |
| PR / push touching `apps/android-shell/**` | `assembleDebug` → artifact `chetmedia-shell-debug` |
| Tag `shell-v*` or `v0.x.y` | `assembleRelease` (signed) → artifact + **mirror-publish** to unified `v{semver}` on `chetmedia.com` (same Release as Windows) |
| `workflow_dispatch` | Optional release build + optional mirror (inputs) |

### GitHub secrets to add (values never in git)

Add under the **build** repo → Settings → Secrets and variables → Actions:

| Secret name | What to put |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64 -w0 chetmedia-release.jks` (or PowerShell `[Convert]::ToBase64String(...)`) |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | e.g. `chetmedia` |
| `ANDROID_KEY_PASSWORD` | key password |
| `CHETMEDIA_RELEASES_PAT` | Fine-scoped PAT or GitHub App token with **`contents:write` only** on [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com) |

Until these exist, debug CI still works; release + mirror steps will fail with a clear error.

### Optional: rotate `CHETMEDIA_RELEASES_PAT`

Do this when the token leaked, expired, or you want a tighter scope. Prefer a **fine-scoped** PAT (or GitHub App installation token) — never a classic PAT with org-wide access.

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new.
2. Resource owner / repository access: **only** [`Nanda070/chetmedia.com`](https://github.com/Nanda070/chetmedia.com).
3. Permissions: **Contents → Read and write** (nothing else). No `repo` classic scope, no workflow/admin.
4. Copy the token once; paste it into the **build** repo → Settings → Secrets and variables → Actions → update secret `CHETMEDIA_RELEASES_PAT` (overwrite).
5. Revoke the old token in GitHub immediately after the secret is updated.
6. Smoke: `workflow_dispatch` with mirror publish, or tag `v0.x.y` / `shell-v*` and confirm assets land on the unified [`chetmedia.com` Release](https://github.com/Nanda070/chetmedia.com/releases/latest).

Never commit the PAT, paste it into chat/PRs/logs, or print it in CI. Agents should **not** rotate this secret unless they can create the fine-scoped token without exposing the value (e.g. you paste it into GitHub Secrets yourself).

### Mirror-publish (manual)

With `gh` + PAT in env:

```bash
export CHETMEDIA_RELEASES_PAT=…   # do not commit
npm run tv:publish-mirror -- --apk app/build/outputs/apk/release/app-release.apk --tag v0.2.0
```

Publishes to [Nanda070/chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) (public APK home for sideload / future updater).

Optional site/CDN copy (`chetmedia.com/downloads/…`) is **not** required for Phase 4 — public Releases already allow unauthenticated download.

## TV leanback (Phase 2)

- Manifest: `LEANBACK_LAUNCHER` + `android:banner` (`tv_banner`); leanback/touchscreen features **not** required (single APK for phone + TV).
- Runtime: TV UI mode / `FEATURE_LEANBACK` → load `TV_START_URL`, keep screen on, TV UA suffix.
- Media remote keys (play/pause/seek transport) are forwarded into the WebView; Activity does not swallow them.
- Audio focus requested for media playback (basic; no full MediaSession yet).

### Known focus / D-pad gaps

Phase **3** ships `/tv` 10-foot UI (catalog → title → episode → dock play/pause/seek). Residual on device:

| Gap | Impact | Mitigation |
| --- | --- | --- |
| On-device TV QA | Emulator/stick not verified on build machine | Test D-pad path on AVD / Google TV |
| Iframe players | Focus sinks into embed | Prefer HLS; filter iframe later |
| Search / login IME on remote | Painful typing | Later QR / phone login |
| Desktop hover chrome on `/watch` | If user leaves `/tv` | Stay on `/tv/*`; `?tv=1` redirects into TV routes |

**Soft-launch with remote:** Phase 2 shell + Phase 3 `/tv` MVP. On-device smoke still residual.

## Notes

- Hardware **Back** goes through WebView history, then finishes the Activity.
- Debug builds use the default Android debug keystore.
- Phase **5**: sideload docs (this README § Sideload) + in-app updater (Releases API → prompt → download → install) — DONE; first public APK still needs CI secrets + tag.
- On-device QA (TV emulator / stick + phone): residual until a device/AVD is available.
