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

### Known focus / D-pad gaps (until Phase 3)

Until the site ships a 10-foot `/tv` UI, D-pad on the **current** desktop/mobile layout is limited:

| Gap | Impact | Mitigation |
| --- | --- | --- |
| No spatial nav on catalog grid | Hard to move between title cards with the remote | Phase 3: large cards + roving tabindex / spatial nav |
| Hover-only / small targets | Menus, provider pickers | Phase 3: simplify; large primary CTA |
| Modals / overlays | Focus trap | Fewer modals in TV mode; restore focus |
| Iframe players | Focus sinks into embed; remote chrome weak | Prefer HLS path; filter iframe on TV |
| Search / login IME on remote | Painful typing | Larger fields; later QR / phone login |
| `/tv` page may 404 until Phase 3 | TV shell opens empty/404 | Temporary: `-PTV_START_URL=https://chetmedia.com` or wait for Phase 3 |

**Soft-launch with remote:** blocked until Phase 3 DoD. Phase 2 only guarantees **launcher visibility + shell wiring**.

## Notes

- Hardware **Back** goes through WebView history, then finishes the Activity.
- Debug builds use the default Android debug keystore.
- Release signing / CI / mirror Releases → Phase 4.
- On-device QA (TV emulator / stick + phone): residual until a device/AVD is available.
