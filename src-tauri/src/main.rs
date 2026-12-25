#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

mod ax_context;
mod config;
mod fetch;
mod foreground;
mod insertion;
mod lang;
mod mouse_hook;
mod ocr;
mod selection;
mod tray;
mod tts;
mod utils;
mod windows;
mod writing;

use debug_print::debug_println;
use insertion::{
    insert_translation_into_previous_input, remember_active_window, remember_active_window_command,
    replace_source_text,
};
use parking_lot::Mutex;
use serde_json::json;
use std::env;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use sysinfo::{CpuExt, System, SystemExt};
use tauri_plugin_aptabase::EventTracker;
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_updater::UpdaterExt;
use tauri_specta::Event;
use tray::PinnedFromWindowEvent;
use windows::{get_translator_window, CheckUpdateEvent, CheckUpdateResultEvent};

use crate::ax_context::{read_ax_context_narrow, read_ax_context_wide};
use crate::config::{clear_config_cache, get_config_content, ConfigUpdatedEvent};
use crate::fetch::{fetch_stream, init_abort_listener, log_perf_line};
use crate::lang::detect_lang;
use crate::mouse_hook::offer_lookup;
use crate::ocr::{cut_image, finish_ocr, recognize_image, screenshot, start_ocr};
use crate::tts::synthesize_local_tts;
use crate::windows::{
    auto_hide_translator_window, dismiss_inline_lookup_window, expand_inline_lookup,
    fit_inline_lookup, get_inline_lookup_shown, get_system_accent,
    get_translator_window_always_on_top, get_writing_indicator_pending_lang,
    hide_inline_lookup_window, hide_quick_translator_window, hide_translator_window,
    hide_writing_indicator, paint_title_bar, recover_webview_visibility, set_inline_lookup_pinned,
    show_action_manager_window, show_history_window, show_inline_lookup_window_command,
    show_quick_translator_window_command, show_settings_window_command,
    show_translator_window_command, show_translator_window_with_selected_text_command,
    show_updater_window, show_writing_indicator, TRANSLATOR_WIN_NAME,
};
use crate::writing::{finish_writing, write_to_input, writing_command};

use once_cell::sync::OnceCell;
#[cfg(debug_assertions)]
use specta_typescript::{formatter::prettier, Typescript};
use tauri::Manager;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use tiny_http::{Response as HttpResponse, Server};
use tokio::runtime::{
    Builder as TokioRuntimeBuilder, EnterGuard as TokioEnterGuard, Runtime as TokioRuntime,
};

pub static APP_HANDLE: OnceCell<AppHandle> = OnceCell::new();
pub static ALWAYS_ON_TOP: AtomicBool = AtomicBool::new(false);
pub static CPU_VENDOR: Mutex<String> = Mutex::new(String::new());

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResult {
    version: String,
    current_version: String,
    body: Option<String>,
}

pub static UPDATE_RESULT: Mutex<Option<Option<UpdateResult>>> = Mutex::new(None);

fn set_update_result(app: &AppHandle, update_result: Option<UpdateResult>) {
    *UPDATE_RESULT.lock() = Some(update_result.clone());
    let _ = app.emit("update-status-changed", update_result);
}

fn init_tokio_runtime() -> &'static TokioRuntime {
    use std::sync::OnceLock;

    static RUNTIME: OnceLock<&'static TokioRuntime> = OnceLock::new();
    static ENTER_GUARD: OnceLock<&'static TokioEnterGuard<'static>> = OnceLock::new();
    static SET_HANDLE: OnceLock<()> = OnceLock::new();

    let runtime = RUNTIME.get_or_init(|| {
        Box::leak(Box::new(
            TokioRuntimeBuilder::new_multi_thread()
                .enable_all()
                .build()
                .expect("failed to initialize Tokio runtime"),
        ))
    });

    ENTER_GUARD.get_or_init(|| Box::leak(Box::new(runtime.enter())));

    if SET_HANDLE.set(()).is_ok() {
        tauri::async_runtime::set(runtime.handle().clone());
    }

    runtime
}

// Custom minimalist UI build: disable automatic upstream self-update checks so
// upstream installers never overwrite the custom refactored UI.
fn automatic_update_checks_enabled() -> bool {
    false
}

#[tauri::command]
#[specta::specta]
fn get_update_result() -> (bool, Option<UpdateResult>) {
    if UPDATE_RESULT.lock().is_none() {
        return (false, None);
    }
    return (true, UPDATE_RESULT.lock().clone().unwrap());
}
#[cfg(target_os = "macos")]
fn query_accessibility_permissions() -> bool {
    let trusted = macos_accessibility_client::accessibility::application_is_trusted_with_prompt();
    if trusted {
        print!("Application is totally trusted!");
    } else {
        print!("Application isn't trusted :(");
    }
    trusted
}

#[cfg(not(target_os = "macos"))]
fn query_accessibility_permissions() -> bool {
    return true;
}

#[inline]
fn launch_ipc_server(server: &Server) {
    for mut req in server.incoming_requests() {
        let mut selected_text = String::new();
        req.as_reader().read_to_string(&mut selected_text).unwrap();
        let use_compact = config::get_config()
            .ok()
            .and_then(|c| c.use_compact_lookup)
            .unwrap_or(true);
        if use_compact {
            remember_active_window();
            windows::open_compact_lookup(selected_text);
        } else {
            utils::send_text(selected_text);
            remember_active_window();
            let window = windows::show_translator_window(false, true, false);
            foreground::bring_to_front(&window);
            utils::show();
        }
        let response = HttpResponse::from_string("ok");
        req.respond(response).unwrap();
    }
}

// The Aptabase plugin's own panic hook sends the report with a blocking
// request that panics again outside a Tokio runtime, so a panic anywhere
// aborted the app before its message was printed (#2019). Print first, then
// queue the report for the plugin's regular flush.
fn install_panic_hook(app_handle: AppHandle) {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        default_hook(info);
        let payload = info.payload();
        let msg = payload
            .downcast_ref::<&str>()
            .map(|msg| msg.to_string())
            .or_else(|| payload.downcast_ref::<String>().cloned())
            .unwrap_or_default();
        let location = info
            .location()
            .map(|loc| format!("{}:{}:{}", loc.file(), loc.line(), loc.column()))
            .unwrap_or_default();
        utils::track(
            &app_handle,
            "panic",
            Some(json!({
                "info": format!("{} ({})", msg, location),
            })),
        );
    }));
}

fn main() {
    windows::mark_app_started();
    // Relaunched because WebView2 died at launch (see
    // windows::watch_webview_failures): give whatever crashed it, an overlay
    // still hooking processes as the session starts, a moment to settle.
    let recovery = windows::webview_recovery_attempt();
    if recovery > 0 {
        std::thread::sleep(std::time::Duration::from_secs(2 * u64::from(recovery)));
    }
    // Without a working WebView2 Runtime not a single window can be created,
    // so the app would only ever flash a frame and abort (discussion #1907).
    // Fail up front with an actionable dialog instead.
    #[cfg(target_os = "windows")]
    if let Err(err) = tauri::webview_version() {
        crate::windows::show_webview2_broken_dialog(&err.to_string());
        std::process::exit(1);
    }

    let _ = init_tokio_runtime();
    let silently = env::args().any(|arg| arg == "--silently");

    let mut sys = System::new();
    sys.refresh_cpu(); // Refreshing CPU information.
    if let Some(cpu) = sys.cpus().first() {
        let vendor_id = cpu.vendor_id().to_string();
        *CPU_VENDOR.lock() = vendor_id;
    }

    let specta_builder = tauri_specta::Builder::<tauri::Wry>::new()
        .error_handling(tauri_specta::ErrorHandlingMode::Throw)
        .commands(tauri_specta::collect_commands![
            get_config_content,
            get_update_result,
            clear_config_cache,
            show_translator_window_command,
            show_translator_window_with_selected_text_command,
            show_action_manager_window,
            show_history_window,
            show_settings_window_command,
            show_updater_window,
            get_translator_window_always_on_top,
            fetch_stream,
            log_perf_line,
            writing_command,
            write_to_input,
            finish_writing,
            show_writing_indicator,
            hide_writing_indicator,
            get_writing_indicator_pending_lang,
            insert_translation_into_previous_input,
            remember_active_window_command,
            detect_lang,
            screenshot,
            hide_translator_window,
            auto_hide_translator_window,
            hide_inline_lookup_window,
            dismiss_inline_lookup_window,
            fit_inline_lookup,
            set_inline_lookup_pinned,
            show_inline_lookup_window_command,
            expand_inline_lookup,
            get_inline_lookup_shown,
            replace_source_text,
            show_quick_translator_window_command,
            hide_quick_translator_window,
            read_ax_context_narrow,
            read_ax_context_wide,
            start_ocr,
            finish_ocr,
            cut_image,
            recognize_image,
            offer_lookup,
            synthesize_local_tts,
            recover_webview_visibility,
            get_system_accent,
            paint_title_bar,
        ])
        .events(tauri_specta::collect_events![
            CheckUpdateEvent,
            CheckUpdateResultEvent,
            PinnedFromWindowEvent,
            ConfigUpdatedEvent
        ]);

    #[cfg(debug_assertions)]
    specta_builder
        .export(
            Typescript::default().formatter(prettier),
            "../src/tauri/bindings.ts",
        )
        .expect("Failed to export TypeScript bindings");

    let invoke_handler = specta_builder.invoke_handler();
    let specta_builder = Arc::new(specta_builder);

    let specta_builder_setup = specta_builder.clone();

    #[cfg_attr(not(target_os = "macos"), allow(unused_mut))]
    let mut app = tauri::Builder::default()
        .plugin(tauri_plugin_aptabase::Builder::new("A-US-9856842764").build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|_app, argv, _cwd| {
            // A second autostart launch stays silent.
            if argv.iter().any(|arg| arg == "--silently") {
                return;
            }
            // Launching again (desktop shortcut, Start menu) means the user is
            // looking for the app: surface the translator window rather than a
            // toast pointing at a tray icon that may be missing or hidden.
            windows::show_translator_window(false, false, true);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--silently"]),
        ))
        .plugin(tauri_plugin_process::init())
        .setup(move |app| {
            specta_builder_setup.mount_events(app);
            let app_handle = app.handle();
            APP_HANDLE.get_or_init(|| app.handle().clone());
            install_panic_hook(app_handle.clone());
            init_abort_listener(app_handle);
            tray::create_tray(&app_handle)?;
            app_handle.plugin(
                tauri_plugin_global_shortcut::Builder::new()
                    .with_handler(|_, _, event| {
                        if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                            foreground::keep_menus_closed();
                        }
                    })
                    .build(),
            )?;
            app_handle.plugin(tauri_plugin_updater::Builder::new().build())?;
            // create thumb window
            let thumb = windows::get_thumb_window(0, 0);
            windows::watch_webview_failures(&thumb);
            // Pre-create the Quick Translator and writing-indicator panels —
            // but ONLY on macOS. There the raw cocoa msg_send calls (setLevel:,
            // etc.) must run on the AppKit main thread; if we let creation
            // happen lazily inside an async Tauri command (which runs on a
            // tokio worker thread), macOS aborts the process with
            // "Must only be used from the main thread" / EXC_BREAKPOINT.
            //
            // On Windows neither constraint applies, and pre-creating these
            // hidden transparent WebView2 windows kept their renderers
            // compositing at full frame rate from launch, burning CPU while
            // the app idled in the tray (#1883, #1886). They are created
            // lazily on first use instead.
            #[cfg(target_os = "macos")]
            {
                let _ = windows::get_quick_translator_window();
                let _ = windows::get_writing_indicator_window();
            }
            // The popup's page takes a moment to load: have it ready before the
            // first lookup, once the launch itself is over.
            #[cfg(target_os = "windows")]
            std::thread::spawn(|| {
                std::thread::sleep(std::time::Duration::from_secs(3));
                fetch::prepare_client();
                windows::prepare_inline_lookup_window();
            });
            if silently {
                // create translator window
                let window = get_translator_window(false, false, false);
                windows::watch_webview_failures(&window);
                windows::do_hide_translator_window();
                debug_println!("translator window is hidden");
            } else {
                let window = get_translator_window(false, false, false);
                windows::watch_webview_failures(&window);
                window.show().unwrap();
                foreground::bring_to_front(&window);
            }
            if !query_accessibility_permissions() {
                if let Some(window) = app.get_webview_window(TRANSLATOR_WIN_NAME) {
                    window.minimize().unwrap();
                }
                app.notification()
                    .builder()
                    .title("Accessibility permissions")
                    .body("Please grant accessibility permissions to the app")
                    .icon("icon.png")
                    .show()
                    .unwrap();
            }
            std::thread::spawn(move || {
                #[cfg(target_os = "windows")]
                {
                    let server = Server::http("127.0.0.1:62007").unwrap();
                    launch_ipc_server(&server);
                }
                #[cfg(not(target_os = "windows"))]
                {
                    use std::path::Path;
                    let path = Path::new("/tmp/openai-translator.sock");
                    std::fs::remove_file(path).unwrap_or_default();
                    let server = Server::http_unix(path).unwrap();
                    launch_ipc_server(&server);
                }
            });

            // The translator webview stays alive in the tray. Wake its scheduler
            // from the native runtime so it does not depend on webview timers.
            let webdav_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(std::time::Duration::from_secs(30)).await;
                    let _ = webdav_handle.emit_to(TRANSLATOR_WIN_NAME, "webdav-sync-tick", ());
                }
            });

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    // MUST be the async sleep: std::thread::sleep here parks a
                    // tokio runtime worker for 10 minutes, and with enough
                    // concurrently blocked workers every tauri command (all
                    // webview IPC) hangs - the app looks frozen while the UI
                    // process is perfectly healthy.
                    tokio::time::sleep(std::time::Duration::from_secs(60 * 10)).await;
                    if !automatic_update_checks_enabled() {
                        continue;
                    }
                    let builder = handle.updater_builder();
                    let updater = builder.build().unwrap();

                    match updater.check().await {
                        Ok(Some(update)) => {
                            set_update_result(
                                &handle,
                                Some(UpdateResult {
                                    version: update.version,
                                    current_version: update.current_version,
                                    body: update.body,
                                }),
                            );
                            tray::create_tray(&handle).unwrap();
                        }
                        Ok(None) => {
                            let had_update = matches!(*UPDATE_RESULT.lock(), Some(Some(_)));
                            set_update_result(&handle, None);
                            if had_update {
                                tray::create_tray(&handle).unwrap();
                            }
                        }
                        Err(_) => {}
                    }
                }
            });
            let handle = app_handle.clone();
            PinnedFromWindowEvent::listen_any(app_handle, move |event| {
                let pinned = event.payload.pinned();
                ALWAYS_ON_TOP.store(*pinned, Ordering::Release);
                tray::create_tray(&handle).unwrap();
            });

            let handle = app_handle.clone();
            ConfigUpdatedEvent::listen_any(app_handle, move |_event| {
                clear_config_cache();
                tray::create_tray(&handle).unwrap();
                windows::apply_taskbar_setting();
            });
            Ok(())
        })
        .invoke_handler(invoke_handler)
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    #[cfg(target_os = "macos")]
    {
        let config = config::get_config_by_app(app.handle()).unwrap_or_default();
        if config.hide_the_icon_in_the_dock.unwrap_or(true) {
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
        } else {
            app.set_activation_policy(tauri::ActivationPolicy::Regular);
        }
    }

    app.run(|app, event| match event {
        tauri::RunEvent::Exit { .. } => {
            utils::track(app, "app_exited", None);
            app.flush_events_blocking();
        }
        tauri::RunEvent::Ready => {
            utils::track(app, "app_started", None);
            if query_accessibility_permissions() {
                mouse_hook::bind_mouse_hook();
            }
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                if !automatic_update_checks_enabled() {
                    return;
                }
                let builder = handle.updater_builder();
                let updater = builder.build().unwrap();

                match updater.check().await {
                    Ok(Some(update)) => {
                        set_update_result(
                            &handle,
                            Some(UpdateResult {
                                version: update.version,
                                current_version: update.current_version,
                                body: update.body,
                            }),
                        );
                        tray::create_tray(&handle).unwrap();
                        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
                        show_updater_window();
                    }
                    Ok(None) => {
                        let had_update = matches!(*UPDATE_RESULT.lock(), Some(Some(_)));
                        set_update_result(&handle, None);
                        if had_update {
                            tray::create_tray(&handle).unwrap();
                        }
                    }
                    Err(_) => {}
                }
            });
        }
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::CloseRequested { api, .. },
            ..
        } => {
            if label != TRANSLATOR_WIN_NAME {
                return;
            }

            windows::do_hide_translator_window();

            api.prevent_close();
        }
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::Moved(position),
            ..
        } if label == TRANSLATOR_WIN_NAME => {
            windows::remember_translator_window_position(position);
        }
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen {
            has_visible_windows,
            ..
        } => {
            if !has_visible_windows {
                remember_active_window();
                windows::show_translator_window(false, false, false);
            }
        }
        _ => {}
    });
}
