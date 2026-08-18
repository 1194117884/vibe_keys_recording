use super::{PressCallback, RecoveryCallback};
use crate::collector::PermissionStatus;
use core_foundation::runloop::CFRunLoop;
use core_graphics::event::{
    CGEventFlags, CGEventTap, CGEventTapLocation, CGEventTapOptions, CGEventTapPlacement,
    CGEventType, CallbackResult, EventField,
};
use objc2_core_graphics::{CGPreflightListenEventAccess, CGRequestListenEventAccess};
use std::sync::OnceLock;
use std::thread;
use std::time::Duration;

static RECOVERY: OnceLock<RecoveryCallback> = OnceLock::new();

pub fn permission_status() -> PermissionStatus {
    if CGPreflightListenEventAccess() {
        PermissionStatus::Granted
    } else {
        PermissionStatus::Required
    }
}

pub fn request_permission() -> bool {
    CGRequestListenEventAccess()
}

pub fn start(callback: PressCallback, recovery: RecoveryCallback) -> Result<(), String> {
    RECOVERY
        .set(recovery)
        .map_err(|_| "macOS input monitor already started".to_owned())?;

    thread::Builder::new()
        .name("moleboard-input-macos".to_owned())
        .spawn(move || loop {
            let callback = callback.clone();
            let result = CGEventTap::with_enabled(
                CGEventTapLocation::HID,
                CGEventTapPlacement::HeadInsertEventTap,
                CGEventTapOptions::ListenOnly,
                vec![CGEventType::KeyDown],
                move |_proxy, event_type, event| {
                    if matches!(
                        event_type,
                        CGEventType::TapDisabledByTimeout | CGEventType::TapDisabledByUserInput
                    ) {
                        eprintln!("Moleboard macOS input monitor was disabled; recovering");
                        notify_recovery();
                        CFRunLoop::get_current().stop();
                    } else if event_type as u32 == CGEventType::KeyDown as u32
                        && event.get_integer_value_field(EventField::KEYBOARD_EVENT_AUTOREPEAT) == 0
                    {
                        let code =
                            event.get_integer_value_field(EventField::KEYBOARD_EVENT_KEYCODE);
                        if code >= 0 {
                            let flags = event.get_flags();
                            callback(super::InputPress {
                                code: code as u32,
                                command: flags.contains(CGEventFlags::CGEventFlagCommand),
                                control: flags.contains(CGEventFlags::CGEventFlagControl),
                                alt: flags.contains(CGEventFlags::CGEventFlagAlternate),
                                shift: flags.contains(CGEventFlags::CGEventFlagShift),
                            });
                        }
                    }
                    CallbackResult::Keep
                },
                CFRunLoop::run_current,
            );

            if result.is_err() {
                eprintln!("Moleboard could not install the macOS input monitor; retrying");
                notify_recovery();
                while permission_status() != PermissionStatus::Granted {
                    thread::sleep(Duration::from_secs(2));
                }
            } else {
                eprintln!("Moleboard macOS input monitor recovery started");
            }
            thread::sleep(Duration::from_millis(500));
        })
        .map(|_| ())
        .map_err(|error| format!("failed to start macOS input thread: {error}"))
}

pub fn recover() {
    notify_recovery();
}

fn notify_recovery() {
    if let Some(recovery) = RECOVERY.get() {
        recovery();
    }
}
