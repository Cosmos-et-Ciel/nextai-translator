//! Reads the user's current text selection.
//!
//! On Windows the selection is copied by synthesising Ctrl+C in the
//! foreground app. Unlike the `get-selected-text` crate this module:
//! - never writes a placeholder first: `GetClipboardSequenceNumber` tells
//!   whether the copy happened, so with nothing selected the clipboard is
//!   left completely untouched;
//! - puts back every format the clipboard held before (files, HTML, rich
//!   text, images...), not only plain text or a bitmap;
//! - marks the restored content as excluded from clipboard history and cloud
//!   sync, so restoring does not add a duplicate Win+V entry. The entry the
//!   target app itself writes for the copy still reaches the history.

/// What a look at the selection without the clipboard found.
pub enum Probe {
    /// The selected text.
    Text(String),
    /// The focused control answered: nothing is selected.
    Empty,
    /// A password field: never read, by any means.
    Protected,
    /// The focused control cannot tell; only a copy can.
    Unknown,
}

/// The user chose "smart" selection reading (UI Automation first), the default.
pub fn smart_mode() -> bool {
    crate::config::get_config()
        .ok()
        .and_then(|c| c.selection_read_mode)
        .map(|mode| mode != "compat")
        .unwrap_or(true)
}

#[cfg(target_os = "windows")]
pub fn read_selected_text() -> String {
    win::read_selected_text()
}

#[cfg(not(target_os = "windows"))]
pub fn read_selected_text() -> String {
    get_selected_text::get_selected_text().unwrap_or_default()
}

/// Whether a copy may be tried in the window in front: Ctrl+C interrupts a
/// console program and copies files in Explorer or on the desktop.
#[cfg(target_os = "windows")]
pub fn copy_is_safe() -> bool {
    crate::utils::can_send_copy_shortcut_to(crate::utils::foreground_window_id())
}

#[cfg(not(target_os = "windows"))]
pub fn copy_is_safe() -> bool {
    true
}

/// Reads the selection without the clipboard where the app allows it. Also
/// tells whether the focused control accepts input (for "替换").
#[cfg(target_os = "windows")]
pub fn probe_selection() -> (Probe, bool) {
    uia::probe()
}

#[cfg(not(target_os = "windows"))]
pub fn probe_selection() -> (Probe, bool) {
    (Probe::Unknown, false)
}

/// Whether the focused control of the foreground app accepts input, judged
/// without UI Automation: it shows a text caret.
#[cfg(target_os = "windows")]
pub fn focus_has_caret() -> bool {
    uia::focus_has_caret()
}

#[cfg(not(target_os = "windows"))]
pub fn focus_has_caret() -> bool {
    false
}

/// Where the selection is on screen, in physical pixels: the left edge of
/// its last line and its top and bottom - or, failing that, the text caret.
/// For placing the popup when the hotkey was pressed (the mouse may be
/// anywhere after a keyboard selection).
#[cfg(target_os = "windows")]
pub fn selection_anchor() -> Option<(i32, i32, i32)> {
    let bounds = if smart_mode() {
        uia::selection_bounds()
    } else {
        None
    };
    bounds.or_else(uia::caret_bounds)
}

#[cfg(not(target_os = "windows"))]
pub fn selection_anchor() -> Option<(i32, i32, i32)> {
    None
}

/// The selection's rectangles - one per line or run - as (left, top,
/// right, bottom) in physical screen pixels and reading order, from UI
/// Automation; `None` in compat mode or where the app does not say.
#[cfg(target_os = "windows")]
pub fn selection_lines() -> Option<Vec<(i32, i32, i32, i32)>> {
    if !smart_mode() {
        return None;
    }
    let rects = uia::selection_rects()?;
    Some(
        rects
            .into_iter()
            .map(|(x, y, w, h)| {
                (
                    x.round() as i32,
                    y.round() as i32,
                    (x + w).round() as i32,
                    (y + h).round() as i32,
                )
            })
            .collect(),
    )
}

#[cfg(not(target_os = "windows"))]
pub fn selection_lines() -> Option<Vec<(i32, i32, i32, i32)>> {
    None
}

/// Whether one of an app's own controls - a button, toolbar or menu, such
/// as an editor's selection toolbar - is under any of these points. Asks UI
/// Automation, so only in smart mode.
#[cfg(target_os = "windows")]
pub fn app_controls_at(points: &[(i32, i32)]) -> bool {
    smart_mode() && uia::controls_at(points)
}

#[cfg(not(target_os = "windows"))]
pub fn app_controls_at(_points: &[(i32, i32)]) -> bool {
    false
}

/// The selection and whether its control is editable, for an explicit
/// request (the hotkey): UI Automation first in smart mode, then the copy -
/// also when UI Automation saw no selection, since the user says there is one.
pub fn read_selection() -> (String, bool) {
    if smart_mode() {
        let (probe, editable) = probe_selection();
        return match probe {
            Probe::Text(text) => (text, editable),
            Probe::Protected => (String::new(), false),
            Probe::Empty | Probe::Unknown => (read_selected_text(), editable || focus_has_caret()),
        };
    }
    let editable = focus_has_caret();
    (read_selected_text(), editable)
}

/// Pastes `text` into the focused control, then puts the clipboard back as
/// it was. The pasted text itself stays out of clipboard history.
#[cfg(target_os = "windows")]
pub fn paste_text(text: &str) -> Result<(), String> {
    win::paste_text(text)
}

#[cfg(not(target_os = "windows"))]
pub fn paste_text(text: &str) -> Result<(), String> {
    use enigo::{Enigo, Keyboard, Settings};
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    let _input_lock = crate::utils::INPUT_LOCK.lock();
    enigo.text(text).map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
mod win {
    use std::thread;
    use std::time::{Duration, Instant};

    use ::windows::core::{w, PCWSTR};
    use ::windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL};
    use ::windows::Win32::Graphics::Gdi::{CopyEnhMetaFileW, DeleteEnhMetaFile, HENHMETAFILE};
    use ::windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData,
        GetClipboardSequenceNumber, IsClipboardFormatAvailable, OpenClipboard,
        RegisterClipboardFormatW, SetClipboardData,
    };
    use ::windows::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE,
    };
    use ::windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
        KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, VIRTUAL_KEY, VK_C, VK_CONTROL,
        VK_LCONTROL, VK_LMENU, VK_LSHIFT, VK_LWIN, VK_MENU, VK_RCONTROL, VK_RMENU, VK_RSHIFT,
        VK_RWIN, VK_V,
    };

    const CF_BITMAP: u32 = 2;
    const CF_METAFILEPICT: u32 = 3;
    const CF_PALETTE: u32 = 9;
    const CF_UNICODETEXT: u32 = 13;
    const CF_ENHMETAFILE: u32 = 14;
    const CF_OWNERDISPLAY: u32 = 0x0080;
    const CF_DSPTEXT: u32 = 0x0081;
    const CF_DSPBITMAP: u32 = 0x0082;
    const CF_DSPMETAFILEPICT: u32 = 0x0083;
    const CF_DSPENHMETAFILE: u32 = 0x008E;
    const CF_PRIVATEFIRST: u32 = 0x0200;
    const CF_GDIOBJLAST: u32 = 0x03FF;

    /// Delay-rendered formats (Excel, Office) are produced on demand and can
    /// be slow or huge; the snapshot keeps what fits these budgets.
    const SNAPSHOT_TIME_BUDGET: Duration = Duration::from_millis(250);
    const SNAPSHOT_FORMAT_LIMIT: usize = 32 * 1024 * 1024;
    const SNAPSHOT_TOTAL_LIMIT: usize = 64 * 1024 * 1024;
    /// How long the target app gets to answer Ctrl+C.
    const COPY_TIMEOUT: Duration = Duration::from_millis(450);
    /// How long the target app gets to read the clipboard after Ctrl+V.
    /// Browsers and Electron apps read it asynchronously.
    const PASTE_SETTLE: Duration = Duration::from_millis(350);
    /// An unassigned virtual key: pressing it while Alt or Win is down keeps
    /// their synthetic release from opening the menu bar or the Start menu.
    const VK_MENU_MASK: u16 = 0xE8;

    enum SavedData {
        Bytes(Vec<u8>),
        EnhMetaFile(HENHMETAFILE),
    }

    struct Snapshot {
        items: Vec<(u32, SavedData)>,
    }

    impl Drop for Snapshot {
        fn drop(&mut self) {
            for (_, data) in self.items.drain(..) {
                if let SavedData::EnhMetaFile(handle) = data {
                    unsafe {
                        let _ = DeleteEnhMetaFile(Some(handle));
                    }
                }
            }
        }
    }

    struct OpenClipboardGuard;

    impl Drop for OpenClipboardGuard {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseClipboard();
            }
        }
    }

    fn open_clipboard(timeout: Duration) -> Option<OpenClipboardGuard> {
        let start = Instant::now();
        loop {
            // No owner window: nothing is delay-rendered, so no window needs
            // to answer WM_RENDERFORMAT or WM_DESTROYCLIPBOARD.
            if unsafe { OpenClipboard(None) }.is_ok() {
                return Some(OpenClipboardGuard);
            }
            if start.elapsed() >= timeout {
                return None;
            }
            thread::sleep(Duration::from_millis(5));
        }
    }

    fn should_skip_format(format: u32) -> bool {
        // CF_BITMAP is synthesised from the DIB formats that are saved, and
        // the others are GDI handles, owner-drawn or private formats whose
        // handles cannot be copied as plain memory.
        matches!(
            format,
            CF_BITMAP
                | CF_METAFILEPICT
                | CF_PALETTE
                | CF_OWNERDISPLAY
                | CF_DSPTEXT
                | CF_DSPBITMAP
                | CF_DSPMETAFILEPICT
                | CF_DSPENHMETAFILE
        ) || (CF_PRIVATEFIRST..=CF_GDIOBJLAST).contains(&format)
    }

    unsafe fn copy_global(handle: HANDLE) -> Option<Vec<u8>> {
        let global = HGLOBAL(handle.0);
        let size = GlobalSize(global);
        if size == 0 || size > SNAPSHOT_FORMAT_LIMIT {
            return None;
        }
        let ptr = GlobalLock(global) as *const u8;
        if ptr.is_null() {
            return None;
        }
        let bytes = std::slice::from_raw_parts(ptr, size).to_vec();
        let _ = GlobalUnlock(global);
        Some(bytes)
    }

    fn capture_snapshot() -> Option<Snapshot> {
        let _guard = open_clipboard(Duration::from_millis(300))?;
        let mut snapshot = Snapshot { items: Vec::new() };
        let mut total = 0usize;
        let start = Instant::now();
        let mut format = 0u32;
        loop {
            format = unsafe { EnumClipboardFormats(format) };
            if format == 0 || start.elapsed() > SNAPSHOT_TIME_BUDGET {
                break;
            }
            if should_skip_format(format) {
                continue;
            }
            let Ok(handle) = (unsafe { GetClipboardData(format) }) else {
                continue;
            };
            if handle.is_invalid() {
                continue;
            }
            if format == CF_ENHMETAFILE {
                let copy = unsafe { CopyEnhMetaFileW(HENHMETAFILE(handle.0), PCWSTR::null()) };
                if !copy.is_invalid() {
                    snapshot.items.push((format, SavedData::EnhMetaFile(copy)));
                }
                continue;
            }
            if let Some(bytes) = unsafe { copy_global(handle) } {
                if total + bytes.len() > SNAPSHOT_TOTAL_LIMIT {
                    continue;
                }
                total += bytes.len();
                snapshot.items.push((format, SavedData::Bytes(bytes)));
            }
        }
        Some(snapshot)
    }

    unsafe fn set_bytes(format: u32, bytes: &[u8]) -> bool {
        let Ok(global) = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1)) else {
            return false;
        };
        let ptr = GlobalLock(global) as *mut u8;
        if ptr.is_null() {
            let _ = GlobalFree(Some(global));
            return false;
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), ptr, bytes.len());
        let _ = GlobalUnlock(global);
        if SetClipboardData(format, Some(HANDLE(global.0))).is_err() {
            let _ = GlobalFree(Some(global));
            return false;
        }
        true
    }

    /// Keeps what was just put on the clipboard out of Win+V history and
    /// cloud sync. The clipboard must be open.
    unsafe fn mark_excluded_from_history() {
        let exclude = RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"));
        let history = RegisterClipboardFormatW(w!("CanIncludeInClipboardHistory"));
        let cloud = RegisterClipboardFormatW(w!("CanUploadToCloudClipboard"));
        let zero = 0u32.to_ne_bytes();
        if exclude != 0 {
            set_bytes(exclude, &zero);
        }
        if history != 0 {
            set_bytes(history, &zero);
        }
        if cloud != 0 {
            set_bytes(cloud, &zero);
        }
    }

    fn restore_snapshot(mut snapshot: Snapshot) {
        let Some(_guard) = open_clipboard(Duration::from_millis(600)) else {
            return;
        };
        unsafe {
            let _ = EmptyClipboard();
            if snapshot.items.is_empty() {
                return;
            }
            for (format, data) in snapshot.items.drain(..) {
                match data {
                    SavedData::Bytes(bytes) => {
                        set_bytes(format, &bytes);
                    }
                    SavedData::EnhMetaFile(handle) => {
                        if SetClipboardData(format, Some(HANDLE(handle.0))).is_err() {
                            let _ = DeleteEnhMetaFile(Some(handle));
                        }
                    }
                }
            }
            // Putting the user's own content back must not add a second
            // clipboard-history entry or sync it to the cloud again.
            mark_excluded_from_history();
        }
    }

    fn write_clipboard_text(text: &str) -> bool {
        let Some(_guard) = open_clipboard(Duration::from_millis(300)) else {
            return false;
        };
        let mut units: Vec<u16> = text.encode_utf16().collect();
        units.push(0);
        let bytes: Vec<u8> = units.iter().flat_map(|unit| unit.to_ne_bytes()).collect();
        unsafe {
            let _ = EmptyClipboard();
            if !set_bytes(CF_UNICODETEXT, &bytes) {
                return false;
            }
            mark_excluded_from_history();
        }
        true
    }

    fn read_clipboard_text() -> String {
        let Some(_guard) = open_clipboard(Duration::from_millis(250)) else {
            return String::new();
        };
        unsafe {
            if IsClipboardFormatAvailable(CF_UNICODETEXT).is_err() {
                return String::new();
            }
            let Ok(handle) = GetClipboardData(CF_UNICODETEXT) else {
                return String::new();
            };
            let global = HGLOBAL(handle.0);
            let units = GlobalSize(global) / 2;
            let ptr = GlobalLock(global) as *const u16;
            if ptr.is_null() {
                return String::new();
            }
            let slice = std::slice::from_raw_parts(ptr, units);
            let len = slice.iter().position(|&c| c == 0).unwrap_or(units);
            let text = String::from_utf16_lossy(&slice[..len]);
            let _ = GlobalUnlock(global);
            text
        }
    }

    fn key_input(vk: u16, up: bool) -> INPUT {
        let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16;
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(vk),
                    wScan: scan,
                    dwFlags: if up {
                        KEYEVENTF_KEYUP
                    } else {
                        KEYBD_EVENT_FLAGS(0)
                    },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    fn is_down(vk: VIRTUAL_KEY) -> bool {
        (unsafe { GetAsyncKeyState(vk.0 as i32) } as u16 & 0x8000) != 0
    }

    fn send_copy_chord() {
        send_ctrl_chord(VK_C.0);
    }

    fn send_ctrl_chord(key: u16) {
        let mut inputs = Vec::with_capacity(16);
        // A hotkey's modifiers may still be held; Ctrl+C must reach the app
        // as plain Ctrl+C, not Ctrl+Shift+C or Alt+Ctrl+C.
        let alt_or_win = [VK_MENU, VK_LWIN, VK_RWIN].iter().any(|&vk| is_down(vk));
        if alt_or_win {
            inputs.push(key_input(VK_MENU_MASK, false));
            inputs.push(key_input(VK_MENU_MASK, true));
        }
        for vk in [
            VK_LSHIFT,
            VK_RSHIFT,
            VK_LMENU,
            VK_RMENU,
            VK_LWIN,
            VK_RWIN,
            VK_LCONTROL,
            VK_RCONTROL,
        ] {
            if is_down(vk) {
                inputs.push(key_input(vk.0, true));
            }
        }
        inputs.push(key_input(VK_CONTROL.0, false));
        inputs.push(key_input(key, false));
        inputs.push(key_input(key, true));
        inputs.push(key_input(VK_CONTROL.0, true));
        unsafe {
            SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub fn read_selected_text() -> String {
        let _input_guard = crate::utils::INPUT_LOCK.lock();
        // Every copy goes through here - the gesture in compat mode, a click
        // on the orb, the hotkey - so this one check covers them all.
        if !super::copy_is_safe() {
            return String::new();
        }
        // Without a snapshot the user's clipboard could not be put back, so
        // the copy is not attempted at all.
        let Some(snapshot) = capture_snapshot() else {
            return String::new();
        };
        let before = unsafe { GetClipboardSequenceNumber() };
        send_copy_chord();

        let start = Instant::now();
        let mut copied = false;
        while start.elapsed() < COPY_TIMEOUT {
            if unsafe { GetClipboardSequenceNumber() } != before {
                copied = true;
                break;
            }
            thread::sleep(Duration::from_millis(8));
        }
        if !copied {
            // Nothing was selected: the clipboard was never touched.
            return String::new();
        }
        // Apps write several formats in a row; let the writer finish.
        thread::sleep(Duration::from_millis(30));
        let text = read_clipboard_text();
        restore_snapshot(snapshot);
        text
    }

    pub fn paste_text(text: &str) -> Result<(), String> {
        let _input_guard = crate::utils::INPUT_LOCK.lock();
        let Some(snapshot) = capture_snapshot() else {
            return Err("the clipboard is busy".to_string());
        };
        if !write_clipboard_text(text) {
            restore_snapshot(snapshot);
            return Err("cannot write the clipboard".to_string());
        }
        send_ctrl_chord(VK_V.0);
        thread::sleep(PASTE_SETTLE);
        restore_snapshot(snapshot);
        Ok(())
    }
}

/// Reading the selection through UI Automation: the focused element's text
/// pattern knows the selection, without a copy.
#[cfg(target_os = "windows")]
mod uia {
    use ::windows::core::Interface;
    use ::windows::Win32::Foundation::POINT;
    use ::windows::Win32::Graphics::Gdi::ClientToScreen;
    use ::windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_MULTITHREADED,
    };
    use ::windows::Win32::System::Ole::{
        SafeArrayAccessData, SafeArrayDestroy, SafeArrayUnaccessData,
    };
    use ::windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomation2, IUIAutomationElement,
        IUIAutomationTextPattern, IUIAutomationValuePattern, UIA_ButtonControlTypeId,
        UIA_CheckBoxControlTypeId, UIA_MenuBarControlTypeId, UIA_MenuControlTypeId,
        UIA_MenuItemControlTypeId, UIA_SplitButtonControlTypeId, UIA_TextPatternId,
        UIA_ToolBarControlTypeId, UIA_ToolTipControlTypeId, UIA_ValuePatternId, UIA_CONTROLTYPE_ID,
    };
    use ::windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetGUIThreadInfo, GetWindowThreadProcessId, GUITHREADINFO,
    };

    use super::Probe;

    /// Hung or slow apps (a browser building its accessibility tree the
    /// first time) must not hold the lookup up for long.
    const CONNECTION_TIMEOUT_MS: u32 = 600;
    const TRANSACTION_TIMEOUT_MS: u32 = 400;
    /// Longer selections are read up to this many UTF-16 units.
    const MAX_TEXT_UNITS: i32 = 200_000;

    struct ComScope(bool);

    impl Drop for ComScope {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    pub fn focus_has_caret() -> bool {
        unsafe {
            let foreground = GetForegroundWindow();
            if foreground.0.is_null() {
                return false;
            }
            let thread = GetWindowThreadProcessId(foreground, None);
            let mut info = GUITHREADINFO {
                cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
                ..Default::default()
            };
            GetGUIThreadInfo(thread, &mut info).is_ok() && !info.hwndCaret.0.is_null()
        }
    }

    fn editable(element: &IUIAutomationElement) -> Option<bool> {
        unsafe {
            let pattern = element
                .GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId)
                .ok()?;
            pattern
                .CurrentIsReadOnly()
                .ok()
                .map(|read_only| !read_only.as_bool())
        }
    }

    fn selection_text(element: &IUIAutomationElement) -> Option<String> {
        unsafe {
            let pattern = element
                .GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId)
                .ok()?;
            let ranges = pattern.GetSelection().ok()?;
            let count = ranges.Length().ok()?;
            let mut text = String::new();
            for index in 0..count {
                let Ok(range) = ranges.GetElement(index) else {
                    continue;
                };
                if let Ok(part) = range.GetText(MAX_TEXT_UNITS) {
                    let part = part.to_string();
                    if !text.is_empty() && !part.is_empty() {
                        text.push('\n');
                    }
                    text.push_str(&part);
                }
            }
            Some(text)
        }
    }

    /// The system caret of the foreground app: (left, top, bottom).
    pub fn caret_bounds() -> Option<(i32, i32, i32)> {
        unsafe {
            let foreground = GetForegroundWindow();
            if foreground.0.is_null() {
                return None;
            }
            let thread = GetWindowThreadProcessId(foreground, None);
            let mut info = GUITHREADINFO {
                cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
                ..Default::default()
            };
            GetGUIThreadInfo(thread, &mut info).ok()?;
            if info.hwndCaret.0.is_null() {
                return None;
            }
            let rect = info.rcCaret;
            let mut top_left = POINT {
                x: rect.left,
                y: rect.top,
            };
            let mut bottom = POINT {
                x: rect.left,
                y: rect.bottom,
            };
            if !ClientToScreen(info.hwndCaret, &mut top_left).as_bool()
                || !ClientToScreen(info.hwndCaret, &mut bottom).as_bool()
            {
                return None;
            }
            (bottom.y > top_left.y).then_some((top_left.x, top_left.y, bottom.y))
        }
    }

    /// The bounding rectangles (x, y, width, height) of a text range.
    unsafe fn range_rects(
        range: &::windows::Win32::UI::Accessibility::IUIAutomationTextRange,
    ) -> Vec<(f64, f64, f64, f64)> {
        let Ok(array) = range.GetBoundingRectangles() else {
            return Vec::new();
        };
        if array.is_null() {
            return Vec::new();
        }
        let mut rects = Vec::new();
        let count = (*array).rgsabound[0].cElements as usize;
        let mut data: *mut core::ffi::c_void = std::ptr::null_mut();
        if SafeArrayAccessData(array, &mut data).is_ok() && !data.is_null() {
            let values = std::slice::from_raw_parts(data as *const f64, count);
            for rect in values.chunks_exact(4) {
                if rect[2] > 0.0 && rect[3] > 0.0 {
                    rects.push((rect[0], rect[1], rect[2], rect[3]));
                }
            }
            let _ = SafeArrayUnaccessData(array);
        }
        let _ = SafeArrayDestroy(array);
        rects
    }

    unsafe fn automation() -> Option<IUIAutomation> {
        let automation: IUIAutomation =
            CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()?;
        if let Ok(automation2) = automation.cast::<IUIAutomation2>() {
            let _ = automation2.SetConnectionTimeout(CONNECTION_TIMEOUT_MS);
            let _ = automation2.SetTransactionTimeout(TRANSACTION_TIMEOUT_MS);
        }
        Some(automation)
    }

    /// The focused control's selection as rectangles (x, y, width, height)
    /// in physical screen pixels, in reading order.
    pub fn selection_rects() -> Option<Vec<(f64, f64, f64, f64)>> {
        unsafe {
            let initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
            let _scope = ComScope(initialized);
            let automation = automation()?;
            let element = automation.GetFocusedElement().ok()?;
            let pattern = element
                .GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId)
                .ok()?;
            let ranges = pattern.GetSelection().ok()?;
            let mut rects = Vec::new();
            for index in 0..ranges.Length().ok()? {
                if let Ok(range) = ranges.GetElement(index) {
                    rects.extend(range_rects(&range));
                }
            }
            (!rects.is_empty()).then_some(rects)
        }
    }

    /// Elements that are an app's own controls rather than its text.
    const CONTROL_TYPES: [UIA_CONTROLTYPE_ID; 8] = [
        UIA_ButtonControlTypeId,
        UIA_SplitButtonControlTypeId,
        UIA_CheckBoxControlTypeId,
        UIA_ToolBarControlTypeId,
        UIA_MenuControlTypeId,
        UIA_MenuBarControlTypeId,
        UIA_MenuItemControlTypeId,
        UIA_ToolTipControlTypeId,
    ];

    /// Whether a control (or the text inside one: its parent or the one
    /// above) is under any of `points`.
    pub fn controls_at(points: &[(i32, i32)]) -> bool {
        unsafe {
            let initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
            let _scope = ComScope(initialized);
            let Some(automation) = automation() else {
                return false;
            };
            let walker = automation.ControlViewWalker().ok();
            points.iter().any(|&(x, y)| {
                let Ok(mut element) = automation.ElementFromPoint(POINT { x, y }) else {
                    return false;
                };
                for _ in 0..3 {
                    if element
                        .CurrentControlType()
                        .is_ok_and(|kind| CONTROL_TYPES.contains(&kind))
                    {
                        return true;
                    }
                    let Some(parent) = walker
                        .as_ref()
                        .and_then(|walker| walker.GetParentElement(&element).ok())
                    else {
                        return false;
                    };
                    element = parent;
                }
                false
            })
        }
    }

    /// Where the focused control's selection is: (left of its last line,
    /// top, bottom), in physical screen pixels.
    pub fn selection_bounds() -> Option<(i32, i32, i32)> {
        {
            let rects = selection_rects()?;
            let last = *rects.last()?;
            let top = rects.iter().map(|r| r.1).fold(f64::INFINITY, f64::min);
            let bottom = rects
                .iter()
                .map(|r| r.1 + r.3)
                .fold(f64::NEG_INFINITY, f64::max);
            Some((
                last.0.round() as i32,
                top.round() as i32,
                bottom.round() as i32,
            ))
        }
    }

    pub fn probe() -> (Probe, bool) {
        let caret = focus_has_caret();
        unsafe {
            let initialized = CoInitializeEx(None, COINIT_MULTITHREADED).is_ok();
            let _scope = ComScope(initialized);
            let automation: IUIAutomation =
                match CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) {
                    Ok(automation) => automation,
                    Err(_) => return (Probe::Unknown, caret),
                };
            if let Ok(automation2) = automation.cast::<IUIAutomation2>() {
                let _ = automation2.SetConnectionTimeout(CONNECTION_TIMEOUT_MS);
                let _ = automation2.SetTransactionTimeout(TRANSACTION_TIMEOUT_MS);
            }
            let Ok(element) = automation.GetFocusedElement() else {
                return (Probe::Unknown, caret);
            };
            if element
                .CurrentIsPassword()
                .map(|password| password.as_bool())
                .unwrap_or(false)
            {
                // Never read a password field, by any means.
                return (Probe::Protected, false);
            }
            let editable = editable(&element).unwrap_or(caret);
            match selection_text(&element) {
                Some(text) if !text.trim().is_empty() => (Probe::Text(text), editable),
                Some(_) => (Probe::Empty, editable),
                None => (Probe::Unknown, editable),
            }
        }
    }
}
