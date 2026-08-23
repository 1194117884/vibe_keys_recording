mod beta_metrics;
mod collector;
mod diagnostics;
mod input;
mod keymap;
mod lifecycle;
mod shortcut;
mod storage;
mod time_bucket;
mod tray_summary;

use beta_metrics::BetaMetricsReport;
use collector::{Collector, PermissionStatus, StatisticsSnapshot};
use diagnostics::{DiagnosticInputs, DiagnosticReport, NotificationPermissionCheck};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use storage::{HistoricalStatistics, Storage};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

const TRAY_TOGGLE_ID: &str = "tray_toggle_collection";
const TRAY_OPEN_ID: &str = "tray_open_dashboard";
const TRAY_QUIT_ID: &str = "tray_quit";

#[derive(Clone)]
struct TrayMenuItems {
    total: MenuItem<tauri::Wry>,
    king: MenuItem<tauri::Wry>,
    hands: MenuItem<tauri::Wry>,
    toggle: MenuItem<tauri::Wry>,
}

impl TrayMenuItems {
    fn update(
        &self,
        snapshot: &StatisticsSnapshot,
        collection_authorized: bool,
    ) -> tauri::Result<()> {
        let summary = tray_summary::summarize(&snapshot.counts, snapshot.total);
        let (toggle_label, toggle_enabled, _) =
            tray_summary::toggle_state(collection_authorized, snapshot.permission, snapshot.paused);
        self.total.set_text(summary.total)?;
        self.king.set_text(summary.king)?;
        self.hands.set_text(summary.hands)?;
        self.toggle.set_text(toggle_label)?;
        self.toggle.set_enabled(toggle_enabled)
    }
}

struct AppState {
    collector: Arc<Collector>,
    animation_enabled: Arc<AtomicBool>,
    animation_generation: Arc<AtomicU64>,
    collection_authorized: Arc<AtomicBool>,
    storage: Arc<Storage>,
    tray_menu: TrayMenuItems,
    tray_dark_mode: Arc<AtomicBool>,
}

#[tauri::command]
fn get_statistics(state: tauri::State<'_, AppState>) -> StatisticsSnapshot {
    state.collector.snapshot()
}

#[tauri::command]
fn get_launch_at_login_enabled(app: tauri::AppHandle) -> Result<bool, String> {
    app.autolaunch()
        .is_enabled()
        .map_err(|error| format!("could not read launch-at-login setting: {error}"))
}

#[tauri::command]
fn set_launch_at_login_enabled(enabled: bool, app: tauri::AppHandle) -> Result<bool, String> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable()
    } else {
        manager.disable()
    }
    .map_err(|error| format!("could not update launch-at-login setting: {error}"))?;
    manager
        .is_enabled()
        .map_err(|error| format!("could not verify launch-at-login setting: {error}"))
}

#[tauri::command]
fn set_collection_paused(paused: bool, state: tauri::State<'_, AppState>) -> StatisticsSnapshot {
    if !paused {
        state.collection_authorized.store(true, Ordering::Release);
    }
    state.collector.set_paused(paused);
    let snapshot = state.collector.snapshot();
    if let Err(error) = state.tray_menu.update(
        &snapshot,
        state.collection_authorized.load(Ordering::Acquire),
    ) {
        eprintln!("Moleboard could not update the tray collection state: {error}");
    }
    snapshot
}

#[tauri::command]
fn set_animation_enabled(enabled: bool, app: tauri::AppHandle, state: tauri::State<'_, AppState>) {
    state.animation_enabled.store(enabled, Ordering::Relaxed);
    if !enabled {
        if let Some(tray) = app.tray_by_id("main") {
            let dark = state.tray_dark_mode.load(Ordering::Acquire);
            // Animation is optional UI feedback, so a tray redraw failure is non-critical.
            // `set_icon_with_as_template` re-applies the macOS template flag atomically,
            // otherwise the menu bar icon would stop adapting to light/dark appearance.
            let _ = tray.set_icon_with_as_template(Some(tray_image(false, dark)), true);
        }
    }
}

#[tauri::command]
fn save_share_image(path: String, bytes: Vec<u8>) -> Result<(), String> {
    validate_share_image(Path::new(&path), &bytes)?;
    std::fs::write(path, bytes).map_err(|error| format!("could not save share image: {error}"))
}

#[tauri::command]
fn save_statistics_export(path: String, contents: String, format: String) -> Result<(), String> {
    validate_statistics_export(Path::new(&path), &contents, &format)?;
    std::fs::write(path, contents)
        .map_err(|error| format!("could not save statistics export: {error}"))
}

#[tauri::command]
fn get_diagnostic_report(
    weekly_notifications_enabled: bool,
    notification_permission: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<String, String> {
    let notification_permission = NotificationPermissionCheck::parse(&notification_permission)?;
    let launch_at_login = app.autolaunch().is_enabled().ok();
    let (permission, paused) = state.collector.diagnostic_status();
    let report = DiagnosticReport::build(DiagnosticInputs {
        generated_date: &chrono::Local::now().format("%Y-%m-%d").to_string(),
        app_version: env!("CARGO_PKG_VERSION"),
        operating_system: std::env::consts::OS,
        architecture: std::env::consts::ARCH,
        permission,
        paused,
        database_ok: state.storage.health_check(),
        launch_at_login,
        weekly_notification_enabled: weekly_notifications_enabled,
        notification_permission,
    });
    serde_json::to_string_pretty(&report)
        .map_err(|error| format!("could not create diagnostic report: {error}"))
}

#[tauri::command]
fn save_diagnostic_report(path: String, contents: String) -> Result<(), String> {
    let canonical = validate_diagnostic_report(Path::new(&path), &contents)?;
    std::fs::write(path, canonical)
        .map_err(|error| format!("could not save diagnostic report: {error}"))
}

#[tauri::command]
fn save_beta_metrics_report(path: String, contents: String) -> Result<(), String> {
    let canonical = validate_beta_metrics_report(Path::new(&path), &contents)?;
    std::fs::write(path, canonical)
        .map_err(|error| format!("could not save beta metrics report: {error}"))
}

fn validate_beta_metrics_report(path: &Path, contents: &str) -> Result<String, String> {
    const MAX_BETA_METRICS_BYTES: usize = 16 * 1024;
    if contents.len() > MAX_BETA_METRICS_BYTES {
        return Err("beta metrics report is larger than 16 KB".to_owned());
    }
    let is_json_path = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("json"));
    if !is_json_path {
        return Err("beta metrics report path must end in .json".to_owned());
    }
    let report: BetaMetricsReport = serde_json::from_str(contents)
        .map_err(|_| "beta metrics report does not match the privacy-safe schema".to_owned())?;
    report.validate()?;
    serde_json::to_string_pretty(&report)
        .map_err(|error| format!("could not serialize beta metrics report: {error}"))
}

fn validate_diagnostic_report(path: &Path, contents: &str) -> Result<String, String> {
    const MAX_DIAGNOSTIC_BYTES: usize = 64 * 1024;
    if contents.len() > MAX_DIAGNOSTIC_BYTES {
        return Err("diagnostic report is larger than 64 KB".to_owned());
    }
    let is_json_path = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("json"));
    if !is_json_path {
        return Err("diagnostic report path must end in .json".to_owned());
    }
    let report: DiagnosticReport = serde_json::from_str(contents)
        .map_err(|_| "diagnostic report does not match the privacy-safe schema".to_owned())?;
    report.validate()?;
    serde_json::to_string_pretty(&report)
        .map_err(|error| format!("could not serialize diagnostic report: {error}"))
}

fn validate_statistics_export(path: &Path, contents: &str, format: &str) -> Result<(), String> {
    const MAX_EXPORT_BYTES: usize = 50 * 1024 * 1024;
    if contents.len() > MAX_EXPORT_BYTES {
        return Err("statistics export is larger than 50 MB".to_owned());
    }
    let extension_matches = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case(format));
    if !extension_matches {
        return Err(format!("statistics export path must end in .{format}"));
    }
    match format {
        "json" => serde_json::from_str::<Vec<serde_json::Value>>(contents)
            .map(|_| ())
            .map_err(|_| "statistics export is not a valid JSON array".to_owned()),
        "csv" if contents.starts_with("aggregate_type,hour_start,name,count\n") => Ok(()),
        "csv" => Err("statistics export has an unexpected CSV header".to_owned()),
        _ => Err("statistics export format must be json or csv".to_owned()),
    }
}

fn validate_share_image(path: &Path, bytes: &[u8]) -> Result<(), String> {
    const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
    const MAX_SHARE_IMAGE_BYTES: usize = 10 * 1024 * 1024;
    let is_png_path = path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("png"));
    if !is_png_path {
        return Err("share image path must end in .png".to_owned());
    }
    if bytes.len() > MAX_SHARE_IMAGE_BYTES {
        return Err("share image is larger than 10 MB".to_owned());
    }
    if !bytes.starts_with(PNG_SIGNATURE) {
        return Err("share image is not a valid PNG".to_owned());
    }
    Ok(())
}

#[tauri::command]
fn get_historical_statistics(
    range: String,
    state: tauri::State<'_, AppState>,
) -> Result<HistoricalStatistics, String> {
    flush_pending(&state.collector, &state.storage)?;
    let since = match range.as_str() {
        "today" => Some(time_bucket::start_days_ago(0)),
        "7d" => Some(time_bucket::start_days_ago(6)),
        "30d" => Some(time_bucket::start_days_ago(29)),
        "all" => None,
        _ => return Err("range must be today, 7d, 30d, or all".to_owned()),
    };
    state.storage.query(since)
}

#[tauri::command]
fn clear_statistics(state: tauri::State<'_, AppState>) -> Result<StatisticsSnapshot, String> {
    let was_paused = state.collector.snapshot().paused;
    state.collector.set_paused(true);
    let result = (|| {
        flush_pending(&state.collector, &state.storage)?;
        state.storage.clear()?;
        state.collector.clear_all(time_bucket::now().day_start);
        Ok(state.collector.snapshot())
    })();
    state.collector.set_paused(was_paused);
    result.map(|_| state.collector.snapshot())
}

#[tauri::command]
fn export_statistics(format: String, state: tauri::State<'_, AppState>) -> Result<String, String> {
    flush_pending(&state.collector, &state.storage)?;
    state.storage.export(&format)
}

#[tauri::command]
fn request_input_permission(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> StatisticsSnapshot {
    request_and_start_input(&app, &state)
}

fn request_and_start_input(app: &tauri::AppHandle, state: &AppState) -> StatisticsSnapshot {
    state.collection_authorized.store(true, Ordering::Release);
    let permission = if input::request_permission() {
        PermissionStatus::Granted
    } else {
        input::permission_status()
    };
    state.collector.set_permission(permission);

    if permission == PermissionStatus::Granted {
        state.collector.set_paused(false);
        let _ = start_input_listener(
            app,
            &state.collector,
            &state.animation_enabled,
            &state.animation_generation,
        );
    }
    state.collector.snapshot()
}

fn start_input_listener(
    app: &tauri::AppHandle,
    collector: &Arc<Collector>,
    animation_enabled: &Arc<AtomicBool>,
    animation_generation: &Arc<AtomicU64>,
) -> Result<(), String> {
    if !collector.mark_listener_started() {
        return Ok(());
    }

    let app_handle = app.clone();
    let collector_handle = Arc::clone(collector);
    let animation_enabled_handle = Arc::clone(animation_enabled);
    let animation_handle = Arc::clone(animation_generation);
    let callback: input::PressCallback = Arc::new(move |press| {
        let key = platform_key(press.code);
        if let Some(key) = key {
            let shortcut = platform_shortcut(key, press);
            let bucket = time_bucket::now();
            if collector_handle.record(key, shortcut, bucket.hour_start, bucket.day_start)
                && animation_enabled_handle.load(Ordering::Relaxed)
            {
                animate_tray(&app_handle, &animation_handle);
            }
        }
    });

    let recovery_collector = Arc::clone(collector);
    let recovery: input::RecoveryCallback = Arc::new(move || {
        let permission = input::permission_status();
        recovery_collector.set_permission(permission);
        let bucket = time_bucket::now();
        recovery_collector.roll_day(bucket.day_start);
        eprintln!("Moleboard input recovery check completed: {permission:?}");
    });

    if let Err(error) = input::start(callback, recovery) {
        collector.reset_listener_started();
        return Err(error);
    }
    Ok(())
}

fn platform_shortcut(key: &str, press: input::InputPress) -> Option<&'static str> {
    #[cfg(target_os = "macos")]
    return shortcut::macos_shortcut(key, press);
    #[cfg(target_os = "windows")]
    return shortcut::windows_shortcut(key, press);
    #[allow(unreachable_code)]
    None
}

fn flush_pending(collector: &Collector, storage: &Storage) -> Result<(), String> {
    let batch = collector.drain_pending();
    if let Err(error) = storage.flush(&batch) {
        collector.restore_pending(batch);
        return Err(error);
    }
    Ok(())
}

fn start_storage_flusher(collector: Arc<Collector>, storage: Arc<Storage>) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(30));
        if let Err(error) = flush_pending(&collector, &storage) {
            eprintln!("Moleboard could not flush aggregate statistics: {error}");
        }
    });
}

fn platform_key(code: u32) -> Option<&'static str> {
    #[cfg(target_os = "macos")]
    return keymap::macos_key(code);
    #[cfg(target_os = "windows")]
    return keymap::windows_key(code);
    #[allow(unreachable_code)]
    None
}

fn animate_tray(app: &tauri::AppHandle, generation_counter: &Arc<AtomicU64>) {
    let dark = app
        .state::<AppState>()
        .tray_dark_mode
        .load(Ordering::Acquire);
    let generation = generation_counter.fetch_add(1, Ordering::Relaxed) + 1;
    if let Some(tray) = app.tray_by_id("main") {
        // `set_icon_with_as_template` re-applies the macOS template flag atomically
        // (tray-icon's plain `set_icon` hardcodes template=false, which would leave
        // the menu bar icon unresponsive to light/dark appearance).
        let _ = tray.set_icon_with_as_template(Some(tray_image(true, dark)), true);
    }

    let app_handle = app.clone();
    let generation_counter = Arc::clone(generation_counter);
    tauri::async_runtime::spawn(async move {
        std::thread::sleep(Duration::from_millis(110));
        if generation_counter.load(Ordering::Relaxed) == generation {
            if let Some(tray) = app_handle.tray_by_id("main") {
                let _ = tray.set_icon_with_as_template(Some(tray_image(false, dark)), true);
            }
        }
    });
}

fn start_snapshot_emitter(
    app: tauri::AppHandle,
    collector: Arc<Collector>,
    collection_authorized: Arc<AtomicBool>,
    tray_menu: TrayMenuItems,
) {
    std::thread::spawn(move || {
        let mut emitted_revision = u64::MAX;
        loop {
            let revision = collector.revision();
            if revision != emitted_revision {
                let snapshot = collector.snapshot();
                let _ = app.emit("statistics-snapshot", snapshot.clone());
                if let Err(error) =
                    tray_menu.update(&snapshot, collection_authorized.load(Ordering::Acquire))
                {
                    eprintln!("Moleboard could not update the tray summary: {error}");
                }
                emitted_revision = revision;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    });
}

fn build_tray_menu(app: &tauri::App) -> tauri::Result<(Menu<tauri::Wry>, TrayMenuItems)> {
    let total = MenuItem::with_id(app, "tray_total", "今日敲击：0 次", false, None::<&str>)?;
    let king = MenuItem::with_id(app, "tray_king", "鼠王：等待上班", false, None::<&str>)?;
    let hands = MenuItem::with_id(
        app,
        "tray_hands",
        "左右手：暂无可分配键位",
        false,
        None::<&str>,
    )?;
    let toggle = MenuItem::with_id(app, TRAY_TOGGLE_ID, "恢复统计", true, None::<&str>)?;
    let open = MenuItem::with_id(app, TRAY_OPEN_ID, "打开 Moleboard", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, TRAY_QUIT_ID, "退出 Moleboard", true, None::<&str>)?;
    let first_separator = PredefinedMenuItem::separator(app)?;
    let second_separator = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(
        app,
        &[
            &total,
            &king,
            &hands,
            &first_separator,
            &toggle,
            &open,
            &second_separator,
            &quit,
        ],
    )?;
    Ok((
        menu,
        TrayMenuItems {
            total,
            king,
            hands,
            toggle,
        },
    ))
}

fn handle_tray_menu(app: &tauri::AppHandle, item_id: &str) {
    match item_id {
        TRAY_TOGGLE_ID => {
            let state = app.state::<AppState>();
            let snapshot = state.collector.snapshot();
            let authorized = state.collection_authorized.load(Ordering::Acquire);
            let updated = match tray_summary::toggle_state(
                authorized,
                snapshot.permission,
                snapshot.paused,
            )
            .2
            {
                tray_summary::ToggleAction::OpenDashboard => {
                    if let Err(error) = show_main_window(app) {
                        eprintln!("{error}");
                    }
                    snapshot
                }
                tray_summary::ToggleAction::SetPaused(paused) => {
                    state.collector.set_paused(paused);
                    state.collector.snapshot()
                }
                tray_summary::ToggleAction::Unavailable => snapshot,
            };
            if let Err(error) = state.tray_menu.update(&updated, authorized) {
                eprintln!("Moleboard could not update the tray collection state: {error}");
            }
            let _ = app.emit("statistics-snapshot", updated);
        }
        TRAY_OPEN_ID => {
            if let Err(error) = show_main_window(app) {
                eprintln!("{error}");
            }
        }
        TRAY_QUIT_ID => app.exit(0),
        _ => {}
    }
}

/// Controls whether Moleboard appears in the Dock and the Cmd+Tab switcher.
///
/// A background menu-bar app should not occupy the app switcher; the dashboard
/// is opened again from the tray icon.  The policy is `.Regular` only while the
/// dashboard is visible and `.Accessory` once the window is hidden, so the Dock
/// icon and the Cmd+Tab entry exist exactly when the window does.
#[cfg(target_os = "macos")]
fn set_app_activation_policy(app: &tauri::AppHandle, regular: bool) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSApplicationActivationPolicy};

    let Some(main_thread) = MainThreadMarker::new() else {
        eprintln!("Moleboard can only set its activation policy on the main thread");
        return;
    };
    let policy = if regular {
        NSApplicationActivationPolicy::Regular
    } else {
        NSApplicationActivationPolicy::Accessory
    };
    // Dock/Cmd+Tab presence is cosmetic UI state, so a failure is non-critical
    // and only means the app keeps its current appearance for this session.
    let _ = NSApplication::sharedApplication(main_thread).setActivationPolicy(policy);
}

fn show_main_window(app: &tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use objc2::MainThreadMarker;
        use objc2_app_kit::NSApplication;

        // The window is becoming visible, so Moleboard may appear in the Dock
        // and the Cmd+Tab switcher again.
        set_app_activation_policy(app, true);
        app.show()
            .map_err(|error| format!("Moleboard could not show the application: {error}"))?;
        let main_thread = MainThreadMarker::new().ok_or_else(|| {
            "Moleboard can only activate its window on the main thread".to_owned()
        })?;
        #[allow(deprecated)]
        NSApplication::sharedApplication(main_thread).activateIgnoringOtherApps(true);
    }
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "Moleboard main window is unavailable".to_owned())?;
    window
        .show()
        .and_then(|_| window.unminimize())
        .and_then(|_| window.set_focus())
        .map_err(|error| format!("Moleboard could not open the dashboard: {error}"))
}

/// Whether the tray icon should use the white silhouette for a dark taskbar.
///
/// Only Windows needs this: macOS renders the black+alpha template image in
/// white on dark menu bars automatically, and Linux panels handle their own
/// contrast.  Windows tray icons are never adapted by the system, so the app
/// reads the personalization registry key and swaps frames at runtime.
fn system_tray_dark_mode() -> bool {
    #[cfg(target_os = "windows")]
    {
        windows_tray_dark_mode()
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[cfg(target_os = "windows")]
fn windows_tray_dark_mode() -> bool {
    use windows_sys::core::w;
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};

    // The taskbar (and therefore the tray notification area) follows the
    // "default Windows mode" setting, not the per-app mode.
    unsafe {
        let mut value: u32 = 1;
        let mut size = std::mem::size_of::<u32>() as u32;
        // RegGetValueW is safe to call with a stack buffer here: the read is
        // short, synchronous, and the buffer length is passed explicitly.
        let status = RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
            w!("SystemUsesLightTheme"),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&mut value as *mut u32).cast(),
            &mut size,
        );
        status == 0 && value == 0
    }
}

/// Watches the Windows theme and swaps the tray icon when it changes.
///
/// A lightweight registry poll every few seconds is enough: theme switches are
/// rare and the read is a single short registry lookup.  On macOS and Linux
/// this monitor does not exist because those platforms handle contrast
/// themselves.
#[cfg(target_os = "windows")]
fn start_tray_theme_monitor(
    app: tauri::AppHandle,
    tray_dark_mode: Arc<AtomicBool>,
    initial_dark: bool,
) {
    std::thread::spawn(move || {
        let mut last_dark = initial_dark;
        loop {
            let dark = windows_tray_dark_mode();
            if dark != last_dark {
                last_dark = dark;
                tray_dark_mode.store(dark, Ordering::Release);
                if let Some(tray) = app.tray_by_id("main") {
                    // Theme swaps are cosmetic, so a redraw failure is non-critical;
                    // the next cycle retries the swap.
                    let _ = tray.set_icon_with_as_template(Some(tray_image(false, dark)), true);
                }
            }
            std::thread::sleep(Duration::from_secs(5));
        }
    });
}

fn tray_image(hit: bool, dark: bool) -> Image<'static> {
    const SIZE: u32 = 32;
    const IDLE_RGBA: &[u8; (SIZE * SIZE * 4) as usize] = include_bytes!("../icons/tray-idle.rgba");
    const HIT_RGBA: &[u8; (SIZE * SIZE * 4) as usize] = include_bytes!("../icons/tray-hit.rgba");
    const IDLE_WHITE_RGBA: &[u8; (SIZE * SIZE * 4) as usize] =
        include_bytes!("../icons/tray-idle-white.rgba");
    const HIT_WHITE_RGBA: &[u8; (SIZE * SIZE * 4) as usize] =
        include_bytes!("../icons/tray-hit-white.rgba");
    // `dark` is only ever true on Windows; the white frames are identical shapes
    // so macOS can keep using the template path for both appearances.
    let rgba = if dark {
        if hit {
            HIT_WHITE_RGBA.as_slice()
        } else {
            IDLE_WHITE_RGBA.as_slice()
        }
    } else if hit {
        HIT_RGBA.as_slice()
    } else {
        IDLE_RGBA.as_slice()
    };
    Image::new(rgba, SIZE, SIZE)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_hidden = lifecycle::should_start_hidden(std::env::args_os());
    let initial_bucket = time_bucket::now();
    let collector = Arc::new(Collector::new(
        input::permission_status(),
        initial_bucket.day_start,
    ));
    // The frontend resumes returning users or waits for first-run consent.
    collector.set_paused(true);
    let animation_generation = Arc::new(AtomicU64::new(0));
    let animation_enabled = Arc::new(AtomicBool::new(true));
    let collection_authorized = Arc::new(AtomicBool::new(false));
    let tray_dark_mode = Arc::new(AtomicBool::new(false));

    let application = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .setup(move |app| {
            let data_directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_directory)?;
            let storage = Arc::new(
                Storage::open(&data_directory.join("moleboard.sqlite3"))
                    .map_err(std::io::Error::other)?,
            );
            let today = time_bucket::start_days_ago(0);
            let saved_today = storage.query(Some(today)).map_err(std::io::Error::other)?;
            collector.seed_day(today, saved_today.counts, saved_today.shortcuts);
            let (tray_menu, tray_menu_items) = build_tray_menu(app)?;
            tray_menu_items.update(&collector.snapshot(), false)?;

            // Snapshot the Windows theme before the tray exists so a dark
            // taskbar never flashes a light-mode icon.
            let initial_dark = system_tray_dark_mode();
            tray_dark_mode.store(initial_dark, Ordering::Release);

            app.manage(AppState {
                collector: Arc::clone(&collector),
                animation_enabled: Arc::clone(&animation_enabled),
                animation_generation: Arc::clone(&animation_generation),
                collection_authorized: Arc::clone(&collection_authorized),
                storage: Arc::clone(&storage),
                tray_menu: tray_menu_items.clone(),
                tray_dark_mode: Arc::clone(&tray_dark_mode),
            });
            TrayIconBuilder::with_id("main")
                .icon(tray_image(false, initial_dark))
                .icon_as_template(true)
                .tooltip("Moleboard · 键出没")
                .menu(&tray_menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| handle_tray_menu(app, event.id().as_ref()))
                .build(app)?;

            let app_handle = app.handle().clone();
            if start_hidden {
                #[cfg(target_os = "macos")]
                {
                    // Silent background start: stay out of the Dock and the
                    // Cmd+Tab switcher until the user opens the dashboard.
                    set_app_activation_policy(&app_handle, false);
                    app_handle.hide()?;
                }
            } else {
                show_main_window(&app_handle).map_err(std::io::Error::other)?;
            }
            if input::permission_status() == PermissionStatus::Granted {
                let _ = start_input_listener(
                    &app_handle,
                    &collector,
                    &animation_enabled,
                    &animation_generation,
                );
            }
            start_snapshot_emitter(
                app_handle.clone(),
                Arc::clone(&collector),
                Arc::clone(&collection_authorized),
                tray_menu_items,
            );
            #[cfg(target_os = "windows")]
            start_tray_theme_monitor(app_handle, Arc::clone(&tray_dark_mode), initial_dark);
            start_storage_flusher(Arc::clone(&collector), storage);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            clear_statistics,
            export_statistics,
            get_diagnostic_report,
            get_historical_statistics,
            get_launch_at_login_enabled,
            get_statistics,
            request_input_permission,
            save_beta_metrics_report,
            save_share_image,
            save_diagnostic_report,
            save_statistics_export,
            set_animation_enabled,
            set_collection_paused,
            set_launch_at_login_enabled
        ])
        .build(tauri::generate_context!())
        .expect("error while building Moleboard");

    application.run(|app, event| match event {
        tauri::RunEvent::Reopen {
            has_visible_windows: false,
            ..
        } => {
            if let Err(error) = show_main_window(app) {
                eprintln!("{error}");
            }
        }
        tauri::RunEvent::Resumed => {
            eprintln!("Moleboard application resumed; checking input state");
            input::recover();
        }
        tauri::RunEvent::ExitRequested { .. } => {
            let state = app.state::<AppState>();
            if let Err(error) = flush_pending(&state.collector, &state.storage) {
                eprintln!("Moleboard could not flush aggregate statistics on exit: {error}");
            }
        }
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::CloseRequested { api, .. },
            ..
        } if lifecycle::should_hide_window_on_close(&label) => {
            api.prevent_close();
            if let Some(window) = app.get_webview_window(&label) {
                if let Err(error) = window.hide() {
                    eprintln!("Moleboard could not hide the dashboard in the tray: {error}");
                } else {
                    // The dashboard is gone, so Moleboard is a plain menu-bar
                    // app again: leave the Dock and the Cmd+Tab switcher.
                    #[cfg(target_os = "macos")]
                    set_app_activation_policy(app.handle(), false);
                }
            }
        }
        _ => {}
    });
}

#[cfg(test)]
mod tray_icon_tests {
    use super::tray_image;

    #[test]
    fn embeds_light_and_dark_tray_images() {
        for image in [
            tray_image(false, false),
            tray_image(true, false),
            tray_image(false, true),
            tray_image(true, true),
        ] {
            assert_eq!(image.width(), 32);
            assert_eq!(image.height(), 32);
            assert_eq!(image.rgba().len(), 32 * 32 * 4);
        }
    }

    #[test]
    fn white_variants_preserve_the_source_alpha() {
        const SIZE: usize = 32;
        const IDLE_RGBA: &[u8; SIZE * SIZE * 4] = include_bytes!("../icons/tray-idle.rgba");
        const HIT_RGBA: &[u8; SIZE * SIZE * 4] = include_bytes!("../icons/tray-hit.rgba");
        const IDLE_WHITE: &[u8; SIZE * SIZE * 4] = include_bytes!("../icons/tray-idle-white.rgba");
        const HIT_WHITE: &[u8; SIZE * SIZE * 4] = include_bytes!("../icons/tray-hit-white.rgba");
        for (source, white) in [
            (IDLE_RGBA.as_slice(), IDLE_WHITE.as_slice()),
            (HIT_RGBA.as_slice(), HIT_WHITE.as_slice()),
        ] {
            for pixel in 0..SIZE * SIZE {
                let (s, w) = (pixel * 4, pixel * 4);
                assert_eq!(
                    white[w + 3],
                    source[s + 3],
                    "alpha must match at pixel {pixel}"
                );
                assert!(white[w] == 255 && white[w + 1] == 255 && white[w + 2] == 255);
            }
        }
    }
}

#[cfg(test)]
mod share_image_tests {
    use super::{
        validate_beta_metrics_report, validate_diagnostic_report, validate_share_image,
        validate_statistics_export,
    };
    use crate::beta_metrics::{
        BetaMetricsReport, PermissionOutcome, PrivacyOmissions, ReportViews,
        BETA_METRICS_SCHEMA_VERSION,
    };
    use crate::collector::PermissionStatus;
    use crate::diagnostics::{DiagnosticInputs, DiagnosticReport, NotificationPermissionCheck};
    use std::path::Path;

    #[test]
    fn accepts_small_png_files() {
        assert!(validate_share_image(Path::new("report.png"), b"\x89PNG\r\n\x1a\nbody").is_ok());
    }

    #[test]
    fn rejects_non_png_paths_and_content() {
        assert!(validate_share_image(Path::new("report.txt"), b"\x89PNG\r\n\x1a\n").is_err());
        assert!(validate_share_image(Path::new("report.png"), b"not a png").is_err());
    }

    #[test]
    fn validates_statistics_export_format_and_extension() {
        assert!(validate_statistics_export(Path::new("keys.json"), "[]", "json").is_ok());
        assert!(validate_statistics_export(
            Path::new("keys.csv"),
            "aggregate_type,hour_start,name,count\n",
            "csv"
        )
        .is_ok());
        assert!(validate_statistics_export(Path::new("keys.txt"), "[]", "json").is_err());
        assert!(validate_statistics_export(Path::new("keys.json"), "not json", "json").is_err());
    }

    #[test]
    fn diagnostic_save_accepts_only_the_strict_privacy_schema() {
        let report = DiagnosticReport::build(DiagnosticInputs {
            generated_date: "2026-08-17",
            app_version: env!("CARGO_PKG_VERSION"),
            operating_system: std::env::consts::OS,
            architecture: std::env::consts::ARCH,
            permission: PermissionStatus::Granted,
            paused: false,
            database_ok: true,
            launch_at_login: Some(false),
            weekly_notification_enabled: false,
            notification_permission: NotificationPermissionCheck::Denied,
        });
        let contents = serde_json::to_string(&report).unwrap();

        assert!(
            validate_diagnostic_report(Path::new("moleboard-diagnostics.json"), &contents).is_ok()
        );
        assert!(
            validate_diagnostic_report(Path::new("moleboard-diagnostics.txt"), &contents).is_err()
        );

        let mut unsafe_value = serde_json::to_value(report).unwrap();
        unsafe_value["shortcuts"] = serde_json::json!({ "copy": 12 });
        assert!(validate_diagnostic_report(
            Path::new("moleboard-diagnostics.json"),
            &unsafe_value.to_string()
        )
        .is_err());
    }

    #[test]
    fn beta_metrics_save_rejects_wrong_paths_and_sensitive_fields() {
        let report = BetaMetricsReport {
            schema_version: BETA_METRICS_SCHEMA_VERSION,
            days_since_opt_in: 8,
            active_days: 2,
            retained_after_day7: true,
            permission_outcome: PermissionOutcome::Granted,
            report_views: ReportViews {
                today: 1,
                seven_days: 1,
                thirty_days: 0,
                all_time: 0,
            },
            privacy_omissions: PrivacyOmissions::default(),
        };
        let contents = serde_json::to_string(&report).unwrap();
        assert!(validate_beta_metrics_report(Path::new("metrics.json"), &contents).is_ok());
        assert!(validate_beta_metrics_report(Path::new("metrics.csv"), &contents).is_err());

        let mut unsafe_value = serde_json::to_value(report).unwrap();
        unsafe_value["keyCounts"] = serde_json::json!({ "Space": 42 });
        assert!(
            validate_beta_metrics_report(Path::new("metrics.json"), &unsafe_value.to_string())
                .is_err()
        );
    }
}
