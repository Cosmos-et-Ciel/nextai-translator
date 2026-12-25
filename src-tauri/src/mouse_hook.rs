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
    rules: OrbRules,
}

/// The optional ways for the orb to hide, read from the settings when it
/// appears; all off by default. A left click elsewhere and another window
/// coming to the front always hide it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct OrbRules {
    /// The cursor has not come near the orb for this long.
    idle: Option<Duration>,
    /// Logical distance from the orb and its selection that counts as
    /// moving on.
    leave_distance: Option<f64>,
    scroll: bool,
    keyboard: bool,
    /// Right and middle clicks.
    other_buttons: bool,
}

impl OrbRules {
    fn from_config(config: &crate::config::Config) -> Self {
        let on = |flag: Option<bool>| flag.unwrap_or(false);
        let number = |value: Option<f64>, default: f64, min: f64, max: f64| {
            value
                .filter(|v| v.is_finite())
                .unwrap_or(default)
                .clamp(min, max)
        };
        Self {
            idle: on(config.orb_hide_on_idle).then(|| {
                Duration::from_secs_f64(number(
                    config.orb_idle_seconds,
                    ORB_IDLE_TIMEOUT_DEFAULT,
                    1.0,
                    600.0,
                ))
            }),
            leave_distance: on(config.orb_hide_on_leave).then(|| {
                number(
                    config.orb_leave_distance,
                    ORB_LEAVE_DISTANCE_DEFAULT,
                    40.0,
                    2000.0,
                )
            }),
            scroll: on(config.orb_hide_on_scroll),
            keyboard: on(config.orb_hide_on_keyboard),
            other_buttons: on(config.orb_hide_on_other_buttons),
        }
    }

    fn current() -> Self {
        crate::config::get_config()
            .map(|config| Self::from_config(&config))
            .unwrap_or_default()
    }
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
    /// The pointer was the system I-beam at a press of this click sequence.
    ibeam: bool,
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
/// Logical gap between the selected text and the orb's hit box when it sits
/// beside the selection (the disc is drawn 2px inside that box).
const ORB_BESIDE_GAP: f64 = 2.0;
/// Logical slack around the selection's rectangles within which the mouse
/// must have been let go for them to be trusted.
const SELECTION_RECT_SLACK: f64 = 32.0;
/// After the orb appears, checks whether an app's own selection toolbar
/// came up under it, for toolbars that show a moment after the selection.
/// The last one is for Chromium apps, whose accessibility tree can take a
/// moment to fill in after the first query (Antigravity, VS Code).
const ORB_AVOID_RECHECKS: [Duration; 3] = [
    Duration::from_millis(250),
    Duration::from_millis(400),
    Duration::from_millis(600),
];
const ORB_LINE_OFFSET: f64 = 10.0;
/// Seconds without the cursor coming near the orb before it fades, when
/// that rule is on.
const ORB_IDLE_TIMEOUT_DEFAULT: f64 = 8.0;
/// Logical distance from the orb's centre within which cursor movement
/// counts as heading for it, restarting the idle timeout.
const ORB_NEAR_DISTANCE: f64 = 64.0;
/// Logical distance from the orb and its selection past which the cursor
/// has moved on, when that rule is on.
const ORB_LEAVE_DISTANCE_DEFAULT: f64 = 160.0;
/// How often the worker checks the idle timeout, the foreground window and
/// the keyboard while the orb is up.
const ORB_HOUSEKEEPING_INTERVAL: Duration = Duration::from_millis(40);
/// The orb fading away and opening into the popup (the page's `discOut`
/// and `discBloom`), at speed 1: both are divided by the motion speed.
const ORB_FADE: Duration = Duration::from_millis(150);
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
    let hook_result = mouse_manager.hook(Box::new(move |event| {
        // This runs inside a system callback, where a panic cannot unwind and
        // aborts the whole app: drop the event instead.
        let handle = std::panic::AssertUnwindSafe(|| on_hook_event(&tx, event));
        let _ = std::panic::catch_unwind(handle);
    }));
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
    let mut sequence_ibeam = false;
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
                let eligible = !on_orb
                    && icons_enabled()
                    && platform::press_target_eligible(x, y)
                    && !(orb_off_in_fullscreen() && platform::fullscreen_window_at(x, y));
                let text_cursor = eligible && platform::cursor_suggests_text();
                sequence_text_cursor = text_cursor || (clicks > 1 && sequence_text_cursor);
                let ibeam = eligible && platform::cursor_is_ibeam();
                sequence_ibeam = ibeam || (clicks > 1 && sequence_ibeam);
                press = Some(Press {
                    x,
                    y,
                    at,
                    on_orb,
                    eligible,
                    text_cursor: sequence_text_cursor,
                    ibeam: sequence_ibeam,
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
                    let left = orb.rules.leave_distance.is_some_and(|distance| {
                        orb.distance_from_zone(x, y) > distance * orb.scale
                    });
                    if left {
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
            Ok(HookEvent::Scroll) => {
                if ORB.lock().is_some_and(|orb| orb.rules.scroll) {
                    debug_println!("[orb] scroll");
                    fade_out_orb();
                }
            }
            Ok(HookEvent::OtherPress) => {
                if ORB.lock().is_some_and(|orb| orb.rules.other_buttons) {
                    debug_println!("[orb] right or middle click");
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

/// No orb over full-screen windows, unless the user turned that off.
fn orb_off_in_fullscreen() -> bool {
    crate::config::get_config()
        .ok()
        .and_then(|c| c.orb_off_in_fullscreen)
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
    let ibeam = p.ibeam || platform::cursor_is_ibeam();
    let gesture_window = platform::foreground_window();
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
                // Nothing says text was selected. Offer the copy-on-click
                // orb only under the system I-beam or in a control with a
                // text caret: a game's own pointer passes for a text cursor,
                // and UI Automation sees nothing in a game either.
                (crate::selection::Probe::Unknown, editable)
                    if (ibeam || editable) && crate::selection::copy_is_safe() =>
                {
                    (None, editable)
                }
                (crate::selection::Probe::Unknown, _) => return,
            }
        } else {
            // A double click can have opened another window: the copy would
            // land there.
            if platform::foreground_window() != gesture_window {
                return;
            }
            let text = crate::selection::read_selected_text();
            if text.trim().is_empty() {
                return;
            }
            (Some(text), crate::selection::focus_has_caret())
        };
        let lines = if orb_beside_selection() {
            crate::selection::selection_lines()
        } else {
            None
        };
        if GESTURE.load(Ordering::Acquire) != gesture {
            return;
        }
        // The source app is still in front: remember it for "insert".
        crate::insertion::remember_active_window();
        *ORB_TEXT.lock() = text;
        show_orb(press, (x, y), is_multi_click, editable, lines);
    });
}

/// Text selected with the mouse in our own full window gets the orb, too.
/// The hook leaves our windows alone; the page tells the text and where its
/// lines are, in physical pixels on the screen.
#[tauri::command]
#[specta::specta]
pub async fn offer_lookup(text: String, lines: Vec<(i32, i32, i32, i32)>) {
    let Some(cursor) = platform::cursor_pos() else {
        return;
    };
    if !icons_enabled() || text.trim().is_empty() || !platform::foreground_is_own_process() {
        return;
    }
    let lines = orb_beside_selection().then_some(lines);
    *ORB_TEXT.lock() = Some(text);
    show_orb(cursor, cursor, false, false, lines);
}

/// The orb goes beside the selected text, not where the mouse was let go.
fn orb_beside_selection() -> bool {
    crate::config::get_config()
        .ok()
        .and_then(|c| c.orb_position)
        .map(|position| position != "cursor")
        .unwrap_or(true)
}

/// The orb keeps off apps' own selection toolbars and other windows.
fn orb_avoids_toolbars() -> bool {
    crate::config::get_config()
        .ok()
        .and_then(|c| c.orb_avoid_toolbars)
        .unwrap_or(true)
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
    platform::process_names_at(x, y)
        .iter()
        .any(|name| is_blocked_app(name, &list))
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

/// Where the orb could go beside a cursor-placed selection: `orb_origin`
/// first, then the other side of the release point.
fn cursor_candidates(
    press: (i32, i32),
    release: (i32, i32),
    multi_click: bool,
    scale: f64,
    work: Option<(i32, i32, i32, i32)>,
) -> Vec<(i32, i32)> {
    let size = (ORB_LOGICAL_SIZE * scale).round() as i32;
    let side = (ORB_SIDE_OFFSET * scale).round() as i32;
    let off_line = (ORB_LINE_OFFSET * scale).round() as i32;
    let (x, y) = release;
    let mut spots = vec![orb_origin(press, release, multi_click, scale, work)];
    for spot in [
        (x + side, y + off_line),
        (x - side - size, y - off_line - size),
    ] {
        let spot = clamp_to_work(spot, size, work);
        if !spots.contains(&spot) {
            spots.push(spot);
        }
    }
    spots
}

fn clamp_to_work(spot: (i32, i32), size: i32, work: Option<(i32, i32, i32, i32)>) -> (i32, i32) {
    match work {
        Some((left, top, right, bottom)) => (
            spot.0.clamp(left, (right - size).max(left)),
            spot.1.clamp(top, (bottom - size).max(top)),
        ),
        None => spot,
    }
}

/// The selection's rectangles, if the mouse was let go on or near them:
/// some apps report rectangles for something else, or in other units.
fn trusted_lines(
    lines: Option<Vec<(i32, i32, i32, i32)>>,
    release: (i32, i32),
    scale: f64,
) -> Option<Vec<(i32, i32, i32, i32)>> {
    let lines = lines?;
    let (left, top, right, bottom) = union_of(&lines)?;
    let slack = (SELECTION_RECT_SLACK * scale).round() as i32;
    let (x, y) = release;
    (x >= left - slack && x <= right + slack && y >= top - slack && y <= bottom + slack)
        .then_some(lines)
}

fn union_of(lines: &[(i32, i32, i32, i32)]) -> Option<(i32, i32, i32, i32)> {
    let first = *lines.first()?;
    Some(lines.iter().fold(first, |a, r| {
        (a.0.min(r.0), a.1.min(r.1), a.2.max(r.2), a.3.max(r.3))
    }))
}

/// Where the orb could go beside a selection whose rectangles are `lines`
/// (reading order), best first: just after its end on its last line, under
/// that end, above its start, before its start. Spots that do not fit on
/// the work area are left out; with none left, the first one is clamped.
fn selection_candidates(
    lines: &[(i32, i32, i32, i32)],
    scale: f64,
    work: Option<(i32, i32, i32, i32)>,
) -> Vec<(i32, i32)> {
    let size = (ORB_LOGICAL_SIZE * scale).round() as i32;
    let gap = (ORB_BESIDE_GAP * scale).round() as i32;
    let (Some(&first), Some(&last)) = (lines.first(), lines.last()) else {
        return Vec::new();
    };
    let middle = |line: (i32, i32, i32, i32)| (line.1 + line.3) / 2 - size / 2;
    let spots = [
        (last.2 + gap, middle(last)),
        (last.2 - size, last.3 + gap),
        (first.0, first.1 - gap - size),
        (first.0 - gap - size, middle(first)),
    ];
    let fits = |&(x, y): &(i32, i32)| match work {
        Some((left, top, right, bottom)) => {
            x >= left && y >= top && x + size <= right && y + size <= bottom
        }
        None => true,
    };
    let mut out: Vec<(i32, i32)> = Vec::new();
    for spot in spots.iter().filter(|spot| fits(spot)) {
        if !out.contains(spot) {
            out.push(*spot);
        }
    }
    if out.is_empty() {
        out.push(clamp_to_work(spots[0], size, work));
    }
    out
}

/// Whether something other than the selection's own text is where an orb
/// at `spot` would be: another window (a popup, another app's toolbar), or
/// one of the app's own controls such as an editor's selection toolbar.
fn spot_taken(spot: (i32, i32), size: i32, scale: f64, app: isize) -> bool {
    let inset = (4.0 * scale).round() as i32;
    let (left, top, right, bottom) = (
        spot.0 + inset,
        spot.1 + inset,
        spot.0 + size - inset,
        spot.1 + size - inset,
    );
    let points = [
        (spot.0 + size / 2, spot.1 + size / 2),
        (left, top),
        (right, top),
        (left, bottom),
        (right, bottom),
    ];
    if app != 0
        && points
            .iter()
            .any(|&(x, y)| platform::foreign_window_at(x, y, app))
    {
        return true;
    }
    crate::selection::app_controls_at(&points)
}

/// Moves a shown orb off an app's selection toolbar that came up under it
/// after it appeared.
fn recheck_orb_spot(epoch: u64, candidates: Vec<(i32, i32)>) {
    std::thread::spawn(move || {
        for delay in ORB_AVOID_RECHECKS {
            std::thread::sleep(delay);
            let Some(orb) = *ORB.lock() else {
                return;
            };
            if orb.epoch != epoch {
                return;
            }
            // Never pull the orb from under the cursor.
            if ORB_HOVERED.load(Ordering::Acquire) {
                continue;
            }
            let current = (orb.left, orb.top);
            if !spot_taken(current, orb.size, orb.scale, orb.foreground) {
                continue;
            }
            let Some(&next) = candidates.iter().find(|&&spot| {
                spot != current && !spot_taken(spot, orb.size, orb.scale, orb.foreground)
            }) else {
                continue;
            };
            {
                let mut guard = ORB.lock();
                let Some(moved) = guard.as_mut().filter(|o| o.epoch == epoch) else {
                    return;
                };
                moved.left = next.0;
                moved.top = next.1;
            }
            debug_println!("[orb] moved off a toolbar");
            let window_size =
                (crate::windows::THUMB_WINDOW_LOGICAL_SIZE * orb.scale).round() as i32;
            let margin = (window_size - orb.size) / 2;
            let from = ((current.0 - next.0).signum(), (current.1 - next.1).signum());
            crate::windows::show_thumb(next.0 - margin, next.1 - margin, window_size, from);
            // Faded while it moved: hide the window it showed again.
            let still_up = ORB.lock().is_some_and(|o| o.epoch == epoch);
            if !still_up && ORB_EPOCH.load(Ordering::Acquire) == epoch {
                crate::windows::close_thumb();
                return;
            }
            if let Some((x, y)) = platform::cursor_pos() {
                if let Some(orb) = *ORB.lock() {
                    set_orb_hovered(orb.contains(x, y));
                }
            }
        }
    });
}

fn show_orb(
    press: (i32, i32),
    release: (i32, i32),
    multi_click: bool,
    editable: bool,
    lines: Option<Vec<(i32, i32, i32, i32)>>,
) {
    let (x, y) = release;
    let scale = platform::scale_at(x, y);
    let work = platform::work_area_at(x, y);
    let size = (ORB_LOGICAL_SIZE * scale).round() as i32;
    let lines = trusted_lines(lines, release, scale);
    let candidates = match &lines {
        Some(lines) => selection_candidates(lines, scale, work),
        None => cursor_candidates(press, release, multi_click, scale, work),
    };
    let foreground = platform::foreground_window();
    // Our own window has no selection toolbar.
    let avoid = orb_avoids_toolbars() && !platform::window_is_own(foreground);
    let (left, top) = if avoid {
        candidates
            .iter()
            .copied()
            .find(|&spot| !spot_taken(spot, size, scale, foreground))
            .unwrap_or(candidates[0])
    } else {
        candidates[0]
    };
    let line = (LINE_ALLOWANCE * scale).round() as i32;
    let (sel_left, sel_top, sel_right, sel_bottom) = match lines.as_deref().and_then(union_of) {
        Some(bounds) => bounds,
        None if multi_click => (x - line, y - line, x + line, y + line),
        None => (
            press.0.min(x),
            press.1.min(y) - line,
            press.0.max(x),
            press.1.max(y) + line,
        ),
    };
    // The disc slides in from the end of the selection, or from the cursor.
    let emerge = match lines.as_deref().and_then(|lines| lines.last()) {
        Some(&(_, line_top, line_right, line_bottom)) => (line_right, (line_top + line_bottom) / 2),
        None => release,
    };
    let epoch = ORB_EPOCH.fetch_add(1, Ordering::AcqRel) + 1;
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
        foreground,
        epoch,
        rules: OrbRules::current(),
    };
    if orb.rules.keyboard {
        // Keys still down now (a Shift that extended the selection) are not
        // typing until they are let go.
        platform::start_key_watch();
    }
    *ORB.lock() = Some(orb);
    ORB_HOVERED.store(false, Ordering::Release);
    ORB_VISIBLE.store(true, Ordering::Release);
    // The window is larger than the hit box, with the disc in its middle.
    let window_size = (crate::windows::THUMB_WINDOW_LOGICAL_SIZE * scale).round() as i32;
    let margin = (window_size - size) / 2;
    let (cx, cy) = orb.center();
    let from = ((emerge.0 - cx).signum(), (emerge.1 - cy).signum());
    crate::windows::show_thumb(left - margin, top - margin, window_size, from);
    crate::fetch::warm_up_connection();
    if let Some((x, y)) = platform::cursor_pos() {
        set_orb_hovered(orb.contains(x, y));
    }
    if avoid && candidates.len() > 1 {
        recheck_orb_spot(epoch, candidates);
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
    let fade = ORB_FADE.div_f64(crate::config::motion_speed());
    std::thread::spawn(move || {
        std::thread::sleep(fade);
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
    let bloom = ORB_BLOOM.div_f64(crate::config::motion_speed());
    std::thread::spawn(move || {
        std::thread::sleep(bloom);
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
    if orb
        .rules
        .idle
        .is_some_and(|idle| orb.active_at.elapsed() >= idle)
        && !hovered
    {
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
    if orb.rules.keyboard && platform::key_pressed_since_watch() {
        debug_println!("[orb] typing");
        fade_out_orb();
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use ::windows::core::PCWSTR;
    use ::windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WPARAM};
    use ::windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use ::windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
    use ::windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, GetDoubleClickTime};
    use ::windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    use ::windows::Win32::UI::WindowsAndMessaging::{
        GetAncestor, GetClassNameW, GetClipCursor, GetCursorInfo, GetCursorPos,
        GetForegroundWindow, GetSystemMetrics, GetWindowLongW, GetWindowRect,
        GetWindowThreadProcessId, IsWindow, IsZoomed, LoadCursorW, SendMessageTimeoutW,
        SetForegroundWindow, WindowFromPoint, CURSORINFO, GA_PARENT, GA_ROOT, GWL_STYLE, HTCLIENT,
        SMTO_ABORTIFHUNG, SM_CXDOUBLECLK, SM_CXVIRTUALSCREEN, SM_CYDOUBLECLK, SM_CYVIRTUALSCREEN,
        SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, WM_NCHITTEST, WS_CAPTION,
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

    /// Whether a window other than `app` (a top-level window) and our own
    /// is the one at (x, y).
    pub fn foreign_window_at(x: i32, y: i32, app: isize) -> bool {
        unsafe {
            let window = WindowFromPoint(POINT { x, y });
            if window.0.is_null() {
                return false;
            }
            let root = GetAncestor(window, GA_ROOT);
            let root = if root.0.is_null() { window } else { root };
            let root = root.0 as isize;
            root != app && !window_is_own(root)
        }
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

    /// The top-level window at (x, y), or the window itself when it has
    /// none above it.
    fn root_window_at(x: i32, y: i32) -> Option<HWND> {
        unsafe {
            let window = WindowFromPoint(POINT { x, y });
            if window.0.is_null() {
                return None;
            }
            let root = GetAncestor(window, GA_ROOT);
            Some(if root.0.is_null() { window } else { root })
        }
    }

    fn window_rect(hwnd: HWND) -> Option<RECT> {
        let mut rect = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut rect) }.ok()?;
        Some(rect)
    }

    fn covers(outer: &RECT, inner: &RECT) -> bool {
        outer.left <= inner.left
            && outer.top <= inner.top
            && outer.right >= inner.right
            && outer.bottom >= inner.bottom
    }

    /// The window at (x, y) fills its whole monitor, taskbar included: a
    /// game in full-screen or borderless full-screen mode, a full-screen
    /// video or slide show, a browser after F11. A maximised window with a
    /// title bar is not one, even where an auto-hidden taskbar lets it reach
    /// every edge; nor is the desktop.
    pub fn fullscreen_window_at(x: i32, y: i32) -> bool {
        let Some(root) = root_window_at(x, y) else {
            return false;
        };
        unsafe {
            let mut class = [0u16; 64];
            let length = GetClassNameW(root, &mut class).max(0) as usize;
            let class = String::from_utf16_lossy(&class[..length.min(class.len())]);
            if matches!(
                class.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            ) {
                return false;
            }
            let style = GetWindowLongW(root, GWL_STYLE) as u32;
            if IsZoomed(root).as_bool() && style & WS_CAPTION.0 == WS_CAPTION.0 {
                return false;
            }
            let Some(rect) = window_rect(root) else {
                return false;
            };
            let monitor = MonitorFromWindow(root, MONITOR_DEFAULTTONEAREST);
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            GetMonitorInfoW(monitor, &mut info).as_bool() && covers(&rect, &info.rcMonitor)
        }
    }

    /// The cursor is held inside the window at (x, y), as a game, a virtual
    /// machine or a full-screen remote desktop holds it: no app confines it
    /// for selecting text.
    fn cursor_confined_to_window_at(x: i32, y: i32) -> bool {
        unsafe {
            let mut clip = RECT::default();
            if GetClipCursor(&mut clip).is_err() {
                return false;
            }
            let left = GetSystemMetrics(SM_XVIRTUALSCREEN);
            let top = GetSystemMetrics(SM_YVIRTUALSCREEN);
            let screen = RECT {
                left,
                top,
                right: left + GetSystemMetrics(SM_CXVIRTUALSCREEN),
                bottom: top + GetSystemMetrics(SM_CYVIRTUALSCREEN),
            };
            if covers(&clip, &screen) {
                return false;
            }
            let Some(rect) = root_window_at(x, y).and_then(window_rect) else {
                return false;
            };
            // The window's rectangle includes its invisible resize borders.
            let slack = 16;
            let around = RECT {
                left: rect.left - slack,
                top: rect.top - slack,
                right: rect.right + slack,
                bottom: rect.bottom + slack,
            };
            covers(&around, &clip)
        }
    }

    /// Whether a left press at (x, y) can start a text selection: it lands
    /// in another app's client area (not a title bar, border or scroll bar),
    /// no exclusive full-screen game or presentation is running and the
    /// window there does not hold the cursor captive.
    pub fn press_target_eligible(x: i32, y: i32) -> bool {
        if user_is_in_exclusive_fullscreen_or_presentation() {
            return false;
        }
        if cursor_confined_to_window_at(x, y) {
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

    /// Whether the pointer is the system I-beam: the one most apps show
    /// over selectable text, and that no game draws as its own cursor.
    pub fn cursor_is_ibeam() -> bool {
        // IDC_IBEAM
        static IBEAM: OnceCell<isize> = OnceCell::new();
        let ibeam = *IBEAM.get_or_init(|| {
            unsafe { LoadCursorW(None, PCWSTR(32513usize as *const u16)) }
                .map(|cursor| cursor.0 as isize)
                .unwrap_or(0)
        });
        let mut info = CURSORINFO {
            cbSize: std::mem::size_of::<CURSORINFO>() as u32,
            ..Default::default()
        };
        if ibeam == 0 || unsafe { GetCursorInfo(&mut info) }.is_err() {
            return false;
        }
        const CURSOR_SHOWING: u32 = 0x1;
        info.flags.0 & CURSOR_SHOWING != 0 && info.hCursor.0 as isize == ibeam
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

    /// The executable file names of the apps whose windows are at (x, y):
    /// the window under the point and each window it sits in, up to the
    /// top-level one, one name per process. An app can host another
    /// process's window: WPS Office's frame (wps.exe) holds WPS 表格's
    /// sheet (et.exe), so blocking et.exe has to look below the top level.
    pub fn process_names_at(x: i32, y: i32) -> Vec<String> {
        let mut pids: Vec<u32> = Vec::new();
        unsafe {
            let mut window = WindowFromPoint(POINT { x, y });
            let root = GetAncestor(window, GA_ROOT);
            for _ in 0..32 {
                if window.0.is_null() {
                    break;
                }
                let pid = window_pid(window);
                if pid != 0 && !pids.contains(&pid) {
                    pids.push(pid);
                }
                // Stop at the top-level window: its parent is the desktop.
                if window == root {
                    break;
                }
                window = GetAncestor(window, GA_PARENT);
            }
        }
        pids.into_iter().filter_map(process_file_name).collect()
    }

    fn process_file_name(pid: u32) -> Option<String> {
        use ::windows::core::PWSTR;
        use ::windows::Win32::Foundation::CloseHandle;
        use ::windows::Win32::System::Threading::{
            OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
            PROCESS_QUERY_LIMITED_INFORMATION,
        };
        unsafe {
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

    pub fn foreign_window_at(_x: i32, _y: i32, _app: isize) -> bool {
        false
    }

    pub fn press_target_eligible(_x: i32, _y: i32) -> bool {
        true
    }

    pub fn cursor_suggests_text() -> bool {
        true
    }

    pub fn cursor_is_ibeam() -> bool {
        true
    }

    pub fn fullscreen_window_at(_x: i32, _y: i32) -> bool {
        false
    }

    pub fn scale_at(_x: i32, _y: i32) -> f64 {
        1.0
    }

    pub fn work_area_at(_x: i32, _y: i32) -> Option<(i32, i32, i32, i32)> {
        None
    }

    pub fn process_names_at(_x: i32, _y: i32) -> Vec<String> {
        Vec::new()
    }

    pub fn restore_foreground(_hwnd: isize) {}

    pub fn start_key_watch() {}

    pub fn key_pressed_since_watch() -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::{is_blocked_app, orb_origin, selection_candidates, trusted_lines, Orb, OrbRules};
    use std::time::Duration;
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
            rules: OrbRules::default(),
        };
        // Back over the selected text, and on the orb itself.
        assert_eq!(orb.distance_from_zone(120, 200), 0.0);
        assert_eq!(orb.distance_from_zone(518, 228), 0.0);
        // Below the end of the line: measured from the nearer of the two.
        assert_eq!(orb.distance_from_zone(518, 328), 100.0);
        // Well below the text: moved on.
        assert!(orb.distance_from_zone(120, 400) > 160.0);
    }

    #[test]
    fn the_orb_sits_just_after_the_selection_end() {
        // One word on a 20px line, ending at x = 300.
        let lines = [(240, 200, 300, 220)];
        let spots = selection_candidates(&lines, 1.0, WORK);
        // After the end, centred on the line; then under the end; then
        // above the start; then before it.
        assert_eq!(spots[0], (302, 192));
        assert_eq!(spots[1], (264, 222));
        assert_eq!(spots[2], (240, 162));
        assert_eq!(spots[3], (202, 192));
        // Ending at the right edge of the screen: the spot after it is out.
        let lines = [(1800, 200, 1910, 220)];
        assert_eq!(selection_candidates(&lines, 1.0, WORK)[0], (1874, 222));
        // A multi-line selection: after the end of its last line, above
        // the start of its first.
        let lines = [(500, 100, 900, 120), (40, 120, 200, 140)];
        let spots = selection_candidates(&lines, 1.0, WORK);
        assert_eq!(spots[0], (202, 112));
        assert!(spots.contains(&(500, 62)));
    }

    #[test]
    fn selection_rects_far_from_the_mouse_are_not_trusted() {
        let lines = Some(vec![(240, 200, 300, 220)]);
        assert!(trusted_lines(lines.clone(), (298, 210), 1.0).is_some());
        assert!(trusted_lines(lines.clone(), (330, 245), 1.0).is_some());
        assert!(trusted_lines(lines, (900, 600), 1.0).is_none());
        assert!(trusted_lines(Some(vec![]), (0, 0), 1.0).is_none());
    }

    #[test]
    fn orb_rules_are_off_unless_turned_on() {
        let config = crate::config::Config::default();
        assert_eq!(OrbRules::from_config(&config), OrbRules::default());

        let config = crate::config::Config {
            orb_hide_on_idle: Some(true),
            orb_idle_seconds: None,
            orb_hide_on_leave: Some(true),
            orb_leave_distance: Some(5.0),
            orb_hide_on_keyboard: Some(true),
            ..Default::default()
        };
        let rules = OrbRules::from_config(&config);
        assert_eq!(rules.idle, Some(Duration::from_secs(8)));
        // Clamped: a distance that small would hide it on the first move.
        assert_eq!(rules.leave_distance, Some(40.0));
        assert!(rules.keyboard && !rules.scroll && !rules.other_buttons);

        // A value without its switch does nothing.
        let config = crate::config::Config {
            orb_idle_seconds: Some(3.0),
            ..Default::default()
        };
        assert_eq!(OrbRules::from_config(&config).idle, None);
    }
}
