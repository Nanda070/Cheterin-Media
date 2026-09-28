//! In-app auto-update via public GitHub Releases on Nanda070/chetmedia.com.
//!
//! No auth token in the client. Finds Windows installers on unified `v*` Releases
//! (and legacy `desktop-v*`). Never treats `shell-v*` as desktop.
//! Flow: list Releases → compare semver → prompt → download → optional sha256 → run installer.

use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::Command;
use std::thread;
use std::time::Duration;

/// Public Releases API (list). Not `/latest` alone — we scan for releases that
/// carry a Windows installer (unified `v*` or legacy `desktop-v*`).
pub const UPDATE_RELEASES_API: &str =
    "https://api.github.com/repos/Nanda070/chetmedia.com/releases";

const USER_AGENT: &str = "ChetMediaDesktop-Updater";

#[derive(Debug, Clone)]
#[allow(dead_code)] // tag / notes reserved for UI polish
pub struct UpdateInfo {
    pub version_name: String,
    pub tag: String,
    pub installer_url: String,
    pub asset_name: String,
    pub sha256: Option<String>,
    pub release_notes: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GhRelease {
    tag_name: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    assets: Vec<GhAsset>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
}

#[derive(Debug, Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    digest: Option<String>,
}

/// Env `UPDATE_RELEASES_API` overrides; empty / `0` / `false` disables checks.
pub fn releases_api_url() -> Option<String> {
    match std::env::var("UPDATE_RELEASES_API") {
        Ok(v) => {
            let t = v.trim();
            if t.is_empty() || t == "0" || t.eq_ignore_ascii_case("false") {
                None
            } else {
                Some(t.to_string())
            }
        }
        Err(_) => {
            if std::env::var("CHETMEDIA_DESKTOP_UPDATER")
                .map(|v| v == "0" || v.eq_ignore_ascii_case("false"))
                .unwrap_or(false)
            {
                None
            } else {
                Some(UPDATE_RELEASES_API.to_string())
            }
        }
    }
}

pub fn version_name_from_tag(tag: &str) -> Option<String> {
    let mut name = tag.trim();
    if name.is_empty() {
        return None;
    }
    if let Some(rest) = name.strip_prefix("desktop-") {
        name = rest;
    }
    if let Some(rest) = name.strip_prefix('v') {
        name = rest;
    }
    let name = name.trim();
    if name.is_empty() {
        None
    } else {
        Some(name.to_string())
    }
}

pub fn is_desktop_tag(tag: &str) -> bool {
    let t = tag.trim().to_ascii_lowercase();
    if t.starts_with("desktop-v") {
        return true;
    }
    if let Some(rest) = t.strip_prefix("desktop-") {
        return rest
            .chars()
            .next()
            .map(|c| c.is_ascii_digit())
            .unwrap_or(false);
    }
    false
}

pub fn is_shell_only_tag(tag: &str) -> bool {
    let t = tag.trim().to_ascii_lowercase();
    t.starts_with("shell-v") || t.starts_with("shell-")
}

/// Prefer `ChetMedia_0.1.0_x64-setup.exe` → `0.1.0`.
pub fn version_from_installer_name(name: &str) -> Option<String> {
    let chars: Vec<char> = name.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_ascii_digit() {
            let start = i;
            let mut dots = 0;
            let mut j = i;
            while j < chars.len() {
                if chars[j].is_ascii_digit() {
                    j += 1;
                } else if chars[j] == '.'
                    && dots < 2
                    && j + 1 < chars.len()
                    && chars[j + 1].is_ascii_digit()
                {
                    dots += 1;
                    j += 1;
                } else {
                    break;
                }
            }
            if dots == 2 {
                return Some(chars[start..j].iter().collect());
            }
            i = j.max(i + 1);
        } else {
            i += 1;
        }
    }
    None
}

pub fn parse_desktop_version_from_body(body: &str) -> Option<String> {
    for line in body.lines() {
        let line = line.trim();
        let lower = line.to_ascii_lowercase();
        if !lower.starts_with("desktopversion") {
            continue;
        }
        let rest = line
            .split_once([':', '='])
            .map(|(_, v)| v.trim())
            .unwrap_or("");
        let rest = rest.split('#').next().unwrap_or(rest).trim();
        let rest = rest.trim_start_matches('v').trim();
        if !rest.is_empty() {
            return Some(rest.to_string());
        }
    }
    None
}

pub fn parse_sha256_from_body(body: &str) -> Option<String> {
    for line in body.lines() {
        let line = line.trim();
        let lower = line.to_ascii_lowercase();
        if !lower.starts_with("sha256") {
            continue;
        }
        let rest = line
            .split_once([':', '='])
            .map(|(_, v)| v.trim())
            .unwrap_or("");
        let hex = rest.split_whitespace().next().unwrap_or("").trim();
        if let Some(n) = normalize_sha256(hex) {
            return Some(n);
        }
    }
    None
}

pub fn normalize_sha256(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let hex = if let Some(rest) = trimmed
        .strip_prefix("sha256:")
        .or_else(|| trimmed.strip_prefix("SHA256:"))
        .or_else(|| trimmed.strip_prefix("sha-256:"))
        .or_else(|| trimmed.strip_prefix("SHA-256:"))
    {
        rest.trim()
    } else {
        trimmed
    };
    if hex.len() == 64 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(hex.to_ascii_lowercase())
    } else {
        None
    }
}

pub fn is_newer_semver(remote: &str, local: &str) -> bool {
    let Some(r) = parse_semver(remote) else {
        return false;
    };
    let Some(l) = parse_semver(local) else {
        return remote.trim() != local.trim();
    };
    for i in 0..3 {
        if r[i] != l[i] {
            return r[i] > l[i];
        }
    }
    false
}

fn parse_semver(raw: &str) -> Option<[u32; 3]> {
    let core = raw
        .trim()
        .trim_start_matches('v')
        .split(['-', '+'])
        .next()
        .unwrap_or("")
        .trim();
    if core.is_empty() {
        return None;
    }
    let parts: Vec<&str> = core.split('.').collect();
    let mut out = [0u32; 3];
    for i in 0..3.min(parts.len()) {
        let digits: String = parts[i].chars().filter(|c| c.is_ascii_digit()).collect();
        out[i] = digits.parse().unwrap_or(0);
    }
    Some(out)
}

fn asset_score(name: &str) -> Option<i32> {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with("-setup.exe") || (lower.contains("setup") && lower.ends_with(".exe")) {
        Some(3)
    } else if lower.ends_with(".exe") {
        Some(2)
    } else if lower.ends_with(".msi") {
        Some(1)
    } else {
        None
    }
}

fn pick_installer_asset(assets: &[GhAsset]) -> Option<&GhAsset> {
    let mut best: Option<(&GhAsset, i32)> = None;
    for a in assets {
        if a.browser_download_url.trim().is_empty() {
            continue;
        }
        let Some(score) = asset_score(&a.name) else {
            continue;
        };
        match best {
            None => best = Some((a, score)),
            Some((_, s)) if score > s => best = Some((a, score)),
            _ => {}
        }
    }
    best.map(|(a, _)| a)
}

/// Parse a Releases **list** JSON array; return newest desktop update newer than `local_name`.
/// Accepts unified `v*` (with installer asset) and legacy `desktop-v*`. Skips `shell-v*`.
pub fn pick_update_from_releases(json: &str, local_name: &str) -> Option<UpdateInfo> {
    let list: Vec<GhRelease> = serde_json::from_str(json).ok()?;
    let mut best: Option<UpdateInfo> = None;
    for rel in list {
        if rel.draft || rel.prerelease {
            continue;
        }
        if is_shell_only_tag(&rel.tag_name) {
            continue;
        }
        let Some(asset) = pick_installer_asset(&rel.assets) else {
            continue;
        };
        // Prefer machine line so unified tags like v0.2.0 can ship desktop 0.1.0 assets.
        let Some(version_name) = parse_desktop_version_from_body(&rel.body)
            .or_else(|| {
                if is_desktop_tag(&rel.tag_name) {
                    version_name_from_tag(&rel.tag_name)
                } else {
                    None
                }
            })
            .or_else(|| version_from_installer_name(&asset.name))
        else {
            continue;
        };
        if !is_newer_semver(&version_name, local_name) {
            continue;
        }
        let body_sha = parse_sha256_from_body(&rel.body);
        let asset_sha = asset
            .digest
            .as_deref()
            .and_then(normalize_sha256);
        let candidate = UpdateInfo {
            version_name: version_name.clone(),
            tag: rel.tag_name.clone(),
            installer_url: asset.browser_download_url.clone(),
            asset_name: asset.name.clone(),
            sha256: asset_sha.or(body_sha),
            release_notes: {
                let t = rel.body.trim();
                if t.is_empty() {
                    None
                } else {
                    Some(t.chars().take(800).collect())
                }
            },
        };
        let replace = match &best {
            None => true,
            Some(b) => is_newer_semver(&candidate.version_name, &b.version_name),
        };
        if replace {
            best = Some(candidate);
        }
    }
    best
}

fn http_get(url: &str) -> Result<String, String> {
    let resp = ureq::get(url)
        .set("Accept", "application/vnd.github+json")
        .set("User-Agent", USER_AGENT)
        .timeout(Duration::from_secs(20))
        .call()
        .map_err(|e| format!("HTTP GET failed: {e}"))?;
    if !(200..300).contains(&resp.status()) {
        return Err(format!("HTTP {}", resp.status()));
    }
    resp.into_string()
        .map_err(|e| format!("read body failed: {e}"))
}

fn fetch_latest(local_name: &str) -> Result<Option<UpdateInfo>, String> {
    let Some(api) = releases_api_url() else {
        return Ok(None);
    };
    // Request enough releases so installers are found even when tags interleave.
    let url = if api.contains('?') {
        format!("{api}&per_page=30")
    } else {
        format!("{api}?per_page=30")
    };
    let body = http_get(&url)?;
    Ok(pick_update_from_releases(&body, local_name))
}

fn download_file(url: &str, dest: &PathBuf) -> Result<(), String> {
    let resp = ureq::get(url)
        .set("User-Agent", USER_AGENT)
        .set("Accept", "application/octet-stream")
        .timeout(Duration::from_secs(300))
        .call()
        .map_err(|e| format!("download failed: {e}"))?;
    if !(200..300).contains(&resp.status()) {
        return Err(format!("download HTTP {}", resp.status()));
    }
    let mut reader = resp.into_reader();
    let mut file = File::create(dest).map_err(|e| format!("create temp file: {e}"))?;
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| format!("read download: {e}"))?;
        if n == 0 {
            break;
        }
        file.write_all(&buf[..n])
            .map_err(|e| format!("write download: {e}"))?;
    }
    Ok(())
}

fn file_sha256(path: &PathBuf) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| format!("open for hash: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).map_err(|e| format!("hash read: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn prompt_update(local: &str, remote: &str) -> bool {
    rfd::MessageDialog::new()
        .set_title("ChetMedia — обновление")
        .set_description(format!(
            "Доступна версия {remote} (сейчас {local}).\n\nСкачать и установить с GitHub Releases?"
        ))
        .set_buttons(rfd::MessageButtons::YesNo)
        .set_level(rfd::MessageLevel::Info)
        .show()
        == rfd::MessageDialogResult::Yes
}

fn show_error(msg: &str) {
    let _ = rfd::MessageDialog::new()
        .set_title("ChetMedia — обновление")
        .set_description(msg)
        .set_buttons(rfd::MessageButtons::Ok)
        .set_level(rfd::MessageLevel::Error)
        .show();
}

fn run_installer(path: &PathBuf) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new(path)
            .spawn()
            .map_err(|e| format!("failed to start installer: {e}"))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Desktop updater install is Windows-only in Phase 3".into())
    }
}

fn download_and_install(info: &UpdateInfo) -> Result<(), String> {
    let dir = std::env::temp_dir().join("chetmedia-desktop-update");
    fs::create_dir_all(&dir).map_err(|e| format!("temp dir: {e}"))?;
    let dest = dir.join(&info.asset_name);
    download_file(&info.installer_url, &dest)?;
    if let Some(expected) = info.sha256.as_deref() {
        let got = file_sha256(&dest)?;
        if got != expected {
            let _ = fs::remove_file(&dest);
            return Err(format!(
                "sha256 mismatch (expected {expected}, got {got}). Install cancelled."
            ));
        }
    }
    run_installer(&dest)?;
    Ok(())
}

/// Spawn background update check after the main window is up. Soft-fails on errors.
pub fn check_async(local_version: String, on_install_quit: impl Fn() + Send + 'static) {
    thread::spawn(move || {
        // Brief delay so the WebView can paint first.
        thread::sleep(Duration::from_secs(4));
        let info = match fetch_latest(&local_version) {
            Ok(v) => v,
            Err(e) => {
                eprintln!("[ChetMediaUpdater] check failed: {e}");
                return;
            }
        };
        let Some(info) = info else {
            return;
        };
        if !prompt_update(&local_version, &info.version_name) {
            return;
        }
        match download_and_install(&info) {
            Ok(()) => on_install_quit(),
            Err(e) => {
                eprintln!("[ChetMediaUpdater] install failed: {e}");
                show_error(&format!("Не удалось обновить ChetMedia:\n{e}"));
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_compare() {
        assert!(is_newer_semver("0.3.0", "0.2.0"));
        assert!(!is_newer_semver("0.2.0", "0.2.0"));
        assert!(!is_newer_semver("0.2.0", "0.3.0"));
        assert!(is_newer_semver("v1.0.0", "0.9.9"));
    }

    #[test]
    fn tag_parse() {
        assert_eq!(
            version_name_from_tag("desktop-v0.1.0").as_deref(),
            Some("0.1.0")
        );
        assert!(is_desktop_tag("desktop-v0.1.0"));
        assert!(!is_desktop_tag("shell-v0.2.0"));
        assert!(is_shell_only_tag("shell-v0.2.0"));
        assert_eq!(
            version_from_installer_name("ChetMedia_0.1.0_x64-setup.exe").as_deref(),
            Some("0.1.0")
        );
    }

    #[test]
    fn body_lines() {
        assert_eq!(
            parse_desktop_version_from_body("desktopVersion: 0.2.0\nhello").as_deref(),
            Some("0.2.0")
        );
        let hex = "a".repeat(64);
        assert_eq!(
            parse_sha256_from_body(&format!("sha256: {hex}")).as_deref(),
            Some(hex.as_str())
        );
    }

    #[test]
    fn pick_update_ignores_shell_picks_newer_desktop() {
        let json = r#"[
          {
            "tag_name": "shell-v0.9.0",
            "body": "versionCode: 9",
            "draft": false,
            "prerelease": false,
            "assets": [{"name": "app.apk", "browser_download_url": "https://example/apk"}]
          },
          {
            "tag_name": "desktop-v0.1.0",
            "body": "desktopVersion: 0.1.0",
            "draft": false,
            "prerelease": false,
            "assets": [{
              "name": "ChetMedia_0.1.0_x64-setup.exe",
              "browser_download_url": "https://example/old.exe"
            }]
          },
          {
            "tag_name": "desktop-v0.2.0",
            "body": "desktopVersion: 0.2.0",
            "draft": false,
            "prerelease": false,
            "assets": [
              {"name": "ChetMedia_0.2.0_x64_en-US.msi", "browser_download_url": "https://example/a.msi"},
              {"name": "ChetMedia_0.2.0_x64-setup.exe", "browser_download_url": "https://example/new.exe"}
            ]
          }
        ]"#;
        let info = pick_update_from_releases(json, "0.1.0").expect("update");
        assert_eq!(info.installer_url, "https://example/new.exe");
        assert_eq!(info.version_name, "0.2.0");
        assert!(pick_update_from_releases(json, "0.2.0").is_none());
    }

    #[test]
    fn pick_update_unified_v_tag_uses_desktop_version_line() {
        let json = r#"[
          {
            "tag_name": "v0.2.0",
            "body": "versionCode: 0\ndesktopVersion: 0.1.0\n",
            "draft": false,
            "prerelease": false,
            "assets": [
              {"name": "app-release.apk", "browser_download_url": "https://example/apk"},
              {"name": "ChetMedia_0.1.0_x64-setup.exe", "browser_download_url": "https://example/setup.exe"}
            ]
          }
        ]"#;
        assert!(pick_update_from_releases(json, "0.1.0").is_none());
        let info = pick_update_from_releases(json, "0.0.9").expect("update");
        assert_eq!(info.version_name, "0.1.0");
        assert_eq!(info.tag, "v0.2.0");
        assert_eq!(info.installer_url, "https://example/setup.exe");
    }
}
