use crate::config;
use crate::foreground::bring_to_front;
use crate::insertion::remember_active_window;
use crate::utils;
use crate::UpdateResult;
use crate::ALWAYS_ON_TOP;
use crate::APP_HANDLE;
use active_win_pos_rs::get_active_window;
#[cfg(target_os = "macos")]
use cocoa::appkit::NSWindow;
use debug_print::debug_println;
use enigo::*;
use mouse_position::mouse_position::Mouse;
use serde_json::json;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{Emitter, Listener, LogicalPosition, Manager, PhysicalPosition, PhysicalSize};
use tauri_plugin_updater::UpdaterExt;
use tauri_specta::Event;
use tokio::time::sleep;

pub const TRANSLATOR_WIN_NAME: &str = "translator";
pub const SETTINGS_WIN_NAME: &str = "settings";
pub const ACTION_MANAGER_WIN_NAME: &str = "action_manager";
pub const UPDATER_WIN_NAME: &str = "updater";
pub const THUMB_WIN_NAME: &str = "thumb";
pub const HISTORY_WIN_NAME: &str = "history";
pub const INLINE_LOOKUP_WIN_NAME: &str = "inline_lookup";
pub const QUICK_TRANSLATOR_WIN_NAME: &str = "quick_translator";
pub const WRITING_INDICATOR_WIN_NAME: &str = "writing_indicator";
#[cfg(any(target_os = "windows", target_os = "macos"))]
pub const SCREENSHOT_WIN_NAME: &str = "screenshot";

/// The monitor the mouse is on.
pub fn get_current_monitor() -> tauri::Monitor {
    let handle = APP_HANDLE.get().unwrap();
    let primary = handle.primary_monitor().ok().flatten();
    let (mouse_x, mouse_y) = get_mouse_location().unwrap();
    let mut mouse = PhysicalPosition::new(mouse_x, mouse_y);
    if cfg!(target_os = "macos") {
        let scale = primary
            .as_ref()
            .map_or(1.0, |monitor| monitor.scale_factor());
        mouse = LogicalPosition::new(mouse_x as f64, mouse_y as f64).to_physical(scale);
    }
    let monitors = handle.available_monitors().unwrap_or_else(|e| {
        eprintln!("Error get available monitors: {}", e);
        Vec::new()
    });
    let has_mouse = |monitor: &&tauri::Monitor| {
        let (position, size) = (monitor.position(), monitor.size());
        (position.x..=position.x + size.width as i32).contains(&mouse.x)
            && (position.y..=position.y + size.height as i32).contains(&mouse.y)
    };
    monitors
        .iter()
        .find(has_mouse)
        .cloned()
        .or(primary)
        .or_else(|| monitors.first().cloned())
        .expect("No current monitor found")
}

pub fn get_mouse_location() -> Result<(i32, i32), String> {
    let position = Mouse::get_mouse_position();
    match position {
        Mouse::Position { x, y } => Ok((x, y)),
        Mouse::Error => Err("Error getting mouse position".to_string()),
    }
}

/// Gives the main window its button on the taskbar, or takes it away. It is
/// built once and then only hidden, so a changed setting has to reach it here.
pub fn apply_taskbar_setting() {
    let hides = config::get_config()
        .ok()
        .and_then(|config| config.hide_the_icon_in_the_dock)
        .unwrap_or(true);
    if let Some(window) = APP_HANDLE
        .get()
        .and_then(|handle| handle.get_webview_window(TRANSLATOR_WIN_NAME))
    {
        let _ = window.set_skip_taskbar(hides);
    }
}

#[tauri::command]
#[specta::specta]
pub fn get_translator_window_always_on_top() -> bool {
    ALWAYS_ON_TOP.load(Ordering::Acquire)
}

#[tauri::command]
#[specta::specta]
pub async fn show_translator_window_with_selected_text_command() {
    // The hotkey and the orb lead to the same lookup; an orb left over from
    // an earlier selection must not linger next to the result.
    crate::mouse_hook::dismiss_orb_now();
    remember_active_window();
    let config = config::get_config().ok();
    let restore_previous_position = config
        .as_ref()
        .and_then(|conf| conf.restore_previous_position)
        .unwrap_or(false);
    let use_compact = config
        .as_ref()
        .and_then(|conf| conf.use_compact_lookup)
        .unwrap_or(true);

    // Reading the selection waits on UI Automation or the target app's copy;
    // keep that wait off the async runtime's worker threads.
    let (selected_text, editable, bounds) = tauri::async_runtime::spawn_blocking(|| {
        let (text, editable) = crate::selection::read_selection();
        let bounds = if text.trim().is_empty() {
            None
        } else {
            crate::selection::selection_anchor()
        };
        (text, editable, bounds)
    })
    .await
    .unwrap_or_default();
    set_source_editable(editable);

    if use_compact && !selected_text.trim().is_empty() {
        // After a keyboard selection the mouse can be anywhere: open the
        // popup at the selection when it is on the cursor's screen.
        let anchor = bounds.and_then(|(x, top, bottom)| {
            let work = get_current_monitor().work_area().clone();
            let (wx, wy) = (work.position.x, work.position.y);
            let (ww, wh) = (work.size.width as i32, work.size.height as i32);
            let on_screen =
                x >= wx && x < wx + ww && bottom > wy && top < wy + wh && bottom - top < wh / 2;
            on_screen.then_some(LookupAnchor {
                x,
                top,
                bottom,
                origin: None,
            })
        });
        open_compact_lookup_at(selected_text, anchor);
        return;
    }

    // Show the translator window only after we've captured the current selection.
    let window = show_translator_window(false, true, true);

    if !selected_text.trim().is_empty() {
        utils::send_text(selected_text);
    }

    if !restore_previous_position {
        position_translator_window_to_cursor(&window);
    }
    focus_translator_window(&window);
    utils::show();
}

fn is_translator_foreground() -> bool {
    match get_active_window() {
        Ok(window) => window.process_id == std::process::id() as u64,
        Err(_) => false,
    }
}

pub fn do_hide_translator_window() {
    if let Some(handle) = APP_HANDLE.get() {
        match handle.get_webview_window(TRANSLATOR_WIN_NAME) {
            Some(window) => {
                flush_translator_window_position();
                #[cfg(not(target_os = "macos"))]
                {
                    window.hide().unwrap();
                }
                #[cfg(target_os = "macos")]
                {
                    tauri::AppHandle::hide(&handle).unwrap();
                    window.hide().unwrap();
                }
            }
            None => {}
        }
    }
}

#[tauri::command]
#[specta::specta]
pub async fn hide_translator_window() {
    do_hide_translator_window();
}

/// The translator window lost the focus and is set to hide then. It stays
/// when another window of ours took the focus: the popup explains a word in
/// it, the settings change what it does.
#[tauri::command]
#[specta::specta]
pub async fn auto_hide_translator_window() {
    if !is_translator_foreground() {
        do_hide_translator_window();
    }
}

pub fn delete_thumb() {
    match APP_HANDLE.get() {
        Some(handle) => match handle.get_webview_window(THUMB_WIN_NAME) {
            Some(window) => {
                window.close().unwrap();
            }
            None => {}
        },
        None => {}
    }
}

pub fn close_thumb() {
    match APP_HANDLE.get() {
        Some(handle) => match handle.get_webview_window(THUMB_WIN_NAME) {
            Some(window) => {
                window
                    .set_position(LogicalPosition::new(-100.0, -100.0))
                    .unwrap();
                window.set_always_on_top(false).unwrap();
                window.hide().unwrap();
                // Shown with a raw ShowWindow, so hide it the same way too.
                #[cfg(target_os = "windows")]
                if let Ok(hwnd) = window.hwnd() {
                    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
                    unsafe {
                        let _ = ShowWindow(windows::Win32::Foundation::HWND(hwnd.0), SW_HIDE);
                    }
                }
                set_webview_visibility(&window, false);
            }
            None => {}
        },
        None => {}
    }
}

/// Logical size of the orb's window: the disc in its middle plus room for
/// its shadow and animations, so nothing is cut off at the window's edge.
pub const THUMB_WINDOW_LOGICAL_SIZE: f64 = 72.0;

/// The orb window's HWND, so the mouse hook's worker can switch its hit
/// testing without a round trip to the main thread. 0: not created yet.
#[cfg(target_os = "windows")]
static THUMB_HWND: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

/// Shows the orb's window at (x, y), `size` square, in physical pixels. It
/// never takes the focus: the app the text was selected in keeps it, so a
/// copy the orb needs later still reaches that app. `from` points from the
/// orb back to the cursor (-1, 0 or 1 per axis), for its entrance.
pub fn show_thumb(x: i32, y: i32, size: i32, from: (i32, i32)) {
    let window = get_thumb_window(x, y);
    set_webview_visibility(&window, true);
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, ShowWindow, HWND_TOPMOST, SWP_NOACTIVATE, SW_SHOWNOACTIVATE,
        };
        if let Ok(hwnd) = window.hwnd() {
            let raw = hwnd.0 as isize;
            THUMB_HWND.store(raw, Ordering::Release);
            // Tauri rewrites the extended styles when it hides the window.
            apply_thumb_ex_style(raw, false);
            let hwnd = windows::Win32::Foundation::HWND(hwnd.0);
            unsafe {
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                // Exact physical bounds: the disc sits in the middle, where
                // the mouse hook expects it, on a monitor of any DPI.
                let _ = SetWindowPos(hwnd, Some(HWND_TOPMOST), x, y, size, size, SWP_NOACTIVATE);
            }
        } else {
            window.show().unwrap();
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = size;
        window.show().unwrap();
    }
    nudge_webview_visibility(&window);
    if let Some(handle) = APP_HANDLE.get() {
        let _ = handle.emit_to(
            THUMB_WIN_NAME,
            "thumb-shown",
            json!({ "fromX": from.0, "fromY": from.1, "speed": crate::config::motion_speed() }),
        );
    }
}

/// Only the orb's disc takes clicks: the rest of its window lets them
/// through to the app underneath. The mouse hook makes the window hit
/// testable while the cursor is over the disc.
pub fn set_thumb_hit_testable(hit_testable: bool) {
    #[cfg(target_os = "windows")]
    {
        let raw = THUMB_HWND.load(Ordering::Acquire);
        if raw != 0 {
            apply_thumb_ex_style(raw, hit_testable);
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = hit_testable;
}

/// Never activated, no taskbar button, and - unless `hit_testable` -
/// transparent to the mouse (`WS_EX_LAYERED | WS_EX_TRANSPARENT`; the
/// WebView still renders in a layered window without layered attributes).
#[cfg(target_os = "windows")]
fn apply_thumb_ex_style(raw: isize, hit_testable: bool) {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };
    let hwnd = windows::Win32::Foundation::HWND(raw as *mut core::ffi::c_void);
    unsafe {
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let mut next = ex | (WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0 | WS_EX_LAYERED.0) as isize;
        if hit_testable {
            next &= !(WS_EX_TRANSPARENT.0 as isize);
        } else {
            next |= WS_EX_TRANSPARENT.0 as isize;
        }
        if next != ex {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
        }
    }
}

pub fn get_thumb_window(x: i32, y: i32) -> tauri::WebviewWindow {
    let handle = APP_HANDLE.get().unwrap();
    let window = match handle.get_webview_window(THUMB_WIN_NAME) {
        Some(window) => {
            debug_println!("Thumb window already exists");
            window.unminimize().unwrap();
            window.set_always_on_top(true).unwrap();
            window
        }
        None => {
            debug_println!("Thumb window does not exist");
            #[cfg_attr(not(target_os = "windows"), allow(unused_mut))]
            let mut builder = tauri::WebviewWindowBuilder::new(
                handle,
                THUMB_WIN_NAME,
                tauri::WebviewUrl::App("src/tauri/index.html".into()),
            )
            .fullscreen(false)
            .focused(false)
            .inner_size(THUMB_WINDOW_LOGICAL_SIZE, THUMB_WINDOW_LOGICAL_SIZE)
            .visible(false)
            .resizable(false)
            .skip_taskbar(true)
            .minimizable(false)
            .maximizable(false)
            .closable(false)
            .decorations(false)
            .transparent(true);

            #[cfg(target_os = "windows")]
            {
                builder = builder.shadow(false);
            }

            let window = checked_build(builder);
            #[cfg(target_os = "windows")]
            {
                // use SetWindowLongPtrW in tao page to disable minimize, maximize and close buttons
                use windows::Win32::UI::WindowsAndMessaging::{
                    GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, GWL_STYLE, WS_EX_NOACTIVATE,
                    WS_EX_TOOLWINDOW, WS_POPUP,
                };
                // Tauri's hwnd() comes from its own `windows` version, which may differ from ours.
                let hwnd = windows::Win32::Foundation::HWND(window.hwnd().unwrap().0);
                unsafe {
                    let style: u32 = WS_POPUP.0;
                    SetWindowLongPtrW(hwnd, GWL_STYLE, style as isize);
                    // Clicking the orb must not take the focus from the app
                    // the text was selected in.
                    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                    SetWindowLongPtrW(
                        hwnd,
                        GWL_EXSTYLE,
                        ex_style | (WS_EX_NOACTIVATE.0 | WS_EX_TOOLWINDOW.0) as isize,
                    );
                }
                window
                    .set_size(tauri::LogicalSize {
                        width: THUMB_WINDOW_LOGICAL_SIZE,
                        height: THUMB_WINDOW_LOGICAL_SIZE,
                    })
                    .unwrap();
            }
            post_process_window(&window);
            set_webview_visibility(&window, false);

            window.unminimize().unwrap();
            window.set_always_on_top(true).unwrap();

            window
        }
    };

    if cfg!(target_os = "macos") {
        window
            .set_position(LogicalPosition::new(x as f64, y as f64))
            .unwrap();
    } else {
        window.set_position(PhysicalPosition::new(x, y)).unwrap();
    }

    window
}

pub fn post_process_window<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>) {
    window.set_visible_on_all_workspaces(true).unwrap();

    let _ = window.current_monitor();

    #[cfg(target_os = "macos")]
    {
        use cocoa::appkit::NSWindowCollectionBehavior;
        use cocoa::base::id;

        let ns_win = window.ns_window().unwrap() as id;

        unsafe {
            // Disable the automatic creation of "Show Tab Bar" etc menu items on macOS
            NSWindow::setAllowsAutomaticWindowTabbing_(ns_win, cocoa::base::NO);

            let mut collection_behavior = ns_win.collectionBehavior();
            collection_behavior |=
                NSWindowCollectionBehavior::NSWindowCollectionBehaviorCanJoinAllSpaces;

            ns_win.setCollectionBehavior_(collection_behavior);
        }
    }
}

/// Tauri/wry never propagate native window visibility to the WebView2
/// controller on Windows: a window created with `.visible(false)` — or hidden
/// later via `window.hide()` — keeps `ICoreWebView2Controller.IsVisible ==
/// TRUE`, so its renderer keeps compositing frames. For the transparent,
/// always-alive panel windows (Quick Translator, writing indicator) that
/// meant constant WebView2 CPU usage while the app sat idle in the tray
/// (#1883, #1886). Explicitly sync the controller whenever those panels are
/// created hidden, shown, or hidden again.
#[cfg(target_os = "windows")]
pub fn set_webview_visibility(window: &tauri::WebviewWindow, visible: bool) {
    let _ = window.with_webview(move |webview| unsafe {
        let _ = webview.controller().SetIsVisible(visible);
    });
}

#[cfg(not(target_os = "windows"))]
pub fn set_webview_visibility(_window: &tauri::WebviewWindow, _visible: bool) {}

static APP_STARTED: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

/// Called first thing in `main`.
pub fn mark_app_started() {
    APP_STARTED.get_or_init(std::time::Instant::now);
}

const WEBVIEW_RECOVERY_ARG: &str = "--webview-recovery=";
/// Relaunches in a row, each soon after the last, before the app gives up.
const MAX_WEBVIEW_RECOVERIES: u32 = 3;

/// How many times in a row the app has relaunched itself after WebView2 died
/// (0 for a normal launch).
pub fn webview_recovery_attempt() -> u32 {
    std::env::args()
        .find_map(|arg| arg.strip_prefix(WEBVIEW_RECOVERY_ARG)?.parse().ok())
        .unwrap_or(0)
}

/// WebView2's browser process can die under the app: at sign-in, RivaTuner
/// Statistics Server (MSI Afterburner's overlay) injected RTSSHooks64.dll into
/// it and crashed it. Every webview of the app goes with it - the orb never
/// shows again and any window opens as a blank white frame - and an
/// environment cannot be revived in place, so the app relaunches itself with
/// the same arguments. A renderer that dies on its own only reloads its page.
#[cfg(target_os = "windows")]
pub fn watch_webview_failures(window: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
        COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE,
    };
    use webview2_com::ProcessFailedEventHandler;

    let label = window.label().to_string();
    let _ = window.with_webview(move |webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        let handler = ProcessFailedEventHandler::create(Box::new(move |sender, args| {
            let Some(args) = args else {
                return Ok(());
            };
            let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
            args.ProcessFailedKind(&mut kind)?;
            if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED {
                eprintln!("WebView2 browser process exited under {label}");
                relaunch_after_webview_failure();
            } else if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED
                || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_UNRESPONSIVE
            {
                eprintln!("WebView2 renderer of {label} failed, reloading");
                if let Some(sender) = sender {
                    let _ = sender.Reload();
                }
            }
            Ok(())
        }));
        let mut token = 0i64;
        if let Err(e) = core.add_ProcessFailed(&handler, &mut token) {
            eprintln!("cannot watch WebView2 failures: {e:?}");
        }
    });
}

#[cfg(not(target_os = "windows"))]
pub fn watch_webview_failures(_window: &tauri::WebviewWindow) {}

/// Relaunches the app after its WebView2 browser process died. A relaunch
/// that dies again within a minute counts up; after MAX_WEBVIEW_RECOVERIES of
/// those the app stays as it is and says why, instead of looping.
#[cfg(target_os = "windows")]
fn relaunch_after_webview_failure() {
    use std::sync::atomic::AtomicBool;
    use tauri_plugin_notification::NotificationExt;

    static RELAUNCHING: AtomicBool = AtomicBool::new(false);
    if RELAUNCHING.swap(true, Ordering::AcqRel) {
        return;
    }
    let Some(handle) = APP_HANDLE.get() else {
        return;
    };
    let soon = APP_STARTED
        .get()
        .is_some_and(|started| started.elapsed() < Duration::from_secs(60));
    let attempt = if soon {
        webview_recovery_attempt() + 1
    } else {
        1
    };
    if attempt > MAX_WEBVIEW_RECOVERIES {
        let _ = handle
            .notification()
            .builder()
            .title("NextAI Translator")
            .body("WebView2 keeps crashing at launch, so the app stopped restarting itself. An overlay or injection tool (such as RivaTuner Statistics Server) may be hooking msedgewebview2.exe: exclude it there, then start the app again.")
            .show();
        return;
    }
    let mut args: Vec<std::ffi::OsString> = std::env::args_os()
        .skip(1)
        .filter(|arg| !arg.to_string_lossy().starts_with(WEBVIEW_RECOVERY_ARG))
        .collect();
    args.push(format!("{WEBVIEW_RECOVERY_ARG}{attempt}").into());
    // The new instance must not find this one's single-instance lock and hand
    // itself over to a process on its way out.
    tauri_plugin_single_instance::destroy(handle);
    handle.cleanup_before_exit();
    match std::env::current_exe() {
        Ok(exe) => {
            if let Err(e) = std::process::Command::new(exe).args(args).spawn() {
                eprintln!("cannot relaunch after WebView2 died: {e}");
            }
        }
        Err(e) => eprintln!("cannot relaunch after WebView2 died: {e}"),
    }
    std::process::exit(0);
}

// A broken WebView2 Runtime (Windows' registry says it is installed but its
// files are gone, so its own installer refuses to repair it - see discussion
// #1907) used to surface as an unwrap panic on the first webview build: the
// window frame flashed and the process aborted with 0xc0000409 before any UI
// existed, at every launch, across reinstalls. Explain and point at the
// repair download instead.
#[cfg(target_os = "windows")]
pub fn show_webview2_broken_dialog(detail: &str) {
    use windows::core::PCWSTR;
    use windows::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDOK, MB_ICONERROR, MB_OKCANCEL, MB_SETFOREGROUND,
    };

    let encode = |s: &str| {
        s.encode_utf16()
            .chain(std::iter::once(0))
            .collect::<Vec<u16>>()
    };
    let text = encode(&format!(
        "NextAI Translator cannot start because the Microsoft Edge WebView2 Runtime on this computer is missing or broken.\n\nClick OK to open the WebView2 download page, run the installer as administrator, then start NextAI Translator again.\n\nTechnical detail: {detail}"
    ));
    let caption = encode("NextAI Translator");
    let pressed = unsafe {
        MessageBoxW(
            None,
            PCWSTR(text.as_ptr()),
            PCWSTR(caption.as_ptr()),
            MB_OKCANCEL | MB_ICONERROR | MB_SETFOREGROUND,
        )
    };
    if pressed == IDOK {
        let _ = std::process::Command::new("rundll32")
            .args([
                "url.dll,FileProtocolHandler",
                "https://developer.microsoft.com/microsoft-edge/webview2/",
            ])
            .spawn();
    }
}

/// RPC_E_DISCONNECTED: what creating a webview fails with while a browser
/// process of another runtime version holds the user data folder.
#[cfg(any(target_os = "windows", test))]
const WEBVIEW_VERSION_CONFLICT: &str = "0x80010108";

/// Whether a failed webview build is worth a relaunch. With other windows up
/// the runtime evidently works, so a fresh process gets over it; at launch
/// only the version conflict passes by itself, once the old browser process is
/// gone. Anything else there is a runtime that really is missing or broken.
#[cfg(any(target_os = "windows", test))]
fn webview_failure_is_recoverable(has_windows: bool, detail: &str) -> bool {
    has_windows || detail.contains(WEBVIEW_VERSION_CONFLICT)
}

fn handle_webview_build_failure(e: &tauri::Error) -> ! {
    #[cfg(target_os = "windows")]
    {
        let detail = e.to_string();
        eprintln!("cannot create a webview: {detail}");
        if let Some(handle) = APP_HANDLE.get() {
            let has_windows = !handle.webview_windows().is_empty();
            if webview_failure_is_recoverable(has_windows, &detail) {
                // Does not come back, unless it gave up after several
                // relaunches in a row.
                let (tx, rx) = std::sync::mpsc::channel();
                let _ = handle.run_on_main_thread(move || {
                    relaunch_after_webview_failure();
                    let _ = tx.send(());
                });
                let _ = rx.recv_timeout(Duration::from_secs(10));
            }
        }
        show_webview2_broken_dialog(&detail);
        std::process::exit(1);
    }
    #[cfg(not(target_os = "windows"))]
    panic!("failed to create webview window: {e}");
}

/// The WebView2 environment the app's windows already run in, if there is one.
///
/// Left to itself every window makes its own environment, which picks the
/// newest runtime installed at that moment. Windows updates the runtime in the
/// background, and the user data folder belongs to one browser process of one
/// version, so the first window created after such an update failed with
/// RPC_E_DISCONNECTED - usually the popup, which is created on first use.
/// Sharing the environment keeps the whole app on the version it started with;
/// the next launch picks up the new one.
#[cfg(target_os = "windows")]
fn shared_webview_environment(
) -> Option<webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment> {
    // Only ever moved between threads: the main thread takes the reference and
    // hands it back to itself through the window builder.
    struct Environment(webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Environment);
    unsafe impl Send for Environment {}

    let windows = APP_HANDLE.get()?.webview_windows();
    windows.values().find_map(|window| {
        let (tx, rx) = std::sync::mpsc::channel();
        window
            .with_webview(move |webview| {
                let _ = tx.send(Environment(webview.environment()));
            })
            .ok()?;
        let Environment(environment) = rx.recv_timeout(Duration::from_secs(5)).ok()?;
        Some(environment)
    })
}

pub fn checked_build<R: tauri::Runtime, M: tauri::Manager<R>>(
    builder: tauri::WebviewWindowBuilder<'_, R, M>,
) -> tauri::WebviewWindow<R> {
    #[cfg(target_os = "windows")]
    let builder = match shared_webview_environment() {
        Some(environment) => builder.with_environment(environment),
        None => builder,
    };
    match builder.build() {
        Ok(window) => window,
        Err(e) => handle_webview_build_failure(&e),
    }
}

/// Low enough for the translator window to fit, and stay resizable, on a short or highly scaled
/// screen (#1984).
const TRANSLATOR_MIN_HEIGHT: f64 = 400.0;

/// Shrinks a window that is taller or wider than its monitor's work area, so that no edge sits
/// under the taskbar or off the screen, where it could not be dragged (#1984).
fn fit_window_to_work_area<R: tauri::Runtime>(window: &tauri::WebviewWindow<R>) {
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let (Ok(outer), Ok(inner)) = (window.outer_size(), window.inner_size()) else {
        return;
    };
    let work_area = monitor.work_area().size;
    let frame_width = outer.width.saturating_sub(inner.width);
    let frame_height = outer.height.saturating_sub(inner.height);
    let width = inner.width.min(work_area.width.saturating_sub(frame_width));
    let height = inner
        .height
        .min(work_area.height.saturating_sub(frame_height));
    if (width, height) != (inner.width, inner.height) {
        if let Err(e) = window.set_size(PhysicalSize::new(width, height)) {
            eprintln!("Error fitting the window to the screen: {}", e);
        }
    }
}

pub fn build_window<'a, R: tauri::Runtime, M: tauri::Manager<R>>(
    builder: tauri::WebviewWindowBuilder<'a, R, M>,
) -> tauri::WebviewWindow<R> {
    #[cfg(target_os = "macos")]
    {
        let window = checked_build(
            builder
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true)
                .transparent(true),
        );

        post_process_window(&window);

        window
    }

    #[cfg(not(target_os = "macos"))]
    {
        let window = checked_build(builder.transparent(true).decorations(true));

        post_process_window(&window);

        window
    }
}

#[tauri::command]
#[specta::specta]
pub async fn show_translator_window_command() {
    remember_active_window();
    show_translator_window(false, false, true);
}

/// WKWebView tracks page visibility from view/window state; after a
/// hide() -> show() cycle this can desync, leaving the page believing it
/// is hidden (rendering paused, timers throttled, process eventually
/// suspended) while the window is visibly on screen - the UI then looks
/// frozen. Toggling the view's hidden flag forces WebKit to re-evaluate.
///
/// Hiding the first responder hands first-responder status to its next
/// valid key view, and the webview has none, so the window itself is left
/// as first responder and unhiding does not give it back. Keystrokes then
/// stop reaching the page: the input looks focused but typing does nothing
/// until the user clicks it (#1915). Hand first responder back afterwards.
#[cfg(target_os = "macos")]
pub fn nudge_webview_visibility(window: &tauri::WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe {
        use cocoa::base::{id, nil, BOOL, NO, YES};
        use objc::{msg_send, sel, sel_impl};
        let wv = webview.inner() as id;
        let _: () = msg_send![wv, setHidden: YES];
        let _: () = msg_send![wv, setHidden: NO];
        let ns_window: id = msg_send![wv, window];
        if ns_window != nil {
            let first_responder: id = msg_send![ns_window, firstResponder];
            if first_responder == nil || first_responder == ns_window {
                let _: BOOL = msg_send![ns_window, makeFirstResponder: wv];
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub fn nudge_webview_visibility(_window: &tauri::WebviewWindow) {}

/// Self-healing hook for the page-side visibility watchdog: when a page
/// believes it is hidden but its window is actually (at least partially)
/// visible on screen, force WebKit to re-evaluate. WebKit's own recovery
/// notification is unreliable after occlusion/raise cycles, which left
/// pages permanently throttled (frozen rendering, crawling async work)
/// while sitting right in front of the user.
#[tauri::command]
#[specta::specta]
pub fn recover_webview_visibility(window: tauri::WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        let w = window.clone();
        let _ = window.run_on_main_thread(move || {
            use cocoa::base::id;
            use objc::{msg_send, sel, sel_impl};
            const NS_WINDOW_OCCLUSION_STATE_VISIBLE: u64 = 1 << 1;
            if let Ok(ns_win) = w.ns_window() {
                let occlusion: u64 = unsafe { msg_send![ns_win as id, occlusionState] };
                if occlusion & NS_WINDOW_OCCLUSION_STATE_VISIBLE == 0 {
                    // The window really is fully occluded or hidden; the
                    // page's hidden state is correct.
                    return;
                }
            }
            nudge_webview_visibility(&w);
        });
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = window;
    }
}

pub fn show_translator_window(
    center: bool,
    to_mouse_position: bool,
    set_focus: bool,
) -> tauri::WebviewWindow {
    let window = get_translator_window(center, to_mouse_position, set_focus);
    window.show().unwrap();
    nudge_webview_visibility(&window);
    if set_focus {
        // An accessory app cannot reliably raise its windows above other
        // apps' windows on macOS 14+ (cooperative activation may be
        // refused), so a summoned window could stay buried under the window
        // stack - looking frozen. Temporarily float it to guarantee it
        // surfaces, then restore the user's pin preference.
        let _ = window.set_always_on_top(true);
        if !ALWAYS_ON_TOP.load(Ordering::Acquire) {
            let w = window.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(1500));
                if !ALWAYS_ON_TOP.load(Ordering::Acquire) {
                    let _ = w.set_always_on_top(false);
                }
            });
        }
    }
    // On macOS 14+, cooperative activation can silently refuse to activate
    // an accessory app: the window is on screen but never becomes key, so
    // every click and keystroke goes nowhere and the UI appears frozen.
    // Explicitly activate the app and make the window key.
    #[cfg(target_os = "macos")]
    if set_focus {
        let w = window.clone();
        let _ = window.run_on_main_thread(move || unsafe {
            use cocoa::appkit::NSApp;
            use cocoa::base::{id, nil, YES};
            use objc::{msg_send, sel, sel_impl};

            let app: id = NSApp();
            // The modern cooperative request first, then the legacy forced
            // variant as a fallback for systems where cooperation is refused.
            let _: () = msg_send![app, activate];
            let _: () = msg_send![app, activateIgnoringOtherApps: YES];
            if let Ok(ns_win) = w.ns_window() {
                let _: () = msg_send![ns_win as id, makeKeyAndOrderFront: nil];
            }
        });
    }
    window
}

fn position_translator_window_to_cursor(window: &tauri::WebviewWindow) {
    let current_monitor = get_current_monitor();
    let mouse_position = get_mouse_location();
    let window_physical_size = window.outer_size();
    if mouse_position.is_err() || window_physical_size.is_err() {
        return;
    }
    let (mouse_logical_x, mouse_logical_y) = mouse_position.unwrap();
    let window_physical_size = window_physical_size.unwrap();
    let scale_factor = window.scale_factor().unwrap_or(1.0);
    let mut mouse_physical_position = PhysicalPosition::new(mouse_logical_x, mouse_logical_y);
    if cfg!(target_os = "macos") {
        mouse_physical_position =
            LogicalPosition::new(mouse_logical_x as f64, mouse_logical_y as f64)
                .to_physical(scale_factor);
    }

    let monitor_physical_size = current_monitor.size();
    let monitor_physical_position = current_monitor.position();

    let mut window_physical_position = mouse_physical_position;
    if window_physical_position.x < monitor_physical_position.x {
        window_physical_position.x = monitor_physical_position.x;
    }
    if window_physical_position.y < monitor_physical_position.y {
        window_physical_position.y = monitor_physical_position.y;
    }
    if window_physical_position.x + (window_physical_size.width as i32)
        > monitor_physical_position.x + (monitor_physical_size.width as i32)
    {
        window_physical_position.x = monitor_physical_position.x
            + (monitor_physical_size.width as i32)
            - (window_physical_size.width as i32);
    }
    if window_physical_position.y + (window_physical_size.height as i32)
        > monitor_physical_position.y + (monitor_physical_size.height as i32)
    {
        window_physical_position.y = monitor_physical_position.y
            + (monitor_physical_size.height as i32)
            - (window_physical_size.height as i32);
    }

    if let Err(e) = window.set_position(window_physical_position) {
        eprintln!("Error setting translator window position: {}", e);
    }
}

fn focus_translator_window(window: &tauri::WebviewWindow) {
    if let Err(e) = window.unminimize() {
        eprintln!("Error unminimizing translator window: {}", e);
    }

    bring_to_front(window);

    let should_restore_on_top = !ALWAYS_ON_TOP.load(Ordering::Acquire);
    if let Err(e) = window.set_always_on_top(true) {
        eprintln!("Error enabling always on top for translator window: {}", e);
        return;
    }

    if should_restore_on_top {
        if let Err(e) = window.set_always_on_top(false) {
            eprintln!(
                "Error disabling temporary always on top for translator window: {}",
                e
            );
        }
    }
}

const TRANSLATOR_POSITION_FILE: &str = "translator-window-position.json";

/// The translator window's latest position and when it got there, waiting to
/// be written to disk.
static PENDING_TRANSLATOR_POSITION: parking_lot::Mutex<
    Option<(PhysicalPosition<i32>, std::time::Instant)>,
> = parking_lot::Mutex::new(None);
static TRANSLATOR_POSITION_SAVER_RUNNING: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

fn translator_position_path() -> Option<std::path::PathBuf> {
    let dir = APP_HANDLE
        .get()?
        .path()
        .resolve(
            "xyz.yetone.apps.openai-translator",
            tauri::path::BaseDirectory::Config,
        )
        .ok()?;
    Some(dir.join(TRANSLATOR_POSITION_FILE))
}

/// Remembers where the translator window is, so that with "Fixed Position"
/// on it reopens there after the app is quit and started again. A drag sends
/// a stream of moves; the position is written once the window has been still
/// for half a second.
pub fn remember_translator_window_position(position: PhysicalPosition<i32>) {
    *PENDING_TRANSLATOR_POSITION.lock() = Some((position, std::time::Instant::now()));
    if TRANSLATOR_POSITION_SAVER_RUNNING.swap(true, Ordering::AcqRel) {
        return;
    }
    std::thread::spawn(|| {
        let position = loop {
            std::thread::sleep(Duration::from_millis(250));
            let mut pending = PENDING_TRANSLATOR_POSITION.lock();
            match *pending {
                Some((_, moved_at)) if moved_at.elapsed() < Duration::from_millis(500) => {}
                _ => {
                    TRANSLATOR_POSITION_SAVER_RUNNING.store(false, Ordering::Release);
                    break pending.take().map(|(position, _)| position);
                }
            }
        };
        let Some(position) = position else { return };
        // Only where the user put it: Windows moves a minimized window to
        // (-32000, -32000), and moves hidden windows around while displays
        // come and go, e.g. while signing in (#1986).
        let user_placed = APP_HANDLE
            .get()
            .and_then(|handle| handle.get_webview_window(TRANSLATOR_WIN_NAME))
            .map(|window| {
                window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
            })
            .unwrap_or(false);
        if user_placed {
            write_translator_window_position(position);
        }
    });
}

fn write_translator_window_position(position: PhysicalPosition<i32>) {
    if position.x <= -32000 || position.y <= -32000 {
        return;
    }
    let Some(path) = translator_position_path() else {
        return;
    };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let content = json!({ "x": position.x, "y": position.y }).to_string();
    if let Err(e) = std::fs::write(&path, content) {
        eprintln!("Error saving translator window position: {}", e);
    }
}

/// Writes a move that is still waiting out its half second, before the window
/// is hidden and such moves stop counting.
pub fn flush_translator_window_position() {
    let pending = PENDING_TRANSLATOR_POSITION.lock().take();
    if let Some((position, _)) = pending {
        write_translator_window_position(position);
    }
}

/// The saved translator window position, if its title bar would still be on
/// a connected display, moved as needed to bring the whole window inside that
/// display's work area (#1986).
fn saved_translator_window_position(
    window: &tauri::WebviewWindow,
) -> Option<PhysicalPosition<i32>> {
    let content = std::fs::read_to_string(translator_position_path()?).ok()?;
    let value: serde_json::Value = serde_json::from_str(&content).ok()?;
    let x = i32::try_from(value.get("x")?.as_i64()?).ok()?;
    let y = i32::try_from(value.get("y")?.as_i64()?).ok()?;
    let (title_x, title_y) = (x.saturating_add(60), y.saturating_add(10));
    let monitors = window.available_monitors().ok()?;
    let monitor = monitors.iter().find(|monitor| {
        let origin = monitor.position();
        let size = monitor.size();
        title_x >= origin.x
            && title_y >= origin.y
            && title_x < origin.x + size.width as i32
            && title_y < origin.y + size.height as i32
    })?;
    let area = monitor.work_area();
    let size = window.outer_size().ok()?;
    let clamp = |at: i32, length: u32, start: i32, room: u32| {
        // Windows draws a few pixels of invisible resize border around the frame,
        // so a window flush with a screen edge sits slightly past it; leave that be.
        let slack = 8;
        let end = start + room as i32 - length as i32 + slack;
        at.min(end).max(start - slack)
    };
    Some(PhysicalPosition::new(
        clamp(x, size.width, area.position.x, area.size.width),
        clamp(y, size.height, area.position.y, area.size.height),
    ))
}

fn restore_translator_window_position(window: &tauri::WebviewWindow) {
    if let Some(position) = saved_translator_window_position(window) {
        if let Err(e) = window.set_position(position) {
            eprintln!("Error restoring translator window position: {}", e);
        }
    }
}

pub fn get_translator_window(
    center: bool,
    to_mouse_position: bool,
    set_focus: bool,
) -> tauri::WebviewWindow {
    let current_monitor = get_current_monitor();
    let handle = APP_HANDLE.get().unwrap();
    let restore_previous_position = match config::get_config() {
        Ok(config) => config.restore_previous_position.unwrap_or(false),
        Err(e) => {
            eprintln!("Error getting config: {}", e);
            false
        }
    };
    let window = match handle.get_webview_window(TRANSLATOR_WIN_NAME) {
        Some(window) => {
            // The system may have moved the window while it was hidden (#1986).
            if restore_previous_position && !window.is_visible().unwrap_or(true) {
                restore_translator_window_position(&window);
            }
            window.unminimize().unwrap();
            if set_focus {
                bring_to_front(&window);
            }
            window
        }
        None => {
            let config = config::get_config_by_app(handle).unwrap();

            let builder = tauri::WebviewWindowBuilder::new(
                handle,
                TRANSLATOR_WIN_NAME,
                tauri::WebviewUrl::App("src/tauri/index.html".into()),
            )
            .title("NextAI Translator")
            // Pictures and texts are dropped into the page, which hears of
            // it only without Tauri's own handler.
            .disable_drag_drop_handler()
            .fullscreen(false)
            .inner_size(620.0, 700.0)
            .min_inner_size(540.0, TRANSLATOR_MIN_HEIGHT)
            .resizable(true)
            .skip_taskbar(config.hide_the_icon_in_the_dock.unwrap_or(true))
            .visible(false)
            .focused(false);

            let window = build_window(builder);
            fit_window_to_work_area(&window);
            if restore_previous_position {
                restore_translator_window_position(&window);
            }
            window
        }
    };

    if restore_previous_position {
        debug_println!("Restoring previous position");
        if !cfg!(target_os = "macos") {
            window.unminimize().unwrap();
        }
    } else if to_mouse_position {
        debug_println!("Setting position to mouse position");
        let (mouse_logical_x, mouse_logical_y): (i32, i32) = get_mouse_location().unwrap();
        let window_physical_size = window.outer_size().unwrap();
        let scale_factor = window.scale_factor().unwrap_or(1.0);
        let mut mouse_physical_position = PhysicalPosition::new(mouse_logical_x, mouse_logical_y);
        if cfg!(target_os = "macos") {
            mouse_physical_position =
                LogicalPosition::new(mouse_logical_x as f64, mouse_logical_y as f64)
                    .to_physical(scale_factor);
        }

        // Keep the window inside the work area, so its bottom edge never lands under the taskbar
        // or the Dock, where it could not be dragged (#1984).
        let monitor_physical_size = &current_monitor.work_area().size;
        let monitor_physical_position = &current_monitor.work_area().position;

        let mut window_physical_position = mouse_physical_position;
        if mouse_physical_position.x + (window_physical_size.width as i32)
            > monitor_physical_position.x + (monitor_physical_size.width as i32)
        {
            window_physical_position.x = monitor_physical_position.x
                + (monitor_physical_size.width as i32)
                - (window_physical_size.width as i32);
        }
        if mouse_physical_position.y + (window_physical_size.height as i32)
            > monitor_physical_position.y + (monitor_physical_size.height as i32)
        {
            window_physical_position.y = monitor_physical_position.y
                + (monitor_physical_size.height as i32)
                - (window_physical_size.height as i32);
        }
        if !cfg!(target_os = "macos") {
            window.unminimize().unwrap();
        }
        debug_println!("Mouse physical position: {:?}", mouse_physical_position);
        debug_println!("Monitor physical size: {:?}", monitor_physical_size);
        debug_println!("Monitor physical position: {:?}", monitor_physical_position);
        debug_println!("Window physical size: {:?}", window_physical_size);
        debug_println!("Window physical position: {:?}", window_physical_position);
        window.set_position(window_physical_position).unwrap();
    } else if center {
        if !cfg!(target_os = "macos") {
            window.unminimize().unwrap();
        }
        window.center().unwrap();
    }

    window
}

#[tauri::command]
#[specta::specta]
pub async fn show_action_manager_window() {
    let window = get_action_manager_window();
    window.center().unwrap();
    window.show().unwrap();
    nudge_webview_visibility(&window);
}

pub fn get_action_manager_window() -> tauri::WebviewWindow {
    let handle = APP_HANDLE.get().unwrap();
    let window = match handle.get_webview_window(ACTION_MANAGER_WIN_NAME) {
        Some(window) => {
            window.unminimize().unwrap();
            bring_to_front(&window);
            window
        }
        None => {
            let builder = tauri::WebviewWindowBuilder::new(
                handle,
                ACTION_MANAGER_WIN_NAME,
                tauri::WebviewUrl::App("src/tauri/index.html".into()),
            )
            .title("NextAI Translator Action Manager")
            .fullscreen(false)
            .inner_size(700.0, 700.0)
            .min_inner_size(660.0, 600.0)
            .resizable(true)
            .skip_taskbar(true)
            .focused(true);

            return build_window(builder);
        }
    };

    window
}

/// Brings an open window to the front where it already is.
fn raise_window(window: &tauri::WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    bring_to_front(&window);
    nudge_webview_visibility(window);
}

/// A new window is built hidden and its page shows it once it has rendered and been put in place,
/// so it never flashes up blank (white) at one spot and then jumps to another (#1997). When the page
/// has shown it, wake its webview as `raise_window` does; should the page never get that far, show
/// the window anyway after a moment.
fn show_when_rendered(window: &tauri::WebviewWindow) {
    let window = window.clone();
    std::thread::spawn(move || {
        let step = std::time::Duration::from_millis(50);
        for _ in 0..60 {
            std::thread::sleep(step);
            match window.is_visible() {
                Ok(true) => {
                    nudge_webview_visibility(&window);
                    return;
                }
                Ok(false) => {}
                // The window was closed before it was shown.
                Err(_) => return,
            }
        }
        raise_window(&window);
    });
}

#[tauri::command]
#[specta::specta]
pub async fn show_history_window() {
    let handle = APP_HANDLE.get().unwrap();
    if let Some(window) = handle.get_webview_window(HISTORY_WIN_NAME) {
        raise_window(&window);
        return;
    }
    let builder = tauri::WebviewWindowBuilder::new(
        handle,
        HISTORY_WIN_NAME,
        tauri::WebviewUrl::App("src/tauri/index.html".into()),
    )
    .title("NextAI Translator History")
    .fullscreen(false)
    .inner_size(760.0, 720.0)
    .min_inner_size(660.0, 600.0)
    .resizable(true)
    .skip_taskbar(true)
    .visible(false)
    .focused(true);
    // The page restores the size and place it was last left at, then shows it.
    let window = build_window(builder);
    show_when_rendered(&window);
}

#[tauri::command]
#[specta::specta]
pub async fn show_settings_window_command() {
    show_settings_window();
}

pub fn show_settings_window() {
    let handle = APP_HANDLE.get().unwrap();
    if let Some(window) = handle.get_webview_window(SETTINGS_WIN_NAME) {
        raise_window(&window);
        return;
    }
    let builder = tauri::WebviewWindowBuilder::new(
        handle,
        SETTINGS_WIN_NAME,
        tauri::WebviewUrl::App("src/tauri/index.html".into()),
    )
    .title("NextAI Translator 设置")
    .fullscreen(false)
    .inner_size(840.0, 700.0)
    .min_inner_size(700.0, 520.0)
    .resizable(true)
    .skip_taskbar(true)
    .visible(false)
    .focused(true);
    let window = build_window(builder);
    fit_window_to_work_area(&window);
    let _ = window.center();
    show_when_rendered(&window);
}

#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, specta::Type, tauri_specta::Event)]
pub struct CheckUpdateResultEvent(UpdateResult);

#[derive(serde::Serialize, serde::Deserialize, Debug, Clone, specta::Type, tauri_specta::Event)]
pub struct CheckUpdateEvent;

#[tauri::command]
#[specta::specta]
pub fn show_updater_window() {
    let window = get_updater_window();
    window.center().unwrap();
    window.show().unwrap();
    nudge_webview_visibility(&window);

    let handle = APP_HANDLE.get().unwrap();
    CheckUpdateEvent::listen(handle, move |event| {
        let window_clone = window.clone();
        tauri::async_runtime::spawn(async move {
            let builder = handle.updater_builder();
            let updater = builder.build().unwrap();

            match updater.check().await {
                Ok(Some(update)) => {
                    CheckUpdateResultEvent(UpdateResult {
                        version: update.version,
                        current_version: update.current_version,
                        body: update.body,
                    })
                    .emit(handle)
                    .unwrap();
                }
                Ok(None) => {
                    handle
                        .emit(
                            "update_result",
                            json!({
                                "result": None::<UpdateResult>
                            }),
                        )
                        .unwrap();
                }
                Err(_) => {}
            }
            window_clone.unlisten(event.id)
        });
    });
}

pub fn get_updater_window() -> tauri::WebviewWindow {
    let handle = APP_HANDLE.get().unwrap();
    let window = match handle.get_webview_window(UPDATER_WIN_NAME) {
        Some(window) => {
            window.unminimize().unwrap();
            bring_to_front(&window);
            window
        }
        None => {
            let builder = tauri::WebviewWindowBuilder::new(
                handle,
                UPDATER_WIN_NAME,
                tauri::WebviewUrl::App("src/tauri/index.html".into()),
            )
            .title("NextAI Translator Updater")
            .fullscreen(false)
            .inner_size(500.0, 500.0)
            .min_inner_size(200.0, 200.0)
            .resizable(true)
            .skip_taskbar(true)
            .focused(true);

            return build_window(builder);
        }
    };

    window
}

pub fn get_inline_lookup_window() -> tauri::WebviewWindow {
    // The first lookup can come while the window is being prepared.
    static CREATION: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _creation = CREATION.lock();
    let handle = APP_HANDLE.get().unwrap();
    let window = match handle.get_webview_window(INLINE_LOOKUP_WIN_NAME) {
        Some(window) => {
            window.unminimize().unwrap();
            window
        }
        None => {
            // The width the user last dragged the popup to.
            let width = config::get_config()
                .ok()
                .and_then(|c| c.inline_lookup_width)
                .filter(|w| w.is_finite())
                .unwrap_or(INLINE_DEFAULT_WIDTH)
                .clamp(INLINE_MIN_WIDTH, INLINE_MAX_WIDTH);
            #[cfg_attr(not(target_os = "windows"), allow(unused_mut))]
            let mut builder = tauri::WebviewWindowBuilder::new(
                handle,
                INLINE_LOOKUP_WIN_NAME,
                tauri::WebviewUrl::App("src/tauri/index.html".into()),
            )
            .title("")
            .fullscreen(false)
            .inner_size(width, INLINE_SKELETON_HEIGHT)
            .min_inner_size(INLINE_MIN_WIDTH, INLINE_MIN_HEIGHT)
            .max_inner_size(INLINE_MAX_WIDTH, INLINE_MAX_HEIGHT)
            .visible(false)
            .resizable(true)
            .skip_taskbar(true)
            .minimizable(false)
            .maximizable(false)
            .closable(false)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            // It is made while the user is busy elsewhere, and a WebView that
            // starts with the focus takes it from them, hidden or not.
            .focused(false);

            let window = checked_build(builder);
            post_process_window(&window);
            set_webview_visibility(&window, false);
            watch_webview_failures(&window);
            #[cfg(target_os = "windows")]
            {
                guard_inline_window(&window);
                // Dragged to a monitor with another scale: the part on show
                // is as many pixels as it takes there.
                window.on_window_event(|event| {
                    if let tauri::WindowEvent::ScaleFactorChanged { .. } = event {
                        fit_inline_lookup(inline_view().height);
                    }
                });
            }

            window
        }
    };

    window
}

/// Creates the popup ahead of the first lookup, which then does not wait for
/// its page to load. Its WebView stays hidden, so it draws nothing.
#[cfg(target_os = "windows")]
pub fn prepare_inline_lookup_window() {
    let is_used = config::get_config()
        .ok()
        .and_then(|c| c.use_compact_lookup)
        .unwrap_or(true);
    if is_used {
        get_inline_lookup_window();
    }
}

// The popup's size, in logical pixels. The width is the user's; the height
// follows the content. `src/common/lookup/card/windowFit.ts` has the same limits.
const INLINE_MIN_WIDTH: f64 = 340.0;
const INLINE_MAX_WIDTH: f64 = 760.0;
const INLINE_DEFAULT_WIDTH: f64 = 420.0;
const INLINE_MIN_HEIGHT: f64 = 96.0;
/// Never reached: the popup is told how tall it may get where it opens.
const INLINE_MAX_HEIGHT: f64 = 4000.0;
/// While it shows the loading skeleton.
const INLINE_SKELETON_HEIGHT: f64 = 236.0;
/// The room for reading that the popup looks for next to the selection.
const INLINE_READING_HEIGHT: f64 = 380.0;

/// Counts popup shows. A close the popup asks for is honoured only while the
/// show it was closing is still the latest one.
static INLINE_SHOW_SEQ: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);

/// Logical allowance for the text line the cursor rests on: a popup placed
/// from the cursor keeps this far from it, so it never covers that line.
const INLINE_LINE_ALLOWANCE: f64 = 14.0;

/// The span the popup must stay clear of, in physical pixels: it opens with
/// its top below `bottom`, or with its bottom above `top`.
#[derive(Clone, Copy)]
pub struct LookupAnchor {
    pub x: i32,
    pub top: i32,
    pub bottom: i32,
    /// Where the popup unfolds from (the orb's centre). `None`: from the
    /// anchor's edge the popup opens against.
    pub origin: Option<(i32, i32)>,
}

/// The side of the selection the popup opens on, in physical pixels. `edge`
/// (its top below the selection, its bottom above it) stays put while the
/// popup grows into `room`.
#[derive(Debug, PartialEq)]
struct InlineSpot {
    above: bool,
    edge: i32,
    room: i32,
}

impl InlineSpot {
    /// Below the selection if there is room to read, otherwise wherever
    /// there is more. Decided once per show: the popup never changes sides
    /// while someone reads. Next to a selection as tall as the screen it
    /// covers a part of it.
    fn beside(
        (top, bottom): (i32, i32),
        gap: i32,
        reading: i32,
        (work_top, work_bottom): (i32, i32),
    ) -> Self {
        let reading = reading.min(work_bottom - work_top);
        let below = work_bottom - (bottom + gap);
        let above = top - gap - work_top;
        if below >= reading || below >= above {
            let edge = (bottom + gap).clamp(work_top, work_bottom - reading);
            Self {
                above: false,
                edge,
                room: work_bottom - edge,
            }
        } else {
            let edge = (top - gap).clamp(work_top + reading, work_bottom);
            Self {
                above: true,
                edge,
                room: edge - work_top,
            }
        }
    }
}

/// The part of the popup's window that is on show, in logical pixels.
///
/// While the popup is on screen its window keeps one size, as tall as the
/// popup may get, and only the part the card needs is there to be seen and
/// clicked (a window region). A window that changes its size is drawn with
/// its old contents for a frame, from its top left corner: growing upwards,
/// the card jumped with every line of the answer.
#[derive(Clone, Copy)]
struct InlineView {
    /// At the window's bottom, from where it grows upwards.
    above: bool,
    height: f64,
    /// The height of the window.
    room: f64,
}

static INLINE_VIEW: std::sync::Mutex<InlineView> = std::sync::Mutex::new(InlineView {
    above: false,
    height: INLINE_SKELETON_HEIGHT,
    room: INLINE_SKELETON_HEIGHT,
});

fn inline_view() -> InlineView {
    *INLINE_VIEW.lock().unwrap_or_else(|lock| lock.into_inner())
}

/// Whether a window can show a part of itself; elsewhere the popup's window
/// is as tall as what it shows.
const CAN_CLIP: bool = cfg!(target_os = "windows");

/// Places the popup so that the part of it on show has its top left corner
/// at (x, y), in physical pixels.
fn lay_out_inline(
    window: &tauri::WebviewWindow,
    (x, y): (i32, i32),
    width: i32,
    scale: f64,
    view: InlineView,
) {
    *INLINE_VIEW.lock().unwrap_or_else(|lock| lock.into_inner()) = view;
    let shown = (view.height * scale).ceil() as i32;
    if !CAN_CLIP {
        set_window_bounds(window, x, y, width, shown);
        return;
    }
    let height = ((view.room * scale).round() as i32).max(shown);
    let hidden = if view.above { height - shown } else { 0 };
    clip_inline(window, hidden, hidden + shown);
    let is_there = window
        .outer_position()
        .is_ok_and(|p| (p.x, p.y) == (x, y - hidden))
        && window
            .outer_size()
            .is_ok_and(|size| (size.width as i32, size.height as i32) == (width, height));
    if !is_there {
        set_window_bounds(window, x, y - hidden, width, height);
    }
}

/// The part of the popup on show: x, y, width, height in physical pixels.
fn inline_bounds(window: &tauri::WebviewWindow) -> Option<(i32, i32, i32, i32)> {
    let (pos, size) = (window.outer_position().ok()?, window.outer_size().ok()?);
    let (width, height) = (size.width as i32, size.height as i32);
    if !CAN_CLIP {
        return Some((pos.x, pos.y, width, height));
    }
    let view = inline_view();
    let scale = window.scale_factor().unwrap_or(1.0);
    let shown = ((view.height * scale).ceil() as i32).min(height);
    let y = if view.above {
        pos.y + height - shown
    } else {
        pos.y
    };
    Some((pos.x, y, width, shown))
}

/// How much of the popup's window is hidden above the part on show.
static INLINE_HIDDEN_TOP: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);

/// Shows the rows of the popup's window from `top` to `bottom` only. The
/// rest is transparent anyway, but would catch the clicks meant for what is
/// behind it.
fn clip_inline(window: &tauri::WebviewWindow, top: i32, bottom: i32) {
    INLINE_HIDDEN_TOP.store(top, Ordering::Release);
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::Graphics::Gdi::{CreateRectRgn, DeleteObject, SetWindowRgn};
        /// Wider than any popup: the width is the user's to change.
        const ANY_WIDTH: i32 = 1 << 14;
        if let Ok(hwnd) = window.hwnd() {
            unsafe {
                let region = CreateRectRgn(0, top, ANY_WIDTH, bottom);
                // The window owns the region from here on, if it takes it.
                if SetWindowRgn(HWND(hwnd.0 as _), Some(region), false) == 0 {
                    let _ = DeleteObject(region.into());
                }
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (window, bottom);
}

/// What a window with a region needs to have kept from Windows:
///
/// - It draws an old style frame around such a window, white on a transparent
///   one, whenever the window loses or gets the focus.
/// - Dropped with its top off the screen, a window is put back at the top. Of
///   the popup only the part on show counts: the rest may well be there.
#[cfg(target_os = "windows")]
fn guard_inline_window(window: &tauri::WebviewWindow) {
    use std::sync::atomic::AtomicI32;
    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
    use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::{
        SWP_NOMOVE, WINDOWPOS, WM_EXITSIZEMOVE, WM_MOVING, WM_NCACTIVATE, WM_NCPAINT,
        WM_WINDOWPOSCHANGING,
    };

    const NOT_DRAGGED: i32 = i32::MIN;
    /// How far from the top of the screen Windows may put it.
    const PUT_BACK_SLACK: i32 = 8;
    static DRAGGED_TOP: AtomicI32 = AtomicI32::new(NOT_DRAGGED);

    unsafe extern "system" fn on_message(
        hwnd: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _id: usize,
        _data: usize,
    ) -> LRESULT {
        match message {
            WM_NCPAINT => return LRESULT(0),
            // -1: changes the state, but draws no frame.
            WM_NCACTIVATE => return DefSubclassProc(hwnd, message, wparam, LPARAM(-1)),
            WM_MOVING => DRAGGED_TOP.store((*(lparam.0 as *const RECT)).top, Ordering::Release),
            WM_EXITSIZEMOVE => DRAGGED_TOP.store(NOT_DRAGGED, Ordering::Release),
            WM_WINDOWPOSCHANGING => {
                let top = DRAGGED_TOP.load(Ordering::Acquire);
                let hidden = INLINE_HIDDEN_TOP.load(Ordering::Acquire);
                let pos = &mut *(lparam.0 as *mut WINDOWPOS);
                if top != NOT_DRAGGED && hidden > 0 && !pos.flags.contains(SWP_NOMOVE) {
                    let screen_top = get_current_monitor().work_area().position.y;
                    if top < screen_top && (0..PUT_BACK_SLACK).contains(&(pos.y - screen_top)) {
                        pos.y = top.max(screen_top - hidden);
                    }
                }
            }
            _ => {}
        }
        DefSubclassProc(hwnd, message, wparam, lparam)
    }

    let target = window.clone();
    // Only the thread a window belongs to can do this.
    let _ = window.run_on_main_thread(move || {
        if let Ok(hwnd) = target.hwnd() {
            let _ = unsafe { SetWindowSubclass(HWND(hwnd.0 as _), Some(on_message), 1, 0) };
        }
    });
}

/// Where the popup was placed relative to the selection, in physical pixels.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct InlinePlacement {
    placement: &'static str,
    /// Where the popup unfolds from: from the window's left, and from its
    /// top (below) or bottom (above), downwards positive.
    origin_x: i32,
    origin_y: i32,
    scale: f64,
}

/// One show of the popup, everything its page needs in a single event.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct InlineShownPayload {
    show_seq: u32,
    /// `None` when the popup keeps its place: pinned, or back from the full window.
    placement: Option<InlinePlacement>,
    /// How tall the popup is now, and how tall it may get, in logical pixels.
    height: f64,
    max_height: f64,
    /// Pinned and already on screen: the popup refreshes in place.
    in_place: bool,
    /// The selection came from a control that accepts input.
    source_editable: bool,
    /// The user's motion speed, for the unfold and the dissolve.
    motion_speed: f64,
    /// The selected text to look up...
    text: Option<String>,
    /// ...or the full window's lookup, a `LookupState` as JSON.
    handoff: Option<String>,
}

/// The latest `inline-lookup-shown` payload, for a page that loads after it.
static LAST_INLINE_SHOWN: std::sync::Mutex<Option<InlineShownPayload>> =
    std::sync::Mutex::new(None);

/// The popup's latest show, as JSON (empty when hidden): the page of a
/// window created by that show loads too late for its event.
#[tauri::command]
#[specta::specta]
pub fn get_inline_lookup_shown() -> String {
    let visible = APP_HANDLE
        .get()
        .and_then(|handle| handle.get_webview_window(INLINE_LOOKUP_WIN_NAME))
        .map(|window| window.is_visible().unwrap_or(false))
        .unwrap_or(false);
    if !visible {
        return String::new();
    }
    LAST_INLINE_SHOWN
        .lock()
        .ok()
        .and_then(|last| last.clone())
        .and_then(|payload| serde_json::to_string(&payload).ok())
        .unwrap_or_default()
}

/// Whether the control the current lookup's text came from accepts input,
/// so the popup can offer to replace the selection with the result.
static SOURCE_EDITABLE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Whether the popup is pinned: it stays open when it loses the focus, and a
/// new selection refreshes it in place. The popup is topmost whenever it is
/// shown, pinned or not: the window an outside click activates must not
/// cover its closing animation.
static INLINE_PINNED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
#[specta::specta]
pub fn set_inline_lookup_pinned(pinned: bool) {
    INLINE_PINNED.store(pinned, Ordering::Release);
}

/// The Windows accent palette (WinRT `UISettings`): the accent and its three
/// lighter and three darker shades, each as `#rrggbb`. The front end picks
/// shades the way WinUI does (`src/common/systemAccent.ts`).
#[derive(Clone, Debug, serde::Serialize, specta::Type)]
pub struct SystemAccent {
    pub light3: String,
    pub light2: String,
    pub light1: String,
    pub base: String,
    pub dark1: String,
    pub dark2: String,
    pub dark3: String,
}

/// Gives the title bar the colour of the page below it ("#rrggbb"), or back
/// the one Windows draws, which lets the desktop shine through.
#[tauri::command]
#[specta::specta]
pub fn paint_title_bar(window: tauri::WebviewWindow, color: Option<String>) {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_CAPTION_COLOR, DWMWA_COLOR_DEFAULT,
        };
        // Windows wants 0x00BBGGRR. Before Windows 11 it does not know this
        // attribute and says so, which is as good as not asking.
        let color = color
            .and_then(|hex| u32::from_str_radix(hex.strip_prefix('#')?, 16).ok())
            .map(|rgb| (rgb & 0xff) << 16 | (rgb & 0xff00) | rgb >> 16)
            .unwrap_or(DWMWA_COLOR_DEFAULT);
        if let Ok(hwnd) = window.hwnd() {
            let _ = unsafe {
                DwmSetWindowAttribute(
                    HWND(hwnd.0 as _),
                    DWMWA_CAPTION_COLOR,
                    &color as *const u32 as *const _,
                    std::mem::size_of::<u32>() as u32,
                )
            };
        }
    }
    #[cfg(not(windows))]
    let _ = (window, color);
}

#[tauri::command]
#[specta::specta]
pub fn get_system_accent() -> SystemAccent {
    #[cfg(windows)]
    {
        use windows::UI::ViewManagement::{UIColorType, UISettings};
        let read = || -> windows::core::Result<SystemAccent> {
            let settings = UISettings::new()?;
            let hex = |kind: UIColorType| -> windows::core::Result<String> {
                let color = settings.GetColorValue(kind)?;
                Ok(format!("#{:02x}{:02x}{:02x}", color.R, color.G, color.B))
            };
            Ok(SystemAccent {
                light3: hex(UIColorType::AccentLight3)?,
                light2: hex(UIColorType::AccentLight2)?,
                light1: hex(UIColorType::AccentLight1)?,
                base: hex(UIColorType::Accent)?,
                dark1: hex(UIColorType::AccentDark1)?,
                dark2: hex(UIColorType::AccentDark2)?,
                dark3: hex(UIColorType::AccentDark3)?,
            })
        };
        if let Ok(accent) = read() {
            return accent;
        }
    }
    // Windows 11's default blue.
    SystemAccent {
        light3: "#99ebff".into(),
        light2: "#4cc2ff".into(),
        light1: "#0091f8".into(),
        base: "#0078d4".into(),
        dark1: "#0067c0".into(),
        dark2: "#003e92".into(),
        dark3: "#001a68".into(),
    }
}

pub fn set_source_editable(editable: bool) {
    SOURCE_EDITABLE.store(editable, Ordering::Release);
}

/// The popup's bounds when it was expanded into the full window, so
/// collapsing brings it back where it was. Physical x, y, width, height.
static LAST_INLINE_BOUNDS: std::sync::Mutex<Option<(i32, i32, i32, i32)>> =
    std::sync::Mutex::new(None);

/// The transparent margin around the popup's card, in logical pixels.
const INLINE_FRAME_PADDING: f64 = 16.0;

/// Moves and resizes in one step, so the popup never shows an intermediate
/// frame at the new size but the old position (or the reverse).
fn set_window_bounds(window: &tauri::WebviewWindow, x: i32, y: i32, width: i32, height: i32) {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOZORDER,
        };
        if let Ok(hwnd) = window.hwnd() {
            let hwnd = windows::Win32::Foundation::HWND(hwnd.0);
            let flags = SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
            unsafe {
                // Crossing onto a monitor with another DPI makes the window
                // rescale itself; the second call pins the exact bounds.
                let _ = SetWindowPos(hwnd, None, x, y, width, height, flags);
                let _ = SetWindowPos(hwnd, None, x, y, width, height, flags);
            }
            return;
        }
    }
    let _ = window.set_position(PhysicalPosition::new(x, y));
    let _ = window.set_size(PhysicalSize::new(width.max(1) as u32, height.max(1) as u32));
}

/// The room for the popup on a work area this tall, whatever is around it:
/// it stays a popup.
fn inline_height_cap(work_height: i32) -> i32 {
    work_height * 3 / 4
}

/// Places the popup next to `anchor` (or to the line under the cursor),
/// sized for the loading skeleton.
fn place_inline_lookup_window(
    window: &tauri::WebviewWindow,
    anchor: Option<LookupAnchor>,
) -> Option<InlinePlacement> {
    let monitor = get_current_monitor();
    let scale = monitor.scale_factor();
    let px = |logical: f64| (logical * scale).round() as i32;
    let anchor = match anchor {
        Some(anchor) => anchor,
        None => {
            let (mut x, mut y) = get_mouse_location().ok()?;
            if cfg!(target_os = "macos") {
                let physical = LogicalPosition::new(x as f64, y as f64).to_physical::<i32>(scale);
                x = physical.x;
                y = physical.y;
            }
            LookupAnchor {
                x,
                top: y - px(INLINE_LINE_ALLOWANCE),
                bottom: y + px(INLINE_LINE_ALLOWANCE),
                origin: None,
            }
        }
    };
    // A new placement: an older expand no longer says where to collapse to.
    if let Ok(mut last) = LAST_INLINE_BOUNDS.lock() {
        *last = None;
    }
    let work = monitor.work_area();
    let (work_x, work_y) = (work.position.x, work.position.y);
    let (work_width, work_height) = (work.size.width as i32, work.size.height as i32);

    let current_scale = window.scale_factor().unwrap_or(scale);
    let logical_width = window
        .inner_size()
        .map(|size| size.width as f64 / current_scale)
        .unwrap_or(INLINE_DEFAULT_WIDTH)
        .clamp(INLINE_MIN_WIDTH, INLINE_MAX_WIDTH);
    let width = px(logical_width);
    let height = px(INLINE_SKELETON_HEIGHT);
    let x = (anchor.x - px(28.0)).clamp(work_x, (work_x + work_width - width).max(work_x));
    let reading = px(INLINE_READING_HEIGHT);
    let spot = InlineSpot::beside(
        (anchor.top, anchor.bottom),
        px(2.0),
        reading,
        (work_y, work_y + work_height),
    );
    let y = if spot.above {
        spot.edge - height
    } else {
        spot.edge
    };
    let max_height = spot.room.min(inline_height_cap(work_height).max(reading));
    let view = InlineView {
        above: spot.above,
        height: INLINE_SKELETON_HEIGHT,
        room: max_height as f64 / scale,
    };
    lay_out_inline(window, (x, y), width, scale, view);
    // The popup unfolds from the orb, or from the selection's edge it opens
    // against. Relative to the edge that stays put as it grows.
    let (origin_x, origin_y) = anchor.origin.unwrap_or((
        anchor.x,
        if spot.above {
            anchor.top
        } else {
            anchor.bottom
        },
    ));
    let placement = InlinePlacement {
        placement: if spot.above { "above" } else { "below" },
        origin_x: origin_x - x,
        origin_y: origin_y - spot.edge,
        scale,
    };
    Some(placement)
}

/// What a show of the popup is about.
enum InlineContent {
    /// A selection to look up, next to its anchor.
    Text(String, Option<LookupAnchor>),
    /// The full window's lookup (a `LookupState` as JSON), where the
    /// popup's window is.
    Handoff(String),
}

fn show_inline_lookup_window(content: InlineContent) {
    let window = get_inline_lookup_window();
    let (text, handoff, placement, in_place) = match content {
        InlineContent::Text(text, anchor) => {
            // Pinned and on screen, it takes the next selection where it is.
            let in_place =
                window.is_visible().unwrap_or(false) && INLINE_PINNED.load(Ordering::Acquire);
            let placement = if in_place {
                None
            } else {
                place_inline_lookup_window(&window, anchor)
            };
            (Some(text), None, placement, in_place)
        }
        InlineContent::Handoff(handoff) => (None, Some(handoff), None, false),
    };
    let view = inline_view();
    let payload = InlineShownPayload {
        show_seq: INLINE_SHOW_SEQ.fetch_add(1, Ordering::AcqRel) + 1,
        placement,
        height: view.height,
        max_height: view.room,
        in_place,
        source_editable: SOURCE_EDITABLE.load(Ordering::Acquire),
        motion_speed: crate::config::motion_speed(),
        text,
        handoff,
    };
    // The first show can create the window: its page is still loading and
    // misses the event, so it asks for this on load.
    if let Ok(mut last) = LAST_INLINE_SHOWN.lock() {
        *last = Some(payload.clone());
    }
    set_webview_visibility(&window, true);
    let _ = window.set_always_on_top(true);
    window.show().unwrap();
    nudge_webview_visibility(&window);
    bring_to_front(&window);
    if let Some(handle) = APP_HANDLE.get() {
        let _ = handle.emit_to(INLINE_LOOKUP_WIN_NAME, "inline-lookup-shown", payload);
    }
}

/// Shows `text` in the compact popup. Shared by the orb, the selection
/// hotkey and the local IPC server.
pub fn open_compact_lookup(text: String) {
    open_compact_lookup_at(text, None);
}

/// Like `open_compact_lookup`, keeping the popup clear of `anchor`.
pub fn open_compact_lookup_at(text: String, anchor: Option<LookupAnchor>) {
    show_inline_lookup_window(InlineContent::Text(text, anchor));
}

/// Shows `text` in the compact popup, or in the full window when the user
/// turned the popup off.
pub fn open_lookup_with_text(text: String, anchor: Option<LookupAnchor>) {
    let use_compact = config::get_config()
        .ok()
        .and_then(|c| c.use_compact_lookup)
        .unwrap_or(true);
    if use_compact {
        open_compact_lookup_at(text, anchor);
    } else {
        let window = show_translator_window(false, true, false);
        utils::send_text(text);
        bring_to_front(&window);
    }
}

pub fn close_inline_lookup_window() {
    if let Some(handle) = APP_HANDLE.get() {
        if let Some(window) = handle.get_webview_window(INLINE_LOOKUP_WIN_NAME) {
            INLINE_PINNED.store(false, Ordering::Release);
            let _ = window.set_always_on_top(false);
            let _ = window.hide();
            set_webview_visibility(&window, false);
        }
    }
}

#[tauri::command]
#[specta::specta]
pub async fn hide_inline_lookup_window() {
    close_inline_lookup_window();
}

/// Hides the popup after its exit animation, unless a newer show happened
/// meanwhile (`show_seq` 0: the popup never learned its show, hide anyway).
#[tauri::command]
#[specta::specta]
pub async fn dismiss_inline_lookup_window(show_seq: u32) {
    if show_seq != 0 && show_seq != INLINE_SHOW_SEQ.load(Ordering::Acquire) {
        return;
    }
    close_inline_lookup_window();
}

/// Makes the popup `height` logical pixels tall. It grows away from the edge
/// next to the selection; one the user has moved makes room on the screen.
#[tauri::command]
#[specta::specta]
pub fn fit_inline_lookup(height: f64) {
    let Some(window) = APP_HANDLE
        .get()
        .and_then(|handle| handle.get_webview_window(INLINE_LOOKUP_WIN_NAME))
    else {
        return;
    };
    let Some((x, y, width, current)) = inline_bounds(&window) else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let mut view = inline_view();
    view.height = height.min(view.room);
    let height = (view.height * scale).ceil() as i32;
    let mut y = if view.above { y + current - height } else { y };
    if let Ok(Some(monitor)) = window.current_monitor() {
        let work = monitor.work_area();
        let bottom = work.position.y + work.size.height as i32;
        y = y.min(bottom - height).max(work.position.y);
    }
    lay_out_inline(&window, (x, y), width, scale, view);
}

/// Back from the full window to the popup: it returns where it was before
/// it was expanded, or else to the full window's corner - not to the
/// button that was clicked. `handoff` is what the full window shows (a
/// `LookupState` as JSON), for the popup to go on with.
#[tauri::command]
#[specta::specta]
pub async fn show_inline_lookup_window_command(handoff: String) {
    let window = get_inline_lookup_window();
    let remembered = LAST_INLINE_BOUNDS.lock().ok().and_then(|mut b| b.take());
    let bounds = remembered.or_else(|| {
        let handle = APP_HANDLE.get()?;
        let translator = handle.get_webview_window(TRANSLATOR_WIN_NAME)?;
        let pos = translator.outer_position().ok()?;
        let size = window.outer_size().ok()?;
        let scale = translator.scale_factor().unwrap_or(1.0);
        let pad = (INLINE_FRAME_PADDING * scale).round() as i32;
        Some((
            pos.x - pad,
            pos.y - pad,
            size.width as i32,
            (INLINE_SKELETON_HEIGHT * scale).round() as i32,
        ))
    });
    if let Some((x, y, width, height)) = bounds {
        let monitor = get_current_monitor();
        let scale = monitor.scale_factor();
        let work = monitor.work_area();
        let (wx, wy) = (work.position.x, work.position.y);
        let (ww, wh) = (work.size.width as i32, work.size.height as i32);
        let x = x.clamp(wx, (wx + ww - width).max(wx));
        let y = y.clamp(wy, (wy + wh - height).max(wy));
        let view = InlineView {
            above: false,
            height: height as f64 / scale,
            room: inline_height_cap(wh).max(height) as f64 / scale,
        };
        lay_out_inline(&window, (x, y), width, scale, view);
    }
    show_inline_lookup_window(InlineContent::Handoff(handoff));
}

/// From the popup to the full window, which opens where the popup's card
/// was (unless the user fixed its position) and takes over its lookup
/// (`handoff`: a `LookupState` as JSON). The popup's place is kept for the
/// way back.
#[tauri::command]
#[specta::specta]
pub async fn expand_inline_lookup(handoff: String) {
    let Some(handle) = APP_HANDLE.get() else {
        return;
    };
    let mut card_origin = None;
    if let Some(inline) = handle.get_webview_window(INLINE_LOOKUP_WIN_NAME) {
        if inline.is_visible().unwrap_or(false) {
            let bounds = inline_bounds(&inline);
            if let Ok(mut last) = LAST_INLINE_BOUNDS.lock() {
                *last = bounds;
            }
            let scale = inline.scale_factor().unwrap_or(1.0);
            let pad = (INLINE_FRAME_PADDING * scale).round() as i32;
            card_origin = bounds.map(|(x, y, _, _)| (x + pad, y + pad));
        }
    }
    remember_active_window();
    let restore_previous_position = config::get_config()
        .ok()
        .and_then(|c| c.restore_previous_position)
        .unwrap_or(false);
    let window = get_translator_window(false, false, false);
    let _ = handle.emit_to(TRANSLATOR_WIN_NAME, "lookup-handoff", handoff);
    if let (false, Some((x, y))) = (restore_previous_position, card_origin) {
        if let Ok(size) = window.outer_size() {
            let monitor = get_current_monitor();
            let work = monitor.work_area();
            let (wx, wy) = (work.position.x, work.position.y);
            let (ww, wh) = (work.size.width as i32, work.size.height as i32);
            let (width, height) = (size.width as i32, size.height as i32);
            let x = x.clamp(wx, (wx + ww - width).max(wx));
            let y = y.clamp(wy, (wy + wh - height).max(wy));
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }
    show_translator_window(false, false, true);
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn show_screenshot_window() {
    // A leftover window from a failed run has already consumed its one-shot
    // capture flow; reusing it silently does nothing (#1872), so always
    // start from a fresh window.
    let handle = APP_HANDLE.get().unwrap();
    if let Some(window) = handle.get_webview_window(SCREENSHOT_WIN_NAME) {
        let _ = window.destroy();
    }
    let _ = get_screenshot_window();
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn get_screenshot_window() -> tauri::WebviewWindow {
    let handle = APP_HANDLE.get().unwrap();
    let current_monitor = get_current_monitor();
    let dpi = current_monitor.scale_factor();
    let physical_position = current_monitor.position();
    let position: tauri::LogicalPosition<f64> = physical_position.to_logical(dpi);

    let window = match handle.get_webview_window(SCREENSHOT_WIN_NAME) {
        Some(window) => {
            bring_to_front(&window);
            window
        }
        None => {
            let builder = tauri::WebviewWindowBuilder::new(
                handle,
                SCREENSHOT_WIN_NAME,
                tauri::WebviewUrl::App("src/tauri/index.html".into()),
            )
            .title("NextAI Translator Screenshot")
            .position(position.x, position.y)
            .visible(false)
            .focused(true);

            let window = build_window(builder);
            window
        }
    };

    if let Err(e) = window.set_resizable(false) {
        eprintln!("screenshot window set_resizable failed: {e:?}");
    }
    if let Err(e) = window.set_skip_taskbar(true) {
        eprintln!("screenshot window set_skip_taskbar failed: {e:?}");
    }
    #[cfg(target_os = "macos")]
    {
        let size = current_monitor.size();
        if let Err(e) = window.set_decorations(false) {
            eprintln!("screenshot window set_decorations failed: {e:?}");
        }
        if let Err(e) = window.set_size(*size) {
            eprintln!("screenshot window set_size failed: {e:?}");
        }
    }

    #[cfg(not(target_os = "macos"))]
    window.set_fullscreen(true).unwrap();

    if let Err(e) = window.set_always_on_top(true) {
        eprintln!("screenshot window set_always_on_top failed: {e:?}");
    }

    window
}

#[cfg(target_os = "macos")]
fn apply_quick_translator_panel_traits(window: &tauri::WebviewWindow) {
    // We intentionally do NOT change the NSWindow class to NSPanel here.
    // Tao installs its own NSWindow subclass with method overrides; replacing
    // its class with NSPanel at runtime corrupts the responder chain and
    // crashes the process the next time AppKit dispatches certain selectors.
    //
    // The "doesn't steal focus" behaviour we need is already covered by:
    //   * the WebviewWindowBuilder is built with .focused(false)
    //   * we never bring this window to the front
    //   * the app activation policy is Accessory on macOS
    // What we still tweak natively here is the window level (so the panel
    // floats above the previously active app's windows) and behaviour on
    // app deactivation (don't hide when our app loses focus).
    use cocoa::base::{id, NO};
    use objc::{msg_send, sel, sel_impl};

    const NS_FLOATING_WINDOW_LEVEL: i64 = 3;

    let Some(ns_win) = window.ns_window().ok().map(|p| p as id) else {
        return;
    };

    unsafe {
        let _: () = msg_send![ns_win, setLevel: NS_FLOATING_WINDOW_LEVEL];
        let _: () = msg_send![ns_win, setHidesOnDeactivate: NO];
    }
}

#[cfg(not(target_os = "macos"))]
fn apply_quick_translator_panel_traits(_window: &tauri::WebviewWindow) {}

pub fn get_quick_translator_window() -> tauri::WebviewWindow {
    let handle = APP_HANDLE.get().unwrap();
    if let Some(window) = handle.get_webview_window(QUICK_TRANSLATOR_WIN_NAME) {
        let _ = window.unminimize();
        return window;
    }

    let builder = tauri::WebviewWindowBuilder::new(
        handle,
        QUICK_TRANSLATOR_WIN_NAME,
        tauri::WebviewUrl::App("src/tauri/index.html".into()),
    )
    .title("")
    .fullscreen(false)
    .inner_size(560.0, 320.0)
    .min_inner_size(420.0, 220.0)
    .max_inner_size(820.0, 620.0)
    .visible(false)
    .resizable(true)
    .skip_taskbar(true)
    .minimizable(false)
    .maximizable(false)
    .closable(false)
    .focused(false)
    .decorations(false)
    .transparent(true)
    .shadow(true);

    let window = checked_build(builder);
    post_process_window(&window);
    apply_quick_translator_panel_traits(&window);
    // Created hidden — suspend the WebView2 renderer until first show.
    set_webview_visibility(&window, false);

    #[cfg(target_os = "macos")]
    {
        use tauri::utils::config::WindowEffectsConfig;
        use tauri::utils::{WindowEffect, WindowEffectState};
        let _ = window.set_effects(WindowEffectsConfig {
            effects: vec![WindowEffect::HudWindow],
            state: Some(WindowEffectState::Active),
            radius: Some(14.0),
            color: None,
            interactive: false,
        });
    }
    window
}

fn position_quick_translator_window(window: &tauri::WebviewWindow) {
    // Anchor the Quick Translator panel to the bottom-horizontal-center of the
    // monitor that currently holds the mouse cursor, with a comfortable gap
    // from the bottom edge (Dock-aware fallback uses a fixed margin).
    let current_monitor = get_current_monitor();
    let window_outer_size = match window.outer_size() {
        Ok(size) => size,
        Err(_) => return,
    };

    let monitor_physical_size = current_monitor.size();
    let monitor_physical_position = current_monitor.position();
    let scale_factor = window.scale_factor().unwrap_or(1.0);
    let bottom_margin_logical = 96.0_f64;
    let bottom_margin_physical = (bottom_margin_logical * scale_factor).round() as i32;

    let x = monitor_physical_position.x
        + ((monitor_physical_size.width as i32) - (window_outer_size.width as i32)) / 2;
    let y = monitor_physical_position.y + (monitor_physical_size.height as i32)
        - (window_outer_size.height as i32)
        - bottom_margin_physical;

    let clamped_x = x.max(monitor_physical_position.x);
    let clamped_y = y.max(monitor_physical_position.y);
    let _ = window.set_position(PhysicalPosition::new(clamped_x, clamped_y));
}

pub fn show_quick_translator_window() -> tauri::WebviewWindow {
    let window = get_quick_translator_window();
    position_quick_translator_window(&window);
    set_webview_visibility(&window, true);
    let _ = window.show();
    nudge_webview_visibility(&window);
    let _ = window.set_always_on_top(true);
    if let Err(e) = APP_HANDLE
        .get()
        .map(|h| h.emit("quick-translator-shown", ()))
        .transpose()
    {
        eprintln!("failed to emit quick-translator-shown: {}", e);
    }
    window
}

#[tauri::command]
#[specta::specta]
pub async fn show_quick_translator_window_command() {
    remember_active_window();
    show_quick_translator_window();
}

#[tauri::command]
#[specta::specta]
pub async fn hide_quick_translator_window() {
    if let Some(handle) = APP_HANDLE.get() {
        if let Some(window) = handle.get_webview_window(QUICK_TRANSLATOR_WIN_NAME) {
            let _ = window.set_always_on_top(false);
            let _ = window.hide();
            set_webview_visibility(&window, false);
        }
    }
}

// ---------------------------------------------------------------------------
// Writing indicator panel
//
// A small floating, focus-less, click-through HUD anchored just below the
// currently focused input box (or the selection bounds, if a selection drove
// the writing command). Shows the "translating to <lang>" shimmer animation
// while the Writing flow streams text into the input — replacing the old
// behaviour where a placeholder like `<Translating ✍️>` was typed INTO the
// input and later backspaced away (which was the root cause of over-deletion
// when emoji grapheme widths, IME state or autocomplete made the backspace
// count wrong).
// ---------------------------------------------------------------------------

const WRITING_INDICATOR_WIDTH: f64 = 220.0;
const WRITING_INDICATOR_HEIGHT: f64 = 44.0;
const WRITING_INDICATOR_ANCHOR_GAP: f64 = 8.0;

#[cfg(target_os = "macos")]
fn apply_writing_indicator_panel_traits(window: &tauri::WebviewWindow) {
    // Same rationale as `apply_quick_translator_panel_traits`: don't reclass
    // NSWindow to NSPanel (tao's subclass breaks). Just bump the level so the
    // HUD floats above the previously active app, keep it visible when our app
    // is in the background, and make it click-through so it never accidentally
    // intercepts the user's clicks.
    use cocoa::base::{id, NO, YES};
    use objc::{class, msg_send, sel, sel_impl};

    const NS_FLOATING_WINDOW_LEVEL: i64 = 3;

    let Some(ns_win) = window.ns_window().ok().map(|p| p as id) else {
        return;
    };

    unsafe {
        let _: () = msg_send![ns_win, setLevel: NS_FLOATING_WINDOW_LEVEL];
        let _: () = msg_send![ns_win, setHidesOnDeactivate: NO];
        let _: () = msg_send![ns_win, setIgnoresMouseEvents: YES];
        // Tauri's `.transparent(true)` alone leaves a faint background in the
        // corners outside the React-rendered rounded card on some macOS
        // versions. Force the NSWindow itself to draw absolutely nothing so
        // only our rounded card is visible.
        let clear_color: id = msg_send![class!(NSColor), clearColor];
        let _: () = msg_send![ns_win, setBackgroundColor: clear_color];
        let _: () = msg_send![ns_win, setOpaque: NO];
        let _: () = msg_send![ns_win, setHasShadow: NO];
    }
}

#[cfg(not(target_os = "macos"))]
fn apply_writing_indicator_panel_traits(_window: &tauri::WebviewWindow) {}

pub fn get_writing_indicator_window() -> tauri::WebviewWindow {
    let handle = APP_HANDLE.get().unwrap();
    if let Some(window) = handle.get_webview_window(WRITING_INDICATOR_WIN_NAME) {
        return window;
    }

    let builder = tauri::WebviewWindowBuilder::new(
        handle,
        WRITING_INDICATOR_WIN_NAME,
        tauri::WebviewUrl::App("src/tauri/index.html".into()),
    )
    .title("")
    .fullscreen(false)
    .inner_size(WRITING_INDICATOR_WIDTH, WRITING_INDICATOR_HEIGHT)
    .visible(false)
    .resizable(false)
    .skip_taskbar(true)
    .minimizable(false)
    .maximizable(false)
    .closable(false)
    .focused(false)
    .decorations(false)
    .transparent(true)
    .shadow(false);

    let window = checked_build(builder);
    post_process_window(&window);
    apply_writing_indicator_panel_traits(&window);
    // Created hidden — suspend the WebView2 renderer until first show.
    set_webview_visibility(&window, false);

    // Native macOS HUD vibrancy material. With the NSWindow background set to
    // clearColor (above) the effect material is what the user actually sees
    // outside the React content — giving a true frosted-glass appearance that
    // looks at home on macOS instead of a flat CSS rgba background.
    #[cfg(target_os = "macos")]
    {
        use tauri::utils::config::WindowEffectsConfig;
        use tauri::utils::{WindowEffect, WindowEffectState};
        let _ = window.set_effects(WindowEffectsConfig {
            effects: vec![WindowEffect::HudWindow],
            state: Some(WindowEffectState::Active),
            radius: Some(14.0),
            color: None,
            interactive: false,
        });
    }

    window
}

/// Position the indicator window centered horizontally under the anchor rect
/// and `WRITING_INDICATOR_ANCHOR_GAP` pixels below it. Anchor coords are in
/// macOS logical screen points (top-left origin), matching AX coordinates.
fn position_writing_indicator_window_at_anchor(
    window: &tauri::WebviewWindow,
    anchor_x: f64,
    anchor_y: f64,
    anchor_w: f64,
    anchor_h: f64,
) {
    let scale = window.scale_factor().unwrap_or(1.0);
    let outer = match window.outer_size() {
        Ok(s) => s,
        Err(_) => return,
    };

    // Convert the desired logical top-left into physical pixels.
    let outer_logical_w = (outer.width as f64) / scale;
    let center_logical_x = anchor_x + anchor_w / 2.0;
    let top_logical_x = center_logical_x - outer_logical_w / 2.0;
    let top_logical_y = anchor_y + anchor_h + WRITING_INDICATOR_ANCHOR_GAP;

    let physical = LogicalPosition::new(top_logical_x, top_logical_y).to_physical::<i32>(scale);

    // Clamp to the monitor that holds the anchor's center (best effort).
    let monitor = get_current_monitor();
    let m_pos = monitor.position();
    let m_size = monitor.size();
    let max_x = m_pos.x + (m_size.width as i32) - (outer.width as i32);
    let max_y = m_pos.y + (m_size.height as i32) - (outer.height as i32);
    let x = physical.x.clamp(m_pos.x, max_x.max(m_pos.x));
    let y = physical.y.clamp(m_pos.y, max_y.max(m_pos.y));

    let _ = window.set_position(PhysicalPosition::new(x, y));
}

fn position_writing_indicator_window_near_mouse(window: &tauri::WebviewWindow) {
    let (mouse_logical_x, mouse_logical_y) = match get_mouse_location() {
        Ok(p) => p,
        Err(_) => return,
    };
    // Treat the mouse position as a 1x1 anchor so the "below + center" math
    // collapses to "below + center on cursor".
    position_writing_indicator_window_at_anchor(
        window,
        mouse_logical_x as f64,
        mouse_logical_y as f64,
        1.0,
        1.0,
    );
}

// Cached "currently-showing" target language. We mirror it in a Mutex (in
// addition to emitting the `writing-indicator-start` event) so that the React
// panel can recover the state by polling at mount time. Without this, the very
// first show often loses the event: the panel's `listen('writing-indicator-
// -start', ...)` registers asynchronously inside useEffect, and the Rust emit
// can race past it.
pub static WRITING_INDICATOR_PENDING_LANG: parking_lot::Mutex<Option<String>> =
    parking_lot::Mutex::new(None);

#[tauri::command]
#[specta::specta]
pub async fn show_writing_indicator(target_language: String) {
    debug_println!(
        "[indicator] show_writing_indicator(target_language={:?})",
        target_language
    );
    let window = get_writing_indicator_window();
    match crate::writing::peek_cached_anchor() {
        Some((x, y, w, h)) => {
            debug_println!(
                "[indicator] anchor (logical pts): ({},{},{},{})",
                x,
                y,
                w,
                h
            );
            position_writing_indicator_window_at_anchor(&window, x, y, w, h)
        }
        None => {
            debug_println!("[indicator] no AX anchor — falling back to mouse position");
            position_writing_indicator_window_near_mouse(&window);
        }
    }

    // Mirror state for the React mount-time poll.
    *WRITING_INDICATOR_PENDING_LANG.lock() = Some(target_language.clone());

    set_webview_visibility(&window, true);
    let _ = window.show();
    nudge_webview_visibility(&window);
    let _ = window.set_always_on_top(true);
    if let Some(handle) = APP_HANDLE.get() {
        // Broadcast (not emit_to). Targeted delivery to a webview that may
        // still be hidden has been observed to drop silently on some Tauri 2
        // builds; broadcast always reaches whoever is listening, and only the
        // indicator listens for this event name.
        match handle.emit(
            "writing-indicator-start",
            serde_json::json!({ "targetLanguage": target_language }),
        ) {
            Ok(_) => {
                debug_println!("[indicator] emitted writing-indicator-start");
            }
            Err(e) => {
                debug_println!("[indicator] FAILED to emit start: {:?}", e);
            }
        }
    }
}

/// Returns the target language of the currently-showing indicator, if any.
/// React calls this on mount to recover from the case where the
/// `writing-indicator-start` event was emitted before its listener was wired.
#[tauri::command]
#[specta::specta]
pub async fn get_writing_indicator_pending_lang() -> Option<String> {
    WRITING_INDICATOR_PENDING_LANG.lock().clone()
}

#[tauri::command]
#[specta::specta]
pub async fn hide_writing_indicator() {
    debug_println!("[indicator] hide_writing_indicator called");
    *WRITING_INDICATOR_PENDING_LANG.lock() = None;
    if let Some(handle) = APP_HANDLE.get() {
        if let Some(window) = handle.get_webview_window(WRITING_INDICATOR_WIN_NAME) {
            let _ = window.set_always_on_top(false);
            match window.hide() {
                Ok(_) => {
                    debug_println!("[indicator] window hidden");
                }
                Err(e) => {
                    debug_println!("[indicator] window.hide() failed: {:?}", e);
                }
            }
            set_webview_visibility(&window, false);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{webview_failure_is_recoverable, InlineSpot};

    const CONFLICT: &str = "runtime error: failed to create webview: WebView2 error: WindowsError(Error { code: HRESULT(0x80010108), message: \"...\" })";
    const NOT_FOUND: &str = "runtime error: failed to create webview: WebView2 error: WindowsError(Error { code: HRESULT(0x80070002), message: \"...\" })";

    /// A 1000px tall screen on which 300px are enough to read.
    fn spot(top: i32, bottom: i32) -> InlineSpot {
        InlineSpot::beside((top, bottom), 10, 300, (0, 1000))
    }

    #[test]
    fn the_popup_opens_below_where_there_is_room_to_read() {
        let expected = InlineSpot {
            above: false,
            edge: 130,
            room: 870,
        };
        assert_eq!(spot(100, 120), expected);
        // Even when there is more room above.
        assert!(!spot(660, 680).above);
    }

    #[test]
    fn near_the_bottom_it_opens_above_and_grows_upwards() {
        let expected = InlineSpot {
            above: true,
            edge: 890,
            room: 890,
        };
        assert_eq!(spot(900, 920), expected);
    }

    #[test]
    fn next_to_a_selection_as_tall_as_the_screen_it_keeps_room_to_read() {
        for (top, bottom) in [(0, 1000), (-500, 1500), (100, 980), (20, 900)] {
            let spot = spot(top, bottom);
            assert!(spot.room >= 300, "{spot:?}");
            assert!((0..=1000).contains(&spot.edge), "{spot:?}");
        }
        // And on a screen that is shorter than that, all of it.
        let tiny = InlineSpot::beside((50, 70), 10, 300, (0, 200));
        assert_eq!((tiny.edge, tiny.room), (0, 200));
    }

    #[test]
    fn a_version_conflict_is_recoverable_even_at_launch() {
        assert!(webview_failure_is_recoverable(false, CONFLICT));
        assert!(webview_failure_is_recoverable(true, CONFLICT));
    }

    #[test]
    fn a_missing_runtime_at_launch_is_not() {
        assert!(!webview_failure_is_recoverable(false, NOT_FOUND));
        assert!(webview_failure_is_recoverable(true, NOT_FOUND));
    }
}
