//! Discord Rich Presence via classic IPC (no bot token).
//!
//! Application ID is public. Never send partyId / partySize / partyMax / joinSecret.
//! Releases / auto-update (Phase 3) publish to https://github.com/Nanda070/chetmedia.com
//! — not this module's concern.

use discord_rich_presence::{
    activity::{Activity, Assets, Button, Timestamps},
    DiscordIpc, DiscordIpcClient,
};
use serde::Deserialize;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

/// Public Discord Application ID — OK in client / env `DISCORD_RPC_CLIENT_ID`.
pub const DISCORD_RPC_CLIENT_ID: &str = "1533660325725868084";

/// Static Rich Presence art asset key (upload in Discord Dev Portal).
pub const LARGE_IMAGE_FALLBACK: &str = "chetmedia";

const BUTTON_LABEL: &str = "Смотреть";
const MAX_DETAILS: usize = 128;
const MAX_STATE: usize = 128;
const MAX_BUTTON_URL: usize = 512;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresencePayload {
    pub title: String,
    #[serde(default)]
    pub episode: Option<serde_json::Value>,
    #[serde(default)]
    #[allow(dead_code)] // bridge contract; button uses watch_url
    pub slug: String,
    pub watch_url: String,
    /// Unix ms — playback position wall-clock start.
    #[serde(default)]
    pub started_at: Option<i64>,
    /// Unix ms — expected end (progress bar).
    #[serde(default)]
    pub ends_at: Option<i64>,
    /// Anime poster HTTPS URL preferred; else shell uses asset key `chetmedia`.
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub state: Option<String>,
}

pub enum PresenceCmd {
    Set(PresencePayload),
    Clear,
    Shutdown,
}

pub struct PresenceHandle {
    tx: Mutex<Sender<PresenceCmd>>,
}

impl PresenceHandle {
    pub fn send(&self, cmd: PresenceCmd) {
        if let Ok(tx) = self.tx.lock() {
            let _ = tx.send(cmd);
        }
    }
}

/// Resolve client id: env override, else baked-in public Application ID.
pub fn resolve_client_id() -> String {
    std::env::var("DISCORD_RPC_CLIENT_ID")
        .or_else(|_| std::env::var("DISCORD_CLIENT_ID"))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DISCORD_RPC_CLIENT_ID.to_string())
}

/// Prefer HTTPS poster URL; otherwise static asset key.
pub fn pick_large_image(image_url: Option<&str>) -> String {
    if let Some(url) = image_url.map(str::trim).filter(|u| !u.is_empty()) {
        if url.starts_with("https://") {
            return url.to_string();
        }
    }
    LARGE_IMAGE_FALLBACK.to_string()
}

fn truncate(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    s.chars().take(max.saturating_sub(1)).collect::<String>() + "…"
}

fn format_episode_state(payload: &PresencePayload) -> String {
    if let Some(custom) = payload
        .state
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        // Spike used state as activity mode; Discord `state` is the episode line.
        let mode = matches!(custom, "watching" | "browsing" | "idle");
        if !mode {
            return truncate(custom, MAX_STATE);
        }
    }
    match &payload.episode {
        Some(serde_json::Value::Number(n)) => {
            if let Some(i) = n.as_i64() {
                return truncate(&format!("Серия {i}"), MAX_STATE);
            }
            if let Some(f) = n.as_f64() {
                return truncate(&format!("Серия {f}"), MAX_STATE);
            }
        }
        Some(serde_json::Value::String(s)) => {
            let t = s.trim();
            if !t.is_empty() {
                if t.chars().all(|c| c.is_ascii_digit()) {
                    return truncate(&format!("Серия {t}"), MAX_STATE);
                }
                return truncate(t, MAX_STATE);
            }
        }
        _ => {}
    }
    "Смотрит".to_string()
}

fn ms_to_unix_secs(ms: i64) -> i64 {
    if ms > 1_000_000_000_000 {
        ms / 1000
    } else {
        ms
    }
}

fn try_connect(client_id: &str) -> Option<DiscordIpcClient> {
    let mut client = DiscordIpcClient::new(client_id);
    client.connect().ok()?;
    Some(client)
}

fn apply_set(client: &mut DiscordIpcClient, payload: &PresencePayload) -> bool {
    // Rebuild owned strings so Activity borrows from locals for the IPC call.
    let details = truncate(payload.title.trim(), MAX_DETAILS);
    let state = format_episode_state(payload);
    let large = pick_large_image(payload.image_url.as_deref());
    let watch = truncate(payload.watch_url.trim(), MAX_BUTTON_URL);

    let mut activity = Activity::new()
        .details(details.as_str())
        .state(state.as_str())
        .assets(
            Assets::new()
                .large_image(large.as_str())
                .large_text("ChetMedia"),
        );

    if watch.starts_with("https://") || watch.starts_with("http://") {
        activity = activity.buttons(vec![Button::new(BUTTON_LABEL, watch.as_str())]);
    }

    let mut ts = Timestamps::new();
    let mut has_ts = false;
    if let Some(start) = payload.started_at {
        ts = ts.start(ms_to_unix_secs(start));
        has_ts = true;
    }
    if let Some(end) = payload.ends_at {
        ts = ts.end(ms_to_unix_secs(end));
        has_ts = true;
    }
    if has_ts {
        activity = activity.timestamps(ts);
    }

    client.set_activity(activity).is_ok()
}

fn presence_worker(rx: Receiver<PresenceCmd>, client_id: String) {
    let mut client: Option<DiscordIpcClient> = None;
    let mut pending: Option<PresencePayload> = None;
    let mut backoff_ms: u64 = 1_000;
    const BACKOFF_MAX: u64 = 60_000;

    loop {
        if client.is_none() {
            match try_connect(&client_id) {
                Some(c) => {
                    client = Some(c);
                    backoff_ms = 1_000;
                    if let Some(ref p) = pending {
                        if let Some(ref mut c) = client {
                            if !apply_set(c, p) {
                                let _ = c.close();
                                client = None;
                            }
                        }
                    }
                }
                None => {
                    // Wait for Discord Desktop / next command with backoff.
                    match rx.recv_timeout(Duration::from_millis(backoff_ms)) {
                        Ok(PresenceCmd::Set(p)) => {
                            pending = Some(p);
                        }
                        Ok(PresenceCmd::Clear) => {
                            pending = None;
                        }
                        Ok(PresenceCmd::Shutdown) => break,
                        Err(RecvTimeoutError::Timeout) => {
                            backoff_ms = (backoff_ms.saturating_mul(2)).min(BACKOFF_MAX);
                            continue;
                        }
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                    continue;
                }
            }
        }

        match rx.recv_timeout(Duration::from_secs(15)) {
            Ok(PresenceCmd::Set(p)) => {
                pending = Some(p.clone());
                let ok = client.as_mut().map(|c| apply_set(c, &p)).unwrap_or(false);
                if !ok {
                    if let Some(mut c) = client.take() {
                        let _ = c.close();
                    }
                }
            }
            Ok(PresenceCmd::Clear) => {
                pending = None;
                if let Some(ref mut c) = client {
                    if c.clear_activity().is_err() {
                        let _ = c.close();
                        client = None;
                    }
                }
            }
            Ok(PresenceCmd::Shutdown) => {
                if let Some(mut c) = client.take() {
                    let _ = c.clear_activity();
                    let _ = c.close();
                }
                break;
            }
            Err(RecvTimeoutError::Timeout) => {
                // Keepalive: Discord may drop idle IPC — soft ping via re-set if watching.
                if let (Some(ref mut c), Some(ref p)) = (&mut client, &pending) {
                    if !apply_set(c, p) {
                        let _ = c.close();
                        client = None;
                    }
                }
            }
            Err(RecvTimeoutError::Disconnected) => {
                if let Some(mut c) = client.take() {
                    let _ = c.clear_activity();
                    let _ = c.close();
                }
                break;
            }
        }
    }
}

/// Start background RPC worker (reconnect backoff). Soft-degrades if Discord is closed.
pub fn start() -> Arc<PresenceHandle> {
    let client_id = resolve_client_id();
    let (tx, rx) = mpsc::channel::<PresenceCmd>();
    thread::Builder::new()
        .name("chetmedia-discord-rpc".into())
        .spawn(move || presence_worker(rx, client_id))
        .expect("spawn discord rpc worker");

    Arc::new(PresenceHandle {
        tx: Mutex::new(tx),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn client_id_default_is_public_app() {
        // Env may be set in CI — still assert constant.
        assert_eq!(DISCORD_RPC_CLIENT_ID, "1533660325725868084");
    }

    #[test]
    fn large_image_prefers_https_poster() {
        assert_eq!(
            pick_large_image(Some("https://cdn.example/poster.jpg")),
            "https://cdn.example/poster.jpg"
        );
        assert_eq!(pick_large_image(Some("http://insecure")), LARGE_IMAGE_FALLBACK);
        assert_eq!(pick_large_image(Some("")), LARGE_IMAGE_FALLBACK);
        assert_eq!(pick_large_image(None), LARGE_IMAGE_FALLBACK);
        assert_eq!(pick_large_image(Some("  ")), LARGE_IMAGE_FALLBACK);
    }

    #[test]
    fn episode_state_formats() {
        let p = PresencePayload {
            title: "Test".into(),
            episode: Some(serde_json::json!(3)),
            slug: "t".into(),
            watch_url: "https://chetmedia.com/watch/t/3".into(),
            started_at: None,
            ends_at: None,
            image_url: None,
            state: None,
        };
        assert_eq!(format_episode_state(&p), "Серия 3");

        let p2 = PresencePayload {
            state: Some("  custom  ".into()),
            ..p.clone()
        };
        assert_eq!(format_episode_state(&p2), "custom");
    }

    #[test]
    fn ms_and_secs_normalized() {
        assert_eq!(ms_to_unix_secs(1_700_000_000_000), 1_700_000_000);
        assert_eq!(ms_to_unix_secs(1_700_000_000), 1_700_000_000);
    }
}
