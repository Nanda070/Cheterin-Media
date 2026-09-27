# ChetMedia Android shell (Phase 1–4)

Thin **WebView** APK that loads the live site. Stack choice: see `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md` (custom WebView, not Capacitor).

- **Phone / tablet:** launcher icon → `START_URL` (default site home).
- **Android TV / Google TV / Fire TV:** leanback launcher + banner → `TV_START_URL` (default `/tv`).
- **Public APK home:** [Nanda070/chetmedia.com Releases](https://github.com/Nanda070/chetmedia.com/releases) (sideload + future auto-update).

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

## Install

```powershell
# Phone / emulator
adb install -r app\build\outputs\apk\debug\app-debug.apk

# Android TV emulator / device (same APK)
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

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
| Tag `shell-v*` or `v0.x.y` | `assembleRelease` (signed) → artifact + **mirror-publish** to `chetmedia.com` Releases |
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
- Phase **5**: sideload docs + in-app version check → download from public Releases → PackageInstaller.
- On-device QA (TV emulator / stick + phone): residual until a device/AVD is available.
