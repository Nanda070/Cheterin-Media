mod presence;
mod updater;

use presence::{PresenceCmd, PresenceHandle, PresencePayload};
use std::sync::Arc;
use tauri::{
    webview::NewWindowResponse, AppHandle, Manager, RunEvent, State, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};
use url::Url;

const DEFAULT_START_URL: &str = "https://chetmedia.com";
const WINDOW_LABEL: &str = "main";

/// Resolve start URL: `START_URL` env, else production site.
fn start_url() -> Url {
    let raw = std::env::var("START_URL").unwrap_or_else(|_| DEFAULT_START_URL.to_string());
    Url::parse(&raw).unwrap_or_else(|_| Url::parse(DEFAULT_START_URL).expect("default START_URL"))
}

fn app_version(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

/// UA hint parity with Android `ChetMediaShell/<code>` / `ChetMediaTVShell/<code>`.
/// Full string (WebView2 replaces UA when set); keep an Edge-like base for site compatibility.
fn desktop_user_agent(version: &str) -> String {
    format!(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) \
         Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 ChetMediaDesktop/{version}"
    )
}

fn is_chetmedia_host(url: &Url) -> bool {
    match url.host_str() {
        Some(host) => host == "chetmedia.com" || host.ends_with(".chetmedia.com"),
        None => false,
    }
}

/// Leave http(s) in the WebView (Android-shell parity — OAuth / login must stay in-app).
/// Non-http(s) schemes (mailto, tel, …) open via the system handler.
fn allow_in_webview(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https" | "about" | "blob" | "data")
}

fn open_external(url: &Url) {
    let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
}

fn bridge_init_script(version: &str) -> String {
    include_str!("../bridge.js").replace("__CHETMEDIA_DESKTOP_VERSION__", version)
}

fn build_main_window(app: &AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    let url = start_url();
    let version = app_version(app);
    let user_agent = desktop_user_agent(&version);
    let init = bridge_init_script(&version);

    let window = WebviewWindowBuilder::new(app, WINDOW_LABEL, WebviewUrl::External(url))
        .title("ChetMedia")
        .inner_size(1280.0, 800.0)
        .min_inner_size(900.0, 600.0)
        .resizable(true)
        .fullscreen(false)
        .user_agent(&user_agent)
        .initialization_script(&init)
        .on_navigation(|nav_url| {
            if allow_in_webview(&nav_url) {
                true
            } else {
                open_external(&nav_url);
                false
            }
        })
        .on_new_window(|new_url, _features| {
            // window.open / target=_blank:
            // chetmedia stays in shell; other http(s) → system browser.
            if is_chetmedia_host(&new_url) {
                NewWindowResponse::Allow
            } else if matches!(new_url.scheme(), "http" | "https") {
                open_external(&new_url);
                NewWindowResponse::Deny
            } else {
                open_external(&new_url);
                NewWindowResponse::Deny
            }
        })
        .build()?;

    Ok(window)
}

#[tauri::command]
fn presence_set(
    handle: State<'_, Arc<PresenceHandle>>,
    payload: PresencePayload,
) -> Result<(), String> {
    handle.send(PresenceCmd::Set(payload));
    Ok(())
}

#[tauri::command]
fn presence_clear(handle: State<'_, Arc<PresenceHandle>>) -> Result<(), String> {
    handle.send(PresenceCmd::Clear);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let presence = presence::start();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(presence.clone())
        .invoke_handler(tauri::generate_handler![presence_set, presence_clear])
        .setup(move |app| {
            let handle = app.handle().clone();
            let window = build_main_window(&handle)?;
            let presence_for_window = presence.clone();
            window.on_window_event(move |event| {
                if matches!(
                    event,
                    WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed
                ) {
                    presence_for_window.send(PresenceCmd::Clear);
                }
            });

            // Phase 3: public Releases auto-update (Nanda070/chetmedia.com only; no token).
            let version = app_version(&handle);
            let quit_handle = handle.clone();
            updater::check_async(version, move || {
                quit_handle.exit(0);
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building ChetMedia desktop shell")
        .run(|app_handle, event| {
            if let RunEvent::Exit = event {
                if let Some(p) = app_handle.try_state::<Arc<PresenceHandle>>() {
                    p.send(PresenceCmd::Shutdown);
                }
            }
        });
}
