use crate::input::InputPress;

pub const APPROVED_SHORTCUTS: &[&str] = &[
    "copy",
    "paste",
    "cut",
    "undo",
    "redo",
    "save",
    "find",
    "select_all",
    "switch_app",
    "switch_window",
];

pub fn is_approved_id(shortcut: &str) -> bool {
    APPROVED_SHORTCUTS.contains(&shortcut)
}

#[cfg(any(target_os = "macos", test))]
pub fn macos_shortcut(key: &str, press: InputPress) -> Option<&'static str> {
    if press.control || press.alt {
        return None;
    }
    match (press.command, press.shift, key) {
        (true, false, "C") => Some("copy"),
        (true, false, "V") => Some("paste"),
        (true, false, "X") => Some("cut"),
        (true, false, "Z") => Some("undo"),
        (true, true, "Z") => Some("redo"),
        (true, false, "S") => Some("save"),
        (true, false, "F") => Some("find"),
        (true, false, "A") => Some("select_all"),
        (true, false, "Tab") => Some("switch_app"),
        (true, false, "`") => Some("switch_window"),
        _ => None,
    }
}

#[cfg(any(target_os = "windows", test))]
pub fn windows_shortcut(key: &str, press: InputPress) -> Option<&'static str> {
    if press.command {
        return None;
    }
    match (press.control, press.alt, press.shift, key) {
        (true, false, false, "C") => Some("copy"),
        (true, false, false, "V") => Some("paste"),
        (true, false, false, "X") => Some("cut"),
        (true, false, false, "Z") => Some("undo"),
        (true, false, true, "Z") | (true, false, false, "Y") => Some("redo"),
        (true, false, false, "S") => Some("save"),
        (true, false, false, "F") => Some("find"),
        (true, false, false, "A") => Some("select_all"),
        (false, true, false, "Tab") => Some("switch_app"),
        (false, true, false, "`") => Some("switch_window"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn press(command: bool, control: bool, alt: bool, shift: bool) -> InputPress {
        InputPress {
            code: 0,
            command,
            control,
            alt,
            shift,
        }
    }

    #[test]
    fn normalizes_equivalent_editing_shortcuts() {
        assert_eq!(
            macos_shortcut("C", press(true, false, false, false)),
            Some("copy")
        );
        assert_eq!(
            windows_shortcut("C", press(false, true, false, false)),
            Some("copy")
        );
        assert_eq!(
            macos_shortcut("Z", press(true, false, false, true)),
            Some("redo")
        );
        assert_eq!(
            windows_shortcut("Y", press(false, true, false, false)),
            Some("redo")
        );
    }

    #[test]
    fn recognizes_platform_switching_shortcuts() {
        assert_eq!(
            macos_shortcut("Tab", press(true, false, false, false)),
            Some("switch_app")
        );
        assert_eq!(
            windows_shortcut("Tab", press(false, false, true, false)),
            Some("switch_app")
        );
    }

    #[test]
    fn immediately_rejects_unapproved_or_extra_modifier_combinations() {
        assert_eq!(macos_shortcut("P", press(true, false, false, false)), None);
        assert_eq!(windows_shortcut("C", press(false, true, true, false)), None);
        assert_eq!(
            windows_shortcut("Delete", press(false, true, true, false)),
            None
        );
        assert!(!is_approved_id("control_p"));
    }
}
