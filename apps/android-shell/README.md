# ChetMedia Android shell (Phase 1–2)

Thin **WebView** APK that loads the live site. Stack choice: see `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md` (custom WebView, not Capacitor).

- **Phone / tablet:** launcher icon → `START_URL` (default site home).
- **Android TV / Google TV / Fire TV:** leanback launcher + banner → `TV_START_URL` (default `/tv`).

## Requirements

- **JDK 17+** (`JAVA_HOME`)
- **Android SDK** (`ANDROID_HOME` or `ANDROID_SDK_ROOT`) with platform `android-35` and Build-Tools
- Windows / Linux / macOS

## Config

| Variable / property | Default | Meaning |
| --- | --- | --- |
| `START_URL` | `https://chetmedia.com` | Phone/tablet start URL (`-PSTART_URL=…` / env / `local.properties`) |
| `TV_START_URL` | `https://chetmedia.com/tv` | TV start URL when leanback / `UI_MODE_TYPE_TELEVISION` |
| `versionName` | `0.2.0` | `app/build.gradle.kts` |
| `versionCode` | `2` | Integer for updater / stores later |

UA hint: phone `ChetMediaShell/<versionCode>`; TV `ChetMediaTVShell/<versionCode>`.

## Build (Windows PowerShell)

```powershell
$env:JAVA_HOME = "C:\Users\adnan\sdk\jdk-17"   # adjust
$env:ANDROID_HOME = "C:\Users\adnan\sdk\android"
cd apps\android-shell
.\gradlew.bat assembleDebug
```

APK: `app\build\outputs\apk\debug\app-debug.apk`

Custom URLs:

```powershell
.\gradlew.bat assembleDebug -PSTART_URL=https://chetmedia.com -PTV_START_URL=https://chetmedia.com/tv
```

## Install

```powershell
# Phone / emulator
adb install -r app\build\outputs\apk\debug\app-debug.apk

# Android TV emulator / device (same APK)
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

## From repo root (optional)

```powershell
npm run tv:build
```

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
- Release signing / CI / mirror Releases → Phase 4.
- On-device QA (TV emulator / stick + phone): residual until a device/AVD is available.
