#[cfg(any(target_os = "windows", test))]
use std::collections::HashSet;
use std::sync::Arc;
#[cfg(any(target_os = "windows", test))]
use std::sync::{Mutex, MutexGuard};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct InputPress {
    pub code: u32,
    pub command: bool,
    pub control: bool,
    pub alt: bool,
    pub shift: bool,
}

pub type PressCallback = Arc<dyn Fn(InputPress) + Send + Sync>;
pub type RecoveryCallback = Arc<dyn Fn() + Send + Sync>;

#[derive(Default)]
#[cfg(any(target_os = "windows", test))]
struct HeldKeys(Mutex<HashSet<u32>>);

#[cfg(any(target_os = "windows", test))]
impl HeldKeys {
    fn lock(&self) -> MutexGuard<'_, HashSet<u32>> {
        self.0.lock().unwrap_or_else(|error| error.into_inner())
    }

    fn clear(&self) {
        self.lock().clear();
    }
}

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "macos")]
pub use macos::{permission_status, recover, request_permission, start};
#[cfg(target_os = "windows")]
pub use windows::{permission_status, recover, request_permission, start};

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn permission_status() -> crate::collector::PermissionStatus {
    crate::collector::PermissionStatus::Unsupported
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn request_permission() -> bool {
    false
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn start(_callback: PressCallback, _recovery: RecoveryCallback) -> Result<(), String> {
    Err("global keyboard monitoring is unsupported on this platform".to_owned())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn recover() {}

#[cfg(test)]
mod tests {
    use super::HeldKeys;

    #[test]
    fn held_keys_can_be_cleared_repeatedly_after_resume() {
        let held = HeldKeys::default();
        held.lock().insert(0x41);

        held.clear();
        held.clear();

        assert!(held.lock().is_empty());
    }
}
