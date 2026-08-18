#![allow(dead_code)]

mod collector {
    #[derive(Clone, Copy)]
    pub enum PermissionStatus {
        Granted,
    }
}

mod input {
    use std::collections::HashSet;
    use std::sync::Arc;
    use std::sync::{Mutex, MutexGuard};

    #[derive(Clone, Copy)]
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
    struct HeldKeys(Mutex<HashSet<u32>>);

    impl HeldKeys {
        fn lock(&self) -> MutexGuard<'_, HashSet<u32>> {
            self.0.lock().unwrap_or_else(|error| error.into_inner())
        }

        fn clear(&self) {
            self.lock().clear();
        }
    }

    mod windows {
        include!("../../../src-tauri/src/input/windows.rs");
    }
}
