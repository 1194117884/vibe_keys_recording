pub fn macos_key(code: u32) -> Option<&'static str> {
    Some(match code {
        0 => "A",
        1 => "S",
        2 => "D",
        3 => "F",
        4 => "H",
        5 => "G",
        6 => "Z",
        7 => "X",
        8 => "C",
        9 => "V",
        10 => "IntlKey",
        11 => "B",
        12 => "Q",
        13 => "W",
        14 => "E",
        15 => "R",
        16 => "Y",
        17 => "T",
        18 => "1",
        19 => "2",
        20 => "3",
        21 => "4",
        22 => "6",
        23 => "5",
        24 => "=",
        25 => "9",
        26 => "7",
        27 => "-",
        28 => "8",
        29 => "0",
        30 => "]",
        31 => "O",
        32 => "U",
        33 => "[",
        34 => "I",
        35 => "P",
        36 => "Enter",
        37 => "L",
        38 => "J",
        39 => "'",
        40 => "K",
        41 => ";",
        42 => "\\",
        43 => ",",
        44 => "/",
        45 => "N",
        46 => "M",
        47 => ".",
        48 => "Tab",
        49 => "Space",
        50 => "`",
        51 => "Backspace",
        53 => "Esc",
        54 | 55 => "Meta",
        56 | 60 => "Shift",
        57 => "CapsLock",
        58 | 61 => "Alt",
        59 | 62 => "Control",
        63 => "Fn",
        93 => "IntlYen",
        94 => "IntlRo",
        102 => "Eisu",
        104 => "Kana",
        123 => "←",
        124 => "→",
        125 => "↓",
        126 => "↑",
        _ => return None,
    })
}

#[cfg(any(target_os = "windows", test))]
pub fn windows_key(code: u32) -> Option<&'static str> {
    Some(match code {
        0x08 => "Backspace",
        0x09 => "Tab",
        0x0D => "Enter",
        0x10 | 0xA0 | 0xA1 => "Shift",
        0x11 | 0xA2 | 0xA3 => "Control",
        0x12 | 0xA4 | 0xA5 => "Alt",
        0x14 => "CapsLock",
        0x15 => "Kana",
        0x1B => "Esc",
        0x1C => "Convert",
        0x1D => "NonConvert",
        0x20 => "Space",
        0x25 => "←",
        0x26 => "↑",
        0x27 => "→",
        0x28 => "↓",
        0x30 => "0",
        0x31 => "1",
        0x32 => "2",
        0x33 => "3",
        0x34 => "4",
        0x35 => "5",
        0x36 => "6",
        0x37 => "7",
        0x38 => "8",
        0x39 => "9",
        0x41 => "A",
        0x42 => "B",
        0x43 => "C",
        0x44 => "D",
        0x45 => "E",
        0x46 => "F",
        0x47 => "G",
        0x48 => "H",
        0x49 => "I",
        0x4A => "J",
        0x4B => "K",
        0x4C => "L",
        0x4D => "M",
        0x4E => "N",
        0x4F => "O",
        0x50 => "P",
        0x51 => "Q",
        0x52 => "R",
        0x53 => "S",
        0x54 => "T",
        0x55 => "U",
        0x56 => "V",
        0x57 => "W",
        0x58 => "X",
        0x59 => "Y",
        0x5A => "Z",
        0x5B | 0x5C => "Meta",
        0xBA => ";",
        0xBB => "=",
        0xBC => ",",
        0xBD => "-",
        0xBE => ".",
        0xBF => "/",
        0xC0 => "`",
        0xDB => "[",
        0xDC => "\\",
        0xDD => "]",
        0xDE => "'",
        0xE2 => "IntlKey",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_equivalent_platform_keys_to_shared_names() {
        assert_eq!(macos_key(0), Some("A"));
        assert_eq!(windows_key(0x41), Some("A"));
        assert_eq!(macos_key(49), Some("Space"));
        assert_eq!(windows_key(0x20), Some("Space"));
    }

    #[test]
    fn maps_platform_defined_iso_and_jis_keys_without_translating_text() {
        assert_eq!(macos_key(10), Some("IntlKey"));
        assert_eq!(macos_key(93), Some("IntlYen"));
        assert_eq!(macos_key(94), Some("IntlRo"));
        assert_eq!(macos_key(102), Some("Eisu"));
        assert_eq!(macos_key(104), Some("Kana"));

        assert_eq!(windows_key(0xE2), Some("IntlKey"));
        assert_eq!(windows_key(0x15), Some("Kana"));
        assert_eq!(windows_key(0x1C), Some("Convert"));
        assert_eq!(windows_key(0x1D), Some("NonConvert"));
    }

    #[test]
    fn ignores_unknown_keys() {
        assert_eq!(macos_key(999), None);
        assert_eq!(windows_key(999), None);
    }
}
