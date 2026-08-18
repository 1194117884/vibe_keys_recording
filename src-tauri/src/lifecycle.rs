use std::ffi::OsStr;

pub fn should_start_hidden<I, S>(arguments: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<OsStr>,
{
    arguments
        .into_iter()
        .any(|argument| argument.as_ref() == OsStr::new("--hidden"))
}

pub fn should_hide_window_on_close(label: &str) -> bool {
    label == "main"
}

#[cfg(test)]
mod tests {
    use super::{should_hide_window_on_close, should_start_hidden};

    #[test]
    fn starts_hidden_only_with_the_exact_autostart_argument() {
        assert!(should_start_hidden(["moleboard", "--hidden"]));
        assert!(!should_start_hidden(["moleboard"]));
        assert!(!should_start_hidden(["moleboard", "--hidden-window"]));
    }

    #[test]
    fn only_the_main_window_is_kept_alive_in_the_tray() {
        assert!(should_hide_window_on_close("main"));
        assert!(!should_hide_window_on_close("preview"));
    }
}
