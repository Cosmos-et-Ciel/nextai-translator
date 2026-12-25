use std::sync::atomic::{AtomicBool, Ordering};

use crate::config::get_config;
use crate::insertion::remember_active_window;
use crate::ocr::ocr;
use crate::windows::{show_settings_window, show_translator_window, TRANSLATOR_WIN_NAME};

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, TrayIconEvent},
    Emitter, Runtime,
};

#[derive(Serialize, Deserialize, Debug, Clone, specta::Type, tauri_specta::Event)]
pub struct PinnedFromWindowEvent {
    pinned: bool,
}

impl PinnedFromWindowEvent {
    pub fn pinned(&self) -> &bool {
        &self.pinned
    }
}

pub static TRAY_EVENT_REGISTERED: AtomicBool = AtomicBool::new(false);

/// Builds the tray's menu, again after every change of the settings. It has
/// no entry for updates: the original project's would replace this build.
pub fn create_tray<R: Runtime>(app: &tauri::AppHandle<R>) -> tauri::Result<()> {
    // Tray creation is the first config consumer at startup; a config problem
    // must degrade to missing hotkey labels, not a crash before any UI exists.
    let config = get_config().unwrap_or_default();
    let show_i = MenuItem::with_id(
        app,
        "show",
        "打开主窗口",
        true,
        config.display_window_hotkey,
    )?;
    let ocr_i = MenuItem::with_id(app, "ocr", "截图识字", true, config.ocr_hotkey)?;
    let orb_i = CheckMenuItem::with_id(
        app,
        "orb",
        "选中文字后显示光球",
        true,
        config.always_show_icons.unwrap_or(true),
        None::<String>,
    )?;
    let settings_i = MenuItem::with_id(app, "settings", "设置…", true, None::<String>)?;
    // Tauri predefined quit items are unsupported on Linux.
    #[cfg(target_os = "linux")]
    let quit_i = MenuItem::with_id(app, "quit", "退出", true, None::<String>)?;
    #[cfg(not(target_os = "linux"))]
    let quit_i = PredefinedMenuItem::quit(app, Some("退出"))?;
    let menu = Menu::with_items(
        app,
        &[
            &show_i,
            &ocr_i,
            &PredefinedMenuItem::separator(app)?,
            &orb_i,
            &settings_i,
            &PredefinedMenuItem::separator(app)?,
            &quit_i,
        ],
    )?;

    let tray = app.tray_by_id("tray").unwrap();
    tray.set_menu(Some(menu))?;
    if TRAY_EVENT_REGISTERED.swap(true, Ordering::AcqRel) {
        return Ok(());
    }
    tray.on_menu_event(move |app, event| match event.id.as_ref() {
        "show" => {
            remember_active_window();
            show_translator_window(false, false, true);
        }
        "ocr" => ocr(),
        // The settings are the pages' to write. Once that is done, this menu
        // is built again and shows what is true.
        "orb" => {
            let _ = app.emit_to(TRANSLATOR_WIN_NAME, "toggle-orb", ());
        }
        "settings" => show_settings_window(),
        "quit" => app.exit(0),
        _ => {}
    });
    tray.on_tray_icon_event(|_, event| {
        if let TrayIconEvent::Click { button, .. } = event {
            if button == MouseButton::Left {
                remember_active_window();
                show_translator_window(false, false, true);
            }
        };
    });
    tray.set_show_menu_on_left_click(false)?;

    Ok(())
}
