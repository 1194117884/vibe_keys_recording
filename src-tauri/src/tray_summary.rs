use crate::collector::{KeyCounts, PermissionStatus};

#[derive(Debug, PartialEq, Eq)]
pub enum ToggleAction {
    OpenDashboard,
    SetPaused(bool),
    Unavailable,
}

#[derive(Debug, PartialEq, Eq)]
pub struct TraySummary {
    pub total: String,
    pub king: String,
    pub hands: String,
}

pub fn summarize(counts: &KeyCounts, total: u64) -> TraySummary {
    let king = counts.iter().filter(|(_, count)| **count > 0).fold(
        None,
        |current: Option<(&String, &u64)>, candidate| {
            if current.is_none_or(|(_, count)| candidate.1 > count) {
                Some(candidate)
            } else {
                current
            }
        },
    );
    let (left, right) = hand_counts(counts);
    let hand_total = left + right;

    TraySummary {
        total: format!("今日敲击：{total} 次"),
        king: king.map_or_else(
            || "鼠王：等待上班".to_owned(),
            |(key, count)| format!("鼠王：{key} · {count} 次"),
        ),
        hands: if hand_total == 0.0 {
            "左右手：暂无可分配键位".to_owned()
        } else {
            let left_percent = (left / hand_total * 100.0).round() as u64;
            format!("左右手：{left_percent}% / {}%", 100 - left_percent)
        },
    }
}

pub fn toggle_state(
    collection_authorized: bool,
    permission: PermissionStatus,
    paused: bool,
) -> (&'static str, bool, ToggleAction) {
    if !collection_authorized {
        return ("打开 Moleboard 开始统计", true, ToggleAction::OpenDashboard);
    }
    match permission {
        PermissionStatus::Required => {
            ("打开 Moleboard 完成授权", true, ToggleAction::OpenDashboard)
        }
        PermissionStatus::Unsupported => ("此平台不支持全局统计", false, ToggleAction::Unavailable),
        PermissionStatus::Granted if paused => ("恢复统计", true, ToggleAction::SetPaused(false)),
        PermissionStatus::Granted => ("暂停统计", true, ToggleAction::SetPaused(true)),
    }
}

fn hand_counts(counts: &KeyCounts) -> (f64, f64) {
    let mut left = 0.0;
    let mut right = 0.0;

    for (key, count) in counts {
        let count = *count as f64;
        if LEFT_KEYS.contains(&key.as_str()) {
            left += count;
        } else if RIGHT_KEYS.contains(&key.as_str()) {
            right += count;
        } else if matches!(key.as_str(), "Shift" | "Control") {
            left += count / 2.0;
            right += count / 2.0;
        }
    }
    (left, right)
}

const LEFT_KEYS: &[&str] = &[
    "1", "2", "3", "4", "5", "A", "B", "C", "D", "E", "F", "G", "Q", "R", "S", "T", "V", "W", "X",
    "Z", "`", "Esc", "Tab", "CapsLock", "IntlKey",
];

const RIGHT_KEYS: &[&str] = &[
    "0",
    "6",
    "7",
    "8",
    "9",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "O",
    "P",
    "U",
    "Y",
    ",",
    ".",
    ";",
    "[",
    "]",
    "'",
    "/",
    "-",
    "=",
    "\\",
    "IntlYen",
    "IntlRo",
    "Backspace",
    "Enter",
    "←",
    "↑",
    "↓",
    "→",
];

#[cfg(test)]
mod tests {
    use super::{summarize, toggle_state, ToggleAction};
    use crate::collector::{KeyCounts, PermissionStatus};

    #[test]
    fn describes_an_empty_day_without_inventing_a_winner() {
        assert_eq!(
            summarize(&KeyCounts::new(), 0),
            super::TraySummary {
                total: "今日敲击：0 次".to_owned(),
                king: "鼠王：等待上班".to_owned(),
                hands: "左右手：暂无可分配键位".to_owned(),
            }
        );
    }

    #[test]
    fn uses_a_stable_first_key_when_the_king_is_tied() {
        let counts = KeyCounts::from([("B".to_owned(), 8), ("A".to_owned(), 8)]);
        assert_eq!(summarize(&counts, 16).king, "鼠王：A · 8 次");
    }

    #[test]
    fn matches_the_frontend_hand_assignment_and_ignores_unknown_keys() {
        let counts = KeyCounts::from([
            ("A".to_owned(), 6),
            ("J".to_owned(), 2),
            ("Shift".to_owned(), 4),
            ("Space".to_owned(), 20),
            ("Unknown".to_owned(), 100),
        ]);
        assert_eq!(summarize(&counts, 132).hands, "左右手：67% / 33%");
    }

    #[test]
    fn assigns_international_keys_by_physical_position() {
        let counts = KeyCounts::from([
            ("IntlKey".to_owned(), 10),
            ("IntlYen".to_owned(), 5),
            ("IntlRo".to_owned(), 5),
            ("Kana".to_owned(), 100),
        ]);
        assert_eq!(summarize(&counts, 120).hands, "左右手：50% / 50%");
    }

    #[test]
    fn requires_frontend_consent_before_the_tray_can_resume_collection() {
        assert_eq!(
            toggle_state(false, PermissionStatus::Granted, true),
            ("打开 Moleboard 开始统计", true, ToggleAction::OpenDashboard)
        );
        assert_eq!(
            toggle_state(true, PermissionStatus::Required, true).2,
            ToggleAction::OpenDashboard
        );
        assert_eq!(
            toggle_state(true, PermissionStatus::Granted, true).2,
            ToggleAction::SetPaused(false)
        );
        assert_eq!(
            toggle_state(true, PermissionStatus::Unsupported, true),
            ("此平台不支持全局统计", false, ToggleAction::Unavailable)
        );
    }
}
