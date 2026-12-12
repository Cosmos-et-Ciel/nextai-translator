//! Global mouse hook: decides when a left-button gesture selected text, shows
//! the floating orb next to it, and dismisses the orb again.
//!
//! The low-level hook procedure only timestamps events and hands them to a
//! worker thread. Anything slower inside the hook procedure - Tauri window
//! getters that round-trip the main thread, clipboard work - stalls every
//! mouse event system-wide, and past `LowLevelHooksTimeout` Windows silently
//! removes the hook.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use debug_print::debug_println;
use mouce::common::{MouseButton, MouseEvent};
use mouce::{Mouse, MouseActions};
use parking_lot::Mutex;
use tauri::Emitter;

use crate::APP_HANDLE;

enum HookEvent {
    Press(i32, i32, Instant),
    Release(i32, i32, Instant),
    Move(i32, i32),
    Scroll,
    /// A right or middle press: a context menu or a paste is on its way.
    OtherPress,
}

#[derive(Clone, Copy)]
struct Orb {
    left: i32,
    top: i32,
    size: i32,
    scale: f64,
    /// The selection the orb belongs to: its vertical span keeps the popup
    /// clear of it, and the cursor can roam over all of it.
    sel_left: i32,
    sel_right: i32,
    sel_top: i32,
    sel_bottom: i32,
    /// The selection's control accepts input.
    editable: bool,
    /// When the cursor last moved near the orb (or the orb appeared): the
    /// idle timeout counts from here.
    active_at: Instant,
    foreground: isize,
    epoch: u64,
}

impl Orb {
    /// Over the orb: a circle as wide as its hit box, a little larger than
    /// the disc it draws.
    fn contains(&self, x: i32, y: i32) -> bool {
        self.distance_from_center(x, y) <= self.size as f64 / 2.0
    }

    fn center(&self) -> (i32, i32) {
        (self.left + self.size / 2, self.top + self.size / 2)
    }

    fn distance_from_center(&self, x: i32, y: i32) -> f64 {
        let (cx, cy) = self.center();
        ((x as f64 - cx as f64).powi(2) + (y as f64 - cy as f64).powi(2)).sqrt()
    }

    /// How far (x, y) is from both the orb and its selection: re-reading
    /// the selection or heading for the orb never counts as leaving.
    fn distance_from_zone(&self, x: i32, y: i32) -> f64 {
        let dx = (self.sel_left - x).max(x - self.sel_right).max(0) as f64;
        let dy = (self.sel_top - y).max(y - self.sel_bottom).max(0) as f64;
        (dx * dx + dy * dy)
            .sqrt()
            .min(self.distance_from_center(x, y))
    }
}

struct Press {
    x: i32,
    y: i32,
    at: Instant,
    on_orb: bool,
    eligible: bool,
    text_cursor: bool,
}

/// Mouse moves and wheel events are forwarded to the worker only while the
/// orb is up; the rest of the time the hook procedure ignores them.
static ORB_VISIBLE: AtomicBool = AtomicBool::new(false);
/// Bumped by every press: a selection read still pending for an older
/// gesture is dropped, so a triple click reads only once.
static GESTURE: AtomicU64 = AtomicU64::new(0);
/// Bumped by every orb shown, so a fade-out never hides a newer orb.
static ORB_EPOCH: AtomicU64 = AtomicU64::new(0);
static ORB: Mutex<Option<Orb>> = Mutex::new(None);
/// The cursor is over the orb: its window takes clicks and shows hover.
static ORB_HOVERED: AtomicBool = AtomicBool::new(false);
/// The orb's selection. `None`: UI Automation could not read it, so it is
/// copied only when the orb is clicked.
static ORB_TEXT: Mutex<Option<String>> = Mutex::new(None);
static READING: Mutex<()> = Mutex::new(());

/// Logical half-height allowed for the text line a selection ended on.
const LINE_ALLOWANCE: f64 = 14.0;
/// Logical hit box of the orb (its disc is drawn a little smaller), centred
/// in its larger window.
const ORB_LOGICAL_SIZE: f64 = 36.0;
/// Logical distance from the cursor to the orb, sideways and down (or up),
/// enough to clear the I-beam and the text line under it.
const ORB_SIDE_OFFSET: f64 = 8.0;
const ORB_LINE_OFFSET: f64 = 10.0;
/// The orb fades once the cursor has not come near it for this long.
const ORB_IDLE_TIMEOUT: Duration = Duration::from_secs(8);
/// Logical distance from the orb's centre within which cursor movement
/// counts as heading for it, restarting the idle timeout.
const ORB_NEAR_DISTANCE: f64 = 64.0;
/// Logical distance from the orb and its selection past which the cursor
/// has moved on.
const ORB_LEAVE_DISTANCE: f64 = 160.0;
/// How often the worker checks the idle timeout, the foreground window and
/// the keyboard while the orb is up.
const ORB_HOUSEKEEPING_INTERVAL: Duration = Duration::from_millis(40);
const ORB_FADE: Duration = Duration::from_millis(150);
/// The orb opening into the popup (the page's `discBloom`).
const ORB_BLOOM: Duration = Duration::from_millis(260);
const DRAG_MIN_DISTANCE: f64 = 10.0;
const DRAG_MIN_DURATION: Duration = Duration::from_millis(120);
const DRAG_READ_DELAY: Duration = Duration::from_millis(40);
const MULTI_CLICK_READ_DELAY_MAX: u64 = 220;

pub fn bind_mouse_hook() {
    if cfg!(target_os = "linux") {
        // The mouse hook needs root on Linux.
        println!("mouse event hook skipped in linux!");
        return;
    }

    let (tx, rx) = channel::<HookEvent>();
    std::thread::Builder::new()
        .name("selection-hook-worker".into())
        .spawn(move || worker(rx))
        .expect("failed to start the selection hook worker");

    let mut mouse_manager = Mouse::new();
    let hook_result = mouse_manager.hook(Box::new(move |event| on_hook_event(&tx, event)));
    match hook_result {
        Ok(_) => println!("mouse event Hooked!"),
        Err(e) => println!("Error: {}", e),
    }
    // Keep the hook installed for the lifetime of the process.
    std::mem::forget(mouse_manager);
}

/// Runs inside the low-level hook procedure: no locks, no window calls.
fn on_hook_event(tx: &Sender<HookEvent>, event: &MouseEvent) {
    match event {
        MouseEvent::Press(MouseButton::Left) => {
            if let Some((x, y)) = platform::cursor_pos() {
                let _ = tx.send(HookEvent::Press(x, y, Instant::now()));
            }
        }
        MouseEvent::Release(MouseButton::Left) => {
            if let Some((x, y)) = platform::cursor_pos() {
                let _ = tx.send(HookEvent::Release(x, y, Instant::now()));
            }
        }
        MouseEvent::AbsoluteMove(x, y) if ORB_VISIBLE.load(Ordering::Relaxed) => {
            let _ = tx.send(HookEvent::Move(*x, *y));
        }
        MouseEvent::Scroll(_) if ORB_VISIBLE.load(Ordering::Relaxed) => {
            let _ = tx.send(HookEvent::Scroll);
        }
        MouseEvent::Press(MouseButton::Right | MouseButton::Middle)
            if ORB_VISIBLE.load(Ordering::Relaxed) =>
        {
            let _ = tx.send(HookEvent::OtherPress);
        }
        _ => {}
    }
}

fn worker(rx: Receiver<HookEvent>) {
    let mut press: Option<Press> = None;
    let mut last_press: Option<(i32, i32, Instant)> = None;
    let mut clicks = 0u32;
    // Whether a press of the current click sequence was under a text cursor:
    // some editors (Notepad) show an arrow by the third click of a triple
    // click, which still selects text.
    let mut sequence_text_cursor = false;
    let mut next_housekeeping = Instant::now();
    loop {
        match rx.recv_timeout(ORB_HOUSEKEEPING_INTERVAL) {
            Ok(HookEvent::Press(x, y, at)) => {
                GESTURE.fetch_add(1, Ordering::AcqRel);
                let orb = *ORB.lock();
                let on_orb = orb.map(|o| o.contains(x, y)).unwrap_or(false);
                if orb.is_some() && !on_orb {
                    fade_out_orb();
                }
                let (dbl_ms, dbl_w, dbl_h) = platform::double_click_metrics();
                clicks = match last_press {
                    Some((lx, ly, lt))
                        if at.duration_since(lt) <= Duration::from_millis(dbl_ms as u64)
                            && (x - lx).abs() <= dbl_w / 2
                            && (y - ly).abs() <= dbl_h / 2 =>
                    {
                        clicks + 1
                    }
                    _ => 1,
                };
                last_press = Some((x, y, at));
                let eligible = !on_orb && icons_enabled() && platform::press_target_eligible(x, y);
                let text_cursor = eligible && platform::cursor_suggests_text();
                sequence_text_cursor = text_cursor || (clicks > 1 && sequence_text_cursor);
                press = Some(Press {
                    x,
                    y,
                    at,
                    on_orb,
                    eligible,
                    text_cursor: sequence_text_cursor,
                });
            }
            Ok(HookEvent::Release(x, y, at)) => {
                if let Some(p) = press.take() {
                    on_release(p, x, y, at, clicks);
                }
            }
            Ok(HookEvent::Move(x, y)) => {
                let hovered = {
                    let mut guard = ORB.lock();
                    let Some(orb) = guard.as_mut() else {
                        continue;
                    };
                    if orb.distance_from_zone(x, y) > ORB_LEAVE_DISTANCE * orb.scale {
                        None
                    } else {
                        if orb.distance_from_center(x, y) <= ORB_NEAR_DISTANCE * orb.scale {
                            orb.active_at = Instant::now();
                        }
                        Some(orb.contains(x, y))
                    }
                };
                match hovered {
                    Some(hovered) => set_orb_hovered(hovered),
                    None => {
                        debug_println!("[orb] cursor moved away");
                        fade_out_orb();
                    }
                }
            }
            Ok(HookEvent::Scroll | HookEvent::OtherPress) => {
                if ORB.lock().is_some() {
                    debug_println!("[orb] scroll or other button");
                    fade_out_orb();
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        // Mouse moves arrive up to a thousand times a second: the checks
        // that poll the system run at their own pace.
        let now = Instant::now();
        if now >= next_housekeeping {
            next_housekeeping = now + ORB_HOUSEKEEPING_INTERVAL;
            orb_housekeeping();
        }
    }
}

fn icons_enabled() -> bool {
    crate::config::get_config()
        .ok()
        .and_then(|c| c.always_show_icons)
        .unwrap_or(true)
}

fn on_release(p: Press, x: i32, y: i32, at: Instant, clicks: u32) {
    if p.on_orb {
        let orb = *ORB.lock();
        if let Some(orb) = orb.filter(|o| o.contains(x, y)) {
            activate_orb(orb, x, y);
        }
        return;
    }
    if !p.eligible {
        return;
    }
    let distance = (((x - p.x).pow(2) + (y - p.y).pow(2)) as f64).sqrt();
    let is_drag = distance >= DRAG_MIN_DISTANCE && at.duration_since(p.at) >= DRAG_MIN_DURATION;
    let is_multi_click = clicks >= 2 && distance < DRAG_MIN_DISTANCE;
    if !is_drag && !is_multi_click {
        return;
    }
    // Text selection happens under a text cursor; window drags, file
    // rubber-banding and game input do not.
    if !p.text_cursor && !platform::cursor_suggests_text() {
        return;
    }
    if platform::foreground_is_own_process() {
        return;
    }
    if blocked_app_at(p.x, p.y) {
        return;
    }
    let delay = if is_multi_click {
        // Leave room for one more click: a triple click selects the
        // paragraph, and only that last gesture is read.
        let (dbl_ms, _, _) = platform::double_click_metrics();
        Duration::from_millis((dbl_ms as u64).min(MULTI_CLICK_READ_DELAY_MAX))
    } else {
        DRAG_READ_DELAY
    };
    let gesture = GESTURE.load(Ordering::Acquire);
    let press = (p.x, p.y);
    std::thread::spawn(move || {
        std::thread::sleep(delay);
        if GESTURE.load(Ordering::Acquire) != gesture {
            return;
        }
        let _reading = READING.lock();
        if GESTURE.load(Ordering::Acquire) != gesture {
            return;
        }
        let (text, editable) = if crate::selection::smart_mode() {
            // UI Automation reads the selection without touching the
            // clipboard; where it cannot, the copy waits for a click.
            match crate::selection::probe_selection() {
                (crate::selection::Probe::Text(text), editable) => (Some(text), editable),
                (crate::selection::Probe::Empty | crate::selection::Probe::Protected, _) => return,
                (crate::selection::Probe::Unknown, editable) => (None, editable),
            }
        } else {
            let text = crate::selection::read_selected_text();
            if text.trim().is_empty() {
                return;
            }
            (Some(text), crate::selection::focus_has_caret())
        };
        if GESTURE.load(Ordering::Acquire) != gesture {
            return;
        }
        // The source app is still in front: remember it for "insert".
        crate::insertion::remember_active_window();
        *ORB_TEXT.lock() = text;
        show_orb(press, (x, y), is_multi_click, editable);
    });
}

/// The user listed the app under (x, y) as one that never shows the orb.
fn blocked_app_at(x: i32, y: i32) -> bool {
    let Some(list) = crate::config::get_config()
        .ok()
        .and_then(|c| c.selection_blocked_apps)
        .filter(|list| !list.trim().is_empty())
    else {
        return false;
    };
    platform::process_name_at(x, y)
        .map(|name| is_blocked_app(&name, &list))
        .unwrap_or(false)
}

/// Whether `process` (an executable's file name) is on `list`: names
/// separated by lines, commas or semicolons, case and ".exe" ignored.
fn is_blocked_app(process: &str, list: &str) -> bool {
    fn key(name: &str) -> String {
        let name = name.trim().to_lowercase();
        let name = name.rsplit(['\\', '/']).next().unwrap_or("").to_string();
        name.strip_suffix(".exe")
            .map(str::to_string)
            .unwrap_or(name)
    }
    let process = key(process);
    !process.is_empty()
        && list
            .split(['\n', ',', ';'])
            .map(key)
            .any(|entry| !entry.is_empty() && entry == process)
}

/// Where the orb goes for a selection that ended at `release`, in physical
/// pixels: beside the end of the selection and off its text line - below
/// and to the right when the selection runs back towards the press, above
/// and to the left when it was made backwards - kept inside the work area.
fn orb_origin(
    press: (i32, i32),
    release: (i32, i32),
    multi_click: bool,
    scale: f64,
    work: Option<(i32, i32, i32, i32)>,
) -> (i32, i32) {
    let size = (ORB_LOGICAL_SIZE * scale).round() as i32;
    let side = (ORB_SIDE_OFFSET * scale).round() as i32;
    let off_line = (ORB_LINE_OFFSET * scale).round() as i32;
    let line = (LINE_ALLOWANCE * scale).round() as i32;
    let (x, y) = release;
    let backward =
        !multi_click && (y < press.1 - line || ((y - press.1).abs() <= line && x < press.0));
    let below = (x + side, y + off_line);
    let above = (x - side - size, y - off_line - size);
    let (mut left, mut top) = if backward { above } else { below };
    if let Some((work_left, work_top, work_right, work_bottom)) = work {
        if top + size > work_bottom {
            top = above.1;
        } else if top < work_top {
            top = below.1;
        }
        left = left.clamp(work_left, (work_right - size).max(work_left));
        top = top.clamp(work_top, (work_bottom - size).max(work_top));
    }
    (left, top)
}

fn show_orb(press: (i32, i32), release: (i32, i32), multi_click: bool, editable: bool) {
    let (x, y) = release;
    let scale = platform::scale_at(x, y);
    let (left, top) = orb_origin(
        press,
        release,
        multi_click,
        scale,
        platform::work_area_at(x, y),
    );
    let line = (LINE_ALLOWANCE * scale).round() as i32;
    let (sel_top, sel_bottom) = if multi_click {
        (y - line, y + line)
    } else {
        (press.1.min(y) - line, press.1.max(y) + line)
    };
    let (sel_left, sel_right) = if multi_click {
        (x - line, x + line)
    } else {
        (press.0.min(x), press.0.max(x))
    };
    let epoch = ORB_EPOCH.fetch_add(1, Ordering::AcqRel) + 1;
    let size = (ORB_LOGICAL_SIZE * scale).round() as i32;
    let orb = Orb {
        left,
        top,
        size,
        scale,
        sel_left,
        sel_right,
        sel_top,
        sel_bottom,
        editable,
        active_at: Instant::now(),
        foreground: platform::foreground_window(),
        epoch,
    };
    // Keys still down now (a Shift that extended the selection) are not
    // typing until they are let go.
    platform::start_key_watch();
    *ORB.lock() = Some(orb);
    ORB_HOVERED.store(false, Ordering::Release);
    ORB_VISIBLE.store(true, Ordering::Release);
    // The window is larger than the hit box, with the disc in its middle.
    let window_size = (crate::windows::THUMB_WINDOW_LOGICAL_SIZE * scale).round() as i32;
    let margin = (window_size - size) / 2;
    let (cx, cy) = orb.center();
    let from = ((x - cx).signum(), (y - cy).signum());
    crate::windows::show_thumb(left - margin, top - margin, window_size, from);
    if let Some((x, y)) = platform::cursor_pos() {
        set_orb_hovered(orb.contains(x, y));
    }
}

/// The cursor moved onto or off the orb: only the disc takes clicks, the
/// rest of its window lets them through to the app underneath.
fn set_orb_hovered(hovered: bool) {
    if ORB_HOVERED.swap(hovered, Ordering::AcqRel) == hovered {
        return;
    }
    crate::windows::set_thumb_hit_testable(hovered);
    if let Some(handle) = APP_HANDLE.get() {
        let _ = handle.emit_to(crate::windows::THUMB_WIN_NAME, "thumb-hover", hovered);
    }
}

/// Hides the orb with its exit animation.
fn fade_out_orb() {
    let Some(orb) = ORB.lock().take() else {
        return;
    };
    ORB_VISIBLE.store(false, Ordering::Release);
    set_orb_hovered(false);
    if let Some(handle) = APP_HANDLE.get() {
        let _ = handle.emit_to(crate::windows::THUMB_WIN_NAME, "thumb-hide", ());
    }
    let epoch = orb.epoch;
    std::thread::spawn(move || {
        std::thread::sleep(ORB_FADE);
        if ORB_EPOCH.load(Ordering::Acquire) == epoch {
            crate::windows::close_thumb();
        }
    });
}

/// Hides the orb at once: the user acted on it, or a hotkey lookup started.
pub fn dismiss_orb_now() {
    let had_orb = ORB.lock().take().is_some();
    ORB_VISIBLE.store(false, Ordering::Release);
    ORB_HOVERED.store(false, Ordering::Release);
    if had_orb {
        crate::windows::close_thumb();
    }
}

/// Hides the orb with its animation of opening into the popup, which
/// unfolds from the same point.
fn bloom_orb() {
    let Some(orb) = ORB.lock().take() else {
        return;
    };
    ORB_VISIBLE.store(false, Ordering::Release);
    ORB_HOVERED.store(false, Ordering::Release);
    // Clicks pass through while it fades over the popup.
    crate::windows::set_thumb_hit_testable(false);
    if let Some(handle) = APP_HANDLE.get() {
        let _ = handle.emit_to(crate::windows::THUMB_WIN_NAME, "thumb-open", ());
    }
    let epoch = orb.epoch;
    std::thread::spawn(move || {
        std::thread::sleep(ORB_BLOOM);
        if ORB_EPOCH.load(Ordering::Acquire) == epoch {
            crate::windows::close_thumb();
        }
    });
}

/// Opens the lookup for the orb clicked at (x, y). The popup keeps clear of
/// the selection's lines and of the click, opening below or above them,
/// and unfolds from the orb.
fn activate_orb(orb: Orb, x: i32, y: i32) {
    let text = ORB_TEXT.lock().take();
    bloom_orb();
    let anchor = crate::windows::LookupAnchor {
        x,
        top: orb.sel_top.min(y),
        bottom: orb.sel_bottom.max(y),
        origin: Some(orb.center()),
    };
    crate::windows::set_source_editable(orb.editable);
    match text {
        Some(text) if !text.trim().is_empty() => {
            crate::windows::open_lookup_with_text(text, Some(anchor));
        }
        Some(_) => {}
        None => {
            // UI Automation could not read this selection: copy it now. The
            // orb never took the focus, so Ctrl+C reaches the source app.
            let foreground = orb.foreground;
            std::thread::spawn(move || {
                let _reading = READING.lock();
                platform::restore_foreground(foreground);
                let text = crate::selection::read_selected_text();
                if text.trim().is_empty() {
                    debug_println!("[orb] nothing to copy");
                    return;
                }
                crate::windows::open_lookup_with_text(text, Some(anchor));
            });
        }
    }
}

fn orb_housekeeping() {
    let Some(orb) = *ORB.lock() else {
        return;
    };
    if !icons_enabled() {
        dismiss_orb_now();
        return;
    }
    let hovered = platform::cursor_pos()
        .map(|(x, y)| orb.contains(x, y))
        .unwrap_or(false);
    if orb.active_at.elapsed() >= ORB_IDLE_TIMEOUT && !hovered {
        debug_println!("[orb] idle timeout");
        fade_out_orb();
        return;
    }
    // No window is in front for a moment while activation passes between
    // windows: that is not another app taking over.
    let foreground = platform::foreground_window();
    if foreground != 0 && foreground != orb.foreground && !platform::window_is_own(foreground) {
        if orb.foreground == 0 {
            if let Some(current) = ORB.lock().as_mut().filter(|o| o.epoch == orb.epoch) {
                current.foreground = foreground;
            }
        } else {
            debug_println!("[orb] foreground changed");
            fade_out_orb();
            return;
        }
    }
    if platform::key_pressed_since_watch() {
        debug_println!("[orb] typing");
        fade_out_orb();
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use ::windows::core::PCWSTR;
    use ::windows::Win32::Foundation::{HWND, LPARAM, POINT, WPARAM};
    use ::windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use ::windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use ::windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, GetDoubleClickTime};
    use ::windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    use ::windows::Win32::UI::WindowsAndMessaging::{
        GetAncestor, GetCursorInfo, GetCursorPos, GetForegroundWindow, GetSystemMetrics,
        GetWindowThreadProcessId, IsWindow, LoadCursorW, SendMessageTimeoutW, SetForegroundWindow,
        WindowFromPoint, CURSORINFO, GA_ROOT, HTCLIENT, SMTO_ABORTIFHUNG, SM_CXDOUBLECLK,
        SM_CYDOUBLECLK, WM_NCHITTEST,
    };
    use once_cell::sync::OnceCell;

    const HTTRANSPARENT: isize = -1;

    pub fn cursor_pos() -> Option<(i32, i32)> {
        let mut point = POINT::default();
        unsafe { GetCursorPos(&mut point) }.ok()?;
        Some((point.x, point.y))
    }

    pub fn double_click_metrics() -> (u32, i32, i32) {
        unsafe {
            (
                GetDoubleClickTime(),
                GetSystemMetrics(SM_CXDOUBLECLK).max(4),
                GetSystemMetrics(SM_CYDOUBLECLK).max(4),
            )
        }
    }

    pub fn foreground_window() -> isize {
        unsafe { GetForegroundWindow() }.0 as isize
    }

    fn window_pid(hwnd: HWND) -> u32 {
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        pid
    }

    pub fn window_is_own(hwnd: isize) -> bool {
        hwnd != 0 && window_pid(HWND(hwnd as _)) == std::process::id()
    }

    pub fn foreground_is_own_process() -> bool {
        window_is_own(foreground_window())
    }

    /// An exclusive full-screen game or presentation mode. `QUNS_BUSY` is
    /// deliberately not included: Windows reports it for any borderless
    /// full-screen window on any monitor (a video on the second screen, a
    /// full-screen reader), where selecting text should still work.
    fn user_is_in_exclusive_fullscreen_or_presentation() -> bool {
        match unsafe { SHQueryUserNotificationState() } {
            Ok(state) => state == QUNS_RUNNING_D3D_FULL_SCREEN || state == QUNS_PRESENTATION_MODE,
            Err(_) => false,
        }
    }

    /// Whether a left press at (x, y) can start a text selection: it lands
    /// in another app's client area (not a title bar, border or scroll bar)
    /// and no exclusive full-screen game or presentation is running.
    pub fn press_target_eligible(x: i32, y: i32) -> bool {
        if user_is_in_exclusive_fullscreen_or_presentation() {
            return false;
        }
        unsafe {
            let point = POINT { x, y };
            let hwnd = WindowFromPoint(point);
            if hwnd.0.is_null() {
                return false;
            }
            if window_pid(GetAncestor(hwnd, GA_ROOT)) == std::process::id() {
                return false;
            }
            let lparam = LPARAM((((y as u16 as u32) << 16) | (x as u16 as u32)) as i32 as isize);
            let mut result = 0usize;
            let answered = SendMessageTimeoutW(
                hwnd,
                WM_NCHITTEST,
                WPARAM(0),
                lparam,
                SMTO_ABORTIFHUNG,
                40,
                Some(&mut result),
            );
            if answered.0 == 0 {
                // No answer in time: do not block a selection on it.
                return true;
            }
            let hit = result as isize;
            hit == HTCLIENT as isize || hit == HTTRANSPARENT
        }
    }

    /// Whether the current cursor is one a text selection can start or end
    /// under: the I-beam, or an app's own cursor (the reverse arrow of an
    /// editor's line-selection margin is one). The standard pointers - arrow,
    /// hand, resize, cross, busy - mean a window drag, a file rubber band, a
    /// link or a drawing tool; a hidden cursor means a game or a video.
    pub fn cursor_suggests_text() -> bool {
        // IDC_ARROW, WAIT, CROSS, UPARROW, SIZENWSE, SIZENESW, SIZEWE, SIZENS,
        // SIZEALL, NO, HAND, APPSTARTING, HELP, PIN, PERSON.
        const NON_TEXT_CURSORS: [u16; 15] = [
            32512, 32514, 32515, 32516, 32642, 32643, 32644, 32645, 32646, 32648, 32649, 32650,
            32651, 32671, 32672,
        ];
        static NON_TEXT: OnceCell<Vec<isize>> = OnceCell::new();
        let non_text = NON_TEXT.get_or_init(|| {
            NON_TEXT_CURSORS
                .iter()
                .filter_map(|&id| {
                    unsafe { LoadCursorW(None, PCWSTR(id as usize as *const u16)) }.ok()
                })
                .map(|cursor| cursor.0 as isize)
                .filter(|&handle| handle != 0)
                .collect()
        });
        let mut info = CURSORINFO {
            cbSize: std::mem::size_of::<CURSORINFO>() as u32,
            ..Default::default()
        };
        if unsafe { GetCursorInfo(&mut info) }.is_err() {
            return false;
        }
        const CURSOR_SHOWING: u32 = 0x1;
        let handle = info.hCursor.0 as isize;
        info.flags.0 & CURSOR_SHOWING != 0 && handle != 0 && !non_text.contains(&handle)
    }

    /// The work area (left, top, right, bottom) of the monitor at (x, y).
    pub fn work_area_at(x: i32, y: i32) -> Option<(i32, i32, i32, i32)> {
        unsafe {
            let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if !GetMonitorInfoW(monitor, &mut info).as_bool() {
                return None;
            }
            let work = info.rcWork;
            Some((work.left, work.top, work.right, work.bottom))
        }
    }

    /// The executable file name of the app whose window is at (x, y).
    pub fn process_name_at(x: i32, y: i32) -> Option<String> {
        use ::windows::core::PWSTR;
        use ::windows::Win32::Foundation::CloseHandle;
        use ::windows::Win32::System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
            PROCESS_QUERY_LIMITED_INFORMATION,
        };
        unsafe {
            let window = WindowFromPoint(POINT { x, y });
            if window.0.is_null() {
                return None;
            }
            let root = GetAncestor(window, GA_ROOT);
            let mut pid = 0u32;
            GetWindowThreadProcessId(if root.0.is_null() { window } else { root }, Some(&mut pid));
            if pid == 0 {
                return None;
            }
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buffer = [0u16; 1024];
            let mut len = buffer.len() as u32;
            let ok = QueryFullProcessImageNameW(
                process,
                PROCESS_NAME_WIN32,
                PWSTR(buffer.as_mut_ptr()),
                &mut len,
            )
            .is_ok();
            let _ = CloseHandle(process);
            if !ok {
                return None;
            }
            let path = String::from_utf16_lossy(&buffer[..len as usize]);
            path.rsplit('\\').next().map(str::to_string)
        }
    }

    /// Gives the focus back to `hwnd` if something else took it.
    pub fn restore_foreground(hwnd: isize) {
        if hwnd == 0 || foreground_window() == hwnd {
            return;
        }
        unsafe {
            let window = HWND(hwnd as _);
            if IsWindow(Some(window)).as_bool() && SetForegroundWindow(window).as_bool() {
                std::thread::sleep(std::time::Duration::from_millis(60));
            }
        }
    }

    pub fn scale_at(x: i32, y: i32) -> f64 {
        unsafe {
            let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
            let (mut dpi_x, mut dpi_y) = (96u32, 96u32);
            if GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y).is_err() {
                return 1.0;
            }
            dpi_x.max(96) as f64 / 96.0
        }
    }

    /// Whether input arrived after `since_tick` that was not a mouse event,
    /// i.e. the user typed.
    /// Keys that were down when the watch started.
    static HELD_KEYS: parking_lot::Mutex<[bool; 256]> = parking_lot::Mutex::new([false; 256]);

    /// Keyboard keys, without the mouse buttons (0x01-0x06) and F13-F24,
    /// which keep-awake tools press in the background.
    fn watched_keys() -> impl Iterator<Item = usize> {
        (0x08..=0xFE).filter(|vk| !(0x7C..=0x87).contains(vk))
    }

    /// Starts watching the keyboard for `key_pressed_since_watch`: remembers
    /// the keys down now and clears every "pressed since" bit.
    pub fn start_key_watch() {
        let mut held = HELD_KEYS.lock();
        for vk in watched_keys() {
            let state = unsafe { GetAsyncKeyState(vk as i32) } as u16;
            held[vk] = state & 0x8000 != 0;
        }
    }

    /// A key went down since `start_key_watch`, other than one already held
    /// then. Unlike `GetLastInputInfo`, this sees only the keyboard: a
    /// finger resting on a touchpad, a pen or a hook-less mouse report are
    /// not typing.
    pub fn key_pressed_since_watch() -> bool {
        let mut held = HELD_KEYS.lock();
        let mut pressed = false;
        for vk in watched_keys() {
            let state = unsafe { GetAsyncKeyState(vk as i32) } as u16;
            let down = state & 0x8000 != 0;
            if held[vk] {
                held[vk] = down;
            } else if down || state & 1 != 0 {
                pressed = true;
            }
        }
        pressed
    }
}

#[cfg(not(target_os = "windows"))]
mod platform {
    pub fn cursor_pos() -> Option<(i32, i32)> {
        crate::windows::get_mouse_location().ok()
    }

    pub fn double_click_metrics() -> (u32, i32, i32) {
        (500, 8, 8)
    }

    pub fn foreground_window() -> isize {
        0
    }

    pub fn window_is_own(_hwnd: isize) -> bool {
        false
    }

    pub fn foreground_is_own_process() -> bool {
        false
    }

    pub fn press_target_eligible(_x: i32, _y: i32) -> bool {
        true
    }

    pub fn cursor_suggests_text() -> bool {
        true
    }

    pub fn scale_at(_x: i32, _y: i32) -> f64 {
        1.0
    }

    pub fn work_area_at(_x: i32, _y: i32) -> Option<(i32, i32, i32, i32)> {
        None
    }

    pub fn process_name_at(_x: i32, _y: i32) -> Option<String> {
        None
    }

    pub fn restore_foreground(_hwnd: isize) {}

    pub fn start_key_watch() {}

    pub fn key_pressed_since_watch() -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::{is_blocked_app, orb_origin, Orb};
    use std::time::Instant;

    #[test]
    fn blocked_apps_match_by_file_name() {
        let list = "Game.exe\n  mstsc \r\n, code.exe; ";
        assert!(is_blocked_app("game.exe", list));
        assert!(is_blocked_app("MSTSC.EXE", list));
        assert!(is_blocked_app("Code.exe", list));
        assert!(is_blocked_app("C:\\Windows\\System32\\mstsc.exe", list));
        assert!(!is_blocked_app("notepad.exe", list));
        assert!(!is_blocked_app("game.exe", ""));
        assert!(!is_blocked_app("", list));
    }

    const WORK: Option<(i32, i32, i32, i32)> = Some((0, 0, 1920, 1040));

    #[test]
    fn forward_selection_puts_the_orb_below_right_of_its_end() {
        assert_eq!(
            orb_origin((100, 200), (400, 260), false, 1.0, WORK),
            (408, 270)
        );
        // Scaled with the monitor.
        assert_eq!(
            orb_origin((100, 200), (400, 260), false, 2.0, WORK),
            (416, 280)
        );
    }

    #[test]
    fn backward_selection_puts_the_orb_above_left_of_its_start() {
        // Dragged upwards.
        assert_eq!(
            orb_origin((400, 300), (100, 200), false, 1.0, WORK),
            (56, 154)
        );
        // Dragged leftwards on one line.
        assert_eq!(
            orb_origin((400, 200), (100, 202), false, 1.0, WORK),
            (56, 156)
        );
    }

    #[test]
    fn double_click_puts_the_orb_below_the_word() {
        assert_eq!(
            orb_origin((300, 200), (300, 200), true, 1.0, WORK),
            (308, 210)
        );
    }

    #[test]
    fn the_orb_stays_inside_the_work_area() {
        // Near the bottom: flipped above the line.
        assert_eq!(
            orb_origin((100, 1000), (400, 1030), false, 1.0, WORK),
            (408, 984)
        );
        // Near the right edge: pulled in.
        assert_eq!(
            orb_origin((100, 200), (1910, 260), false, 1.0, WORK),
            (1884, 270)
        );
        // Near the top, made backwards: flipped below the line.
        assert_eq!(
            orb_origin((400, 300), (100, 20), false, 1.0, WORK),
            (56, 30)
        );
    }

    #[test]
    fn roaming_over_the_selection_is_not_leaving_the_orb() {
        let orb = Orb {
            left: 500,
            top: 210,
            size: 36,
            scale: 1.0,
            sel_left: 100,
            sel_right: 492,
            sel_top: 186,
            sel_bottom: 214,
            editable: false,
            active_at: Instant::now(),
            foreground: 0,
            epoch: 1,
        };
        // Back over the selected text, and on the orb itself.
        assert_eq!(orb.distance_from_zone(120, 200), 0.0);
        assert_eq!(orb.distance_from_zone(518, 228), 0.0);
        // Below the end of the line: measured from the nearer of the two.
        assert_eq!(orb.distance_from_zone(518, 328), 100.0);
        // Well below the text: moved on.
        assert!(orb.distance_from_zone(120, 400) > 160.0);
    }
}
