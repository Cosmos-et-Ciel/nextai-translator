use std::sync::atomic::{AtomicBool, Ordering};

use parking_lot::Mutex;
use tauri::Manager;
use tauri::{path::BaseDirectory, AppHandle};

use serde::{Deserialize, Serialize};

use crate::APP_HANDLE;

#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, specta::Type, tauri_specta::Event)]
pub struct ConfigUpdatedEvent;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub enum ProxyProtocol {
    HTTP,
    HTTPS,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct BasicAuth {
    pub username: Option<String>,
    pub password: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProxyConfig {
    pub enabled: Option<bool>,
    pub protocol: Option<ProxyProtocol>,
    pub server: Option<String>,
    pub port: Option<String>,
    pub basic_auth: Option<BasicAuth>,
    pub no_proxy: Option<String>,
}

#[derive(Debug, Default, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub hotkey: Option<String>,
    pub display_window_hotkey: Option<String>,
    pub ocr_hotkey: Option<String>,
    pub writing_hotkey: Option<String>,
    pub writing_newline_hotkey: Option<String>,
    pub restore_previous_position: Option<bool>,
    pub always_show_icons: Option<bool>,
    pub allow_using_clipboard_when_selected_text_not_available: Option<bool>,
    pub automatic_check_for_updates: Option<bool>,
    pub hide_the_icon_in_the_dock: Option<bool>,
    pub proxy: Option<ProxyConfig>,
    pub use_compact_lookup: Option<bool>,
    /// "smart" (UI Automation first, the default) or "compat" (always copy).
    pub selection_read_mode: Option<String>,
    /// The inline popup's width the user last chose, in logical pixels.
    pub inline_lookup_width: Option<f64>,
    /// Process names, one per line, whose selections never show the orb.
    pub selection_blocked_apps: Option<String>,
    /// Optional ways for the orb to hide by itself, all off by default: a
    /// left click elsewhere or another window coming to the front always
    /// hides it. Idle: the cursor has not come near it for this many seconds.
    pub orb_hide_on_idle: Option<bool>,
    pub orb_idle_seconds: Option<f64>,
    /// Leave: the cursor is this many logical pixels from the orb and its
    /// selection.
    pub orb_hide_on_leave: Option<bool>,
    pub orb_leave_distance: Option<f64>,
    pub orb_hide_on_scroll: Option<bool>,
    pub orb_hide_on_keyboard: Option<bool>,
    /// A right or middle click.
    pub orb_hide_on_other_buttons: Option<bool>,
    /// Where the orb appears: "selection" (beside the selected text, the
    /// default) or "cursor" (beside where the mouse was let go).
    pub orb_position: Option<String>,
    /// Keep the orb off an app's own selection toolbar and other windows
    /// over the text (on by default).
    pub orb_avoid_toolbars: Option<bool>,
    /// No orb over a window that fills its whole monitor: a game in
    /// full-screen or borderless full-screen mode, a full-screen video or
    /// slide show (on by default).
    pub orb_off_in_fullscreen: Option<bool>,
    /// How fast the orb and the popup move: every duration is divided by
    /// it, so 1 is the original timing and 1.2 (the default) a fifth faster.
    pub motion_speed: Option<f64>,
    /// Usage statistics go to the original project; only `false` allows it.
    pub disable_collecting_statistics: Option<bool>,
}

/// Kept beside the cache for the panic hook, which must not wait for a lock.
static SENDS_STATISTICS: AtomicBool = AtomicBool::new(false);

/// Whether the original project gets usage statistics: they are off unless
/// the settings say otherwise.
pub fn sends_statistics() -> bool {
    SENDS_STATISTICS.load(Ordering::Acquire)
}

/// The default `motion_speed`.
pub const DEFAULT_MOTION_SPEED: f64 = 1.2;

/// The chosen motion speed, kept to a usable range.
pub fn motion_speed() -> f64 {
    get_config()
        .ok()
        .and_then(|config| config.motion_speed)
        .filter(|speed| speed.is_finite())
        .map(|speed| speed.clamp(0.5, 3.0))
        .unwrap_or(DEFAULT_MOTION_SPEED)
}

static CONFIG_CACHE: Mutex<Option<Config>> = Mutex::new(None);

pub fn get_config() -> Result<Config, Box<dyn std::error::Error>> {
    let app_handle = APP_HANDLE.get().unwrap();
    get_config_by_app(app_handle)
}

pub fn get_config_by_app(app: &AppHandle) -> Result<Config, Box<dyn std::error::Error>> {
    let conf = _get_config_by_app(app);
    match conf {
        Ok(conf) => Ok(conf),
        Err(e) => {
            println!("get config failed: {}", e);
            Err(e)
        }
    }
}

pub fn _get_config_by_app(app: &AppHandle) -> Result<Config, Box<dyn std::error::Error>> {
    if let Some(config_cache) = &*CONFIG_CACHE.lock() {
        return Ok(config_cache.clone());
    }
    let config_content = get_config_content_by_app(app)?;
    // A config that fails typed deserialization (e.g. a field written with a
    // wrong type by some older version) must never prevent startup: the very
    // first get_config() happens while building the tray, before any window
    // exists, so an error here used to kill the app before anything appeared
    // on screen. Fall back to defaults and leave the file alone - the webview
    // reads it as untyped JSON and may still be perfectly happy with it.
    let config: Config = serde_json::from_str(&config_content).unwrap_or_else(|e| {
        println!("config.json does not match the expected schema ({e}), using defaults");
        Config::default()
    });
    SENDS_STATISTICS.store(
        config.disable_collecting_statistics == Some(false),
        Ordering::Release,
    );
    CONFIG_CACHE.lock().replace(config.clone());
    Ok(config)
}

#[tauri::command]
#[specta::specta]
pub fn clear_config_cache() {
    CONFIG_CACHE.lock().take();
}

#[tauri::command]
#[specta::specta]
pub fn get_config_content() -> String {
    if let Some(app) = APP_HANDLE.get() {
        return get_config_content_by_app(app).unwrap_or_else(|_| "{}".to_string());
    } else {
        return "{}".to_string();
    }
}

pub fn get_config_content_by_app(app: &AppHandle) -> Result<String, String> {
    let app_paths = app.path();
    let app_config_dir = app_paths
        .resolve("xyz.yetone.apps.openai-translator", BaseDirectory::Config)
        .unwrap();
    if !app_config_dir.exists() {
        let old_config_dir = app_paths
            .resolve("xyz.yetone.apps.nextai-translator", BaseDirectory::Config)
            .unwrap();
        if old_config_dir.exists() {
            if std::fs::rename(&old_config_dir, &app_config_dir).is_err() {
                std::fs::create_dir_all(&app_config_dir).unwrap();
                if let Ok(entries) = std::fs::read_dir(&old_config_dir) {
                    for entry in entries.flatten() {
                        let target_path = app_config_dir.join(entry.file_name());
                        if let Ok(file_type) = entry.file_type() {
                            if file_type.is_file() {
                                let _ = std::fs::copy(entry.path(), &target_path);
                            }
                        }
                    }
                }
                let _ = std::fs::remove_dir_all(&old_config_dir);
            }
        } else {
            std::fs::create_dir_all(&app_config_dir).unwrap();
        }
    }
    let config_path = app_config_dir.join("config.json");
    if config_path.exists() {
        // As the session starts, an antivirus scan or the app's own atomic
        // save (write config.json.tmp, rename over config.json) can hold the
        // file for a moment. A failed read reaches the webviews as an empty
        // config - default settings, no API key - so retry briefly first.
        let mut read = std::fs::read_to_string(&config_path);
        for _ in 0..5 {
            if read.is_ok() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(40));
            read = std::fs::read_to_string(&config_path);
        }
        match read {
            Ok(content) => {
                if serde_json::from_str::<serde_json::Value>(&content).is_ok() {
                    Ok(content)
                } else {
                    // The file is not valid JSON - typically truncated by a
                    // crash or power loss in the middle of a settings save.
                    // It survives uninstall/reinstall, so without recovery
                    // here every version of the app crashes at launch
                    // forever. Keep the bytes for manual recovery and start
                    // over with defaults.
                    let _ =
                        std::fs::rename(&config_path, app_config_dir.join("config.json.corrupted"));
                    let _ = std::fs::write(&config_path, "{}");
                    Ok("{}".to_string())
                }
            }
            Err(_) => Err("Failed to read config file".to_string()),
        }
    } else {
        std::fs::write(config_path, "{}").unwrap();
        Ok("{}".to_string())
    }
}
