# ChetMedia Android shell (Phase 1)

Thin **WebView** APK that loads the live site. Stack choice: see `docs/SPIKE-ANDROID-TV-SHELL-2026-09.md` (custom WebView, not Capacitor).

## Requirements

- **JDK 17+** (`JAVA_HOME`)
- **Android SDK** (`ANDROID_HOME` or `ANDROID_SDK_ROOT`) with platform `android-35` and Build-Tools
- Windows / Linux / macOS

## Config

| Variable / property | Default | Meaning |
| --- | --- | --- |
| `START_URL` | `https://chetmedia.com` | Phone/tablet start URL (Gradle `-PSTART_URL=…` or env) |
| `versionName` | `0.1.0` | `app/build.gradle.kts` |
| `versionCode` | `1` | Integer for updater / stores later |

TV leanback + `/tv` start URL → Phase 2.

## Build (Windows PowerShell)

```powershell
$env:JAVA_HOME = "C:\Users\adnan\sdk\jdk-17"   # adjust
$env:ANDROID_HOME = "C:\Users\adnan\sdk\android"
cd apps\android-shell
.\gradlew.bat assembleDebug
```

APK: `app\build\outputs\apk\debug\app-debug.apk`

Custom start URL:

```powershell
.\gradlew.bat assembleDebug -PSTART_URL=https://chetmedia.com
```

## Install

```powershell
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

## From repo root (optional)

```powershell
npm run tv:build
```

## Notes

- Hardware **Back** goes through WebView history, then finishes the Activity.
- Debug builds use the default Android debug keystore.
- Release signing / CI / mirror Releases → Phase 4.
- Android TV launcher → Phase 2.
