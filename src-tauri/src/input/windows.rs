use super::{HeldKeys, InputPress, PressCallback, RecoveryCallback};
use crate::collector::PermissionStatus;
use std::collections::HashSet;
use std::sync::OnceLock;
use std::thread;
use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW,
    SetWindowLongPtrW, SetWindowsHookExW, GWLP_WNDPROC, KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG,
    PBT_APMRESUMEAUTOMATIC, PBT_APMRESUMECRITICAL, PBT_APMRESUMESTANDBY, PBT_APMRESUMESUSPEND,
    WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP, WM_POWERBROADCAST, WM_SYSKEYDOWN, WM_SYSKEYUP, WS_POPUP,
};

static CALLBACK: OnceLock<PressCallback> = OnceLock::new();
static RECOVERY: OnceLock<RecoveryCallback> = OnceLock::new();
static HELD_KEYS: OnceLock<HeldKeys> = OnceLock::new();

pub fn permission_status() -> PermissionStatus {
    PermissionStatus::Granted
}

pub fn request_permission() -> bool {
    true
}

pub fn start(callback: PressCallback, recovery: RecoveryCallback) -> Result<(), String> {
    CALLBACK
        .set(callback)
        .map_err(|_| "Windows input monitor already started".to_owned())?;
    RECOVERY
        .set(recovery)
        .map_err(|_| "Windows recovery monitor already started".to_owned())?;
    HELD_KEYS.get_or_init(HeldKeys::default);

    thread::Builder::new()
        .name("moleboard-input-windows".to_owned())
        .spawn(|| unsafe {
            // The low-level hook only reads metadata and always forwards the event.
            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook_proc), std::ptr::null_mut(), 0);
            if hook.is_null() {
                eprintln!("Moleboard could not install the Windows input monitor");
                return;
            }

            install_power_window();

            let mut message: MSG = std::mem::zeroed();
            loop {
                let result = GetMessageW(&mut message, std::ptr::null_mut(), 0, 0);
                if result > 0 {
                    DispatchMessageW(&message);
                } else {
                    if result == -1 {
                        eprintln!("Moleboard Windows input message loop failed");
                    }
                    break;
                }
            }
        })
        .map(|_| ())
        .map_err(|error| format!("failed to start Windows input thread: {error}"))
}

pub fn recover() {
    clear_held_keys();
    if let Some(recovery) = RECOVERY.get() {
        recovery();
    }
}

fn clear_held_keys() {
    HELD_KEYS.get_or_init(HeldKeys::default).clear();
}

unsafe fn install_power_window() {
    const STATIC_CLASS: [u16; 7] = [
        b'S' as u16,
        b'T' as u16,
        b'A' as u16,
        b'T' as u16,
        b'I' as u16,
        b'C' as u16,
        0,
    ];
    let window = unsafe {
        CreateWindowExW(
            0,
            STATIC_CLASS.as_ptr(),
            std::ptr::null(),
            WS_POPUP,
            0,
            0,
            0,
            0,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null(),
        )
    };
    if window.is_null() {
        eprintln!("Moleboard could not install the Windows power recovery monitor");
        return;
    }

    // SAFETY: The hidden top-level window lives on this message-loop thread.
    let previous_window_proc = unsafe {
        SetWindowLongPtrW(
            window,
            GWLP_WNDPROC,
            power_window_proc as *const () as usize as isize,
        )
    };
    if previous_window_proc == 0 {
        eprintln!("Moleboard could not attach the Windows power recovery handler");
    }
}

unsafe extern "system" fn power_window_proc(
    window: windows_sys::Win32::Foundation::HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if message == WM_POWERBROADCAST
        && matches!(
            wparam as u32,
            PBT_APMRESUMEAUTOMATIC
                | PBT_APMRESUMECRITICAL
                | PBT_APMRESUMESTANDBY
                | PBT_APMRESUMESUSPEND
        )
    {
        eprintln!("Moleboard received a Windows power resume event; recovering");
        recover();
        return 1;
    }

    // SAFETY: Unhandled messages retain the system's default behavior.
    unsafe { DefWindowProcW(window, message, wparam, lparam) }
}

unsafe extern "system" fn hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        // SAFETY: Windows guarantees lparam points to KBDLLHOOKSTRUCT for this hook callback.
        let event = unsafe { &*(lparam as *const KBDLLHOOKSTRUCT) };
        if event.flags & LLKHF_INJECTED == 0 {
            let held = HELD_KEYS.get_or_init(HeldKeys::default);
            let mut held = held.lock();
            match wparam as u32 {
                WM_KEYDOWN | WM_SYSKEYDOWN if held.insert(event.vkCode) => {
                    if let Some(callback) = CALLBACK.get() {
                        callback(InputPress {
                            code: event.vkCode,
                            command: contains_any(&held, &[0x5B, 0x5C]),
                            control: contains_any(&held, &[0x11, 0xA2, 0xA3]),
                            alt: contains_any(&held, &[0x12, 0xA4, 0xA5]),
                            shift: contains_any(&held, &[0x10, 0xA0, 0xA1]),
                        });
                    }
                }
                WM_KEYUP | WM_SYSKEYUP => {
                    held.remove(&event.vkCode);
                }
                _ => {}
            }
        }
    }

    // SAFETY: Forwarding every event preserves normal keyboard behavior.
    unsafe { CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam) }
}

fn contains_any(held: &HashSet<u32>, keys: &[u32]) -> bool {
    keys.iter().any(|key| held.contains(key))
}
