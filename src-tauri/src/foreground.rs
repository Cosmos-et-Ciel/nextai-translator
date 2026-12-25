//! Taking the foreground without a trace in the program it is taken from.
//!
//! Windows only lets the process that had the last input take the foreground.
//! Our popup often is not it: the mouse hook swallows the click on the orb.
//! `set_focus` then presses Alt to get around the lock, and that press reaches
//! the user's program, too: Notepad shows its access keys and is left in its
//! menu, where the next letters typed are commands.

#[cfg(target_os = "windows")]
mod imp {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT,
        KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_LWIN, VK_MENU, VK_RWIN,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, IsIconic, IsWindowVisible, SetForegroundWindow,
    };

    /// No key at all, but input all the same: with it between press and
    /// release, Alt opens no menu and the Windows key no Start menu.
    pub const MENU_MASK_KEY: u16 = 0xE8;

    fn key(vk: u16, is_up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(vk),
                    dwFlags: if is_up {
                        KEYEVENTF_KEYUP
                    } else {
                        KEYBD_EVENT_FLAGS(0)
                    },
                    ..Default::default()
                },
            },
        }
    }

    fn send(inputs: &[INPUT]) {
        unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) };
    }

    fn take(hwnd: HWND) -> bool {
        unsafe {
            let _ = SetForegroundWindow(hwnd);
            GetForegroundWindow() == hwnd
        }
    }

    pub fn bring_to_front(hwnd: HWND) {
        let is_shown = unsafe { IsWindowVisible(hwnd).as_bool() && !IsIconic(hwnd).as_bool() };
        if !is_shown || unsafe { GetForegroundWindow() } == hwnd || take(hwnd) {
            return;
        }
        // A mouse event that neither moves nor presses anything makes this
        // process the one with the last input.
        send(&[INPUT {
            r#type: INPUT_MOUSE,
            ..Default::default()
        }]);
        if take(hwnd) {
            return;
        }
        send(&[
            key(VK_MENU.0, false),
            key(MENU_MASK_KEY, false),
            key(MENU_MASK_KEY, true),
            key(VK_MENU.0, true),
        ]);
        if !take(hwnd) {
            eprintln!("Windows kept the foreground where it was");
        }
    }

    pub fn keep_menus_closed() {
        let is_down = |vk: VIRTUAL_KEY| unsafe { GetAsyncKeyState(vk.0 as i32) } < 0;
        if [VK_MENU, VK_LWIN, VK_RWIN].into_iter().any(is_down) {
            send(&[key(MENU_MASK_KEY, false), key(MENU_MASK_KEY, true)]);
        }
    }
}

#[cfg(target_os = "windows")]
pub use imp::MENU_MASK_KEY;

/// Gives a window that is on screen the keyboard. In place of `set_focus`.
pub fn bring_to_front(window: &tauri::WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        let target = window.clone();
        // `show()` leaves its work to the main thread, and this comes after it.
        let _ = window.run_on_main_thread(move || {
            if let Ok(hwnd) = target.hwnd() {
                imp::bring_to_front(::windows::Win32::Foundation::HWND(hwnd.0 as _));
            }
        });
    }
    #[cfg(not(target_os = "windows"))]
    let _ = window.set_focus();
}

/// Of a hotkey with Alt or the Windows key in it, the program in front only
/// sees that one key go down and up. To be called while it still is down.
pub fn keep_menus_closed() {
    #[cfg(target_os = "windows")]
    imp::keep_menus_closed();
}
