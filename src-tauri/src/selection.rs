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

#[cfg(target_os = "windows")]
pub fn read_selected_text() -> String {
    win::read_selected_text()
}

#[cfg(not(target_os = "windows"))]
pub fn read_selected_text() -> String {
    get_selected_text::get_selected_text().unwrap_or_default()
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
        VK_RWIN,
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
            let exclude =
                RegisterClipboardFormatW(w!("ExcludeClipboardContentFromMonitorProcessing"));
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
        inputs.push(key_input(VK_C.0, false));
        inputs.push(key_input(VK_C.0, true));
        inputs.push(key_input(VK_CONTROL.0, true));
        unsafe {
            SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub fn read_selected_text() -> String {
        let _input_guard = crate::utils::INPUT_LOCK.lock();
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
}
