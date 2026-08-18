#![allow(dead_code)]

mod input {
    #[derive(Clone, Copy)]
    pub struct InputPress {
        pub code: u32,
        pub command: bool,
        pub control: bool,
        pub alt: bool,
        pub shift: bool,
    }
}

#[path = "../../../src-tauri/src/collector.rs"]
mod collector;
#[path = "../../../src-tauri/src/shortcut.rs"]
mod shortcut;
#[path = "../../../src-tauri/src/storage.rs"]
mod storage;

use collector::{Collector, PermissionStatus};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use storage::Storage;

const DEFAULT_SEED: u64 = 0x4D4F_4C45_424F_4152;
const KEYS: &[&str] = &["A", "E", "I", "O", "Space", "Enter", "Backspace", "Shift"];
const SHORTCUTS: &[&str] = &["copy", "paste", "undo", "save", "find", "select_all"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Mode {
    Accelerated,
    Realtime,
}

#[derive(Debug)]
struct Options {
    mode: Mode,
    events: u64,
    logical_hours: u64,
    duration_seconds: u64,
    seed: u64,
    report_path: PathBuf,
}

#[derive(Deserialize)]
struct ExportRow {
    aggregate_type: String,
    hour_start: i64,
    name: String,
    count: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SoakReport {
    schema_version: u8,
    status: &'static str,
    mode: &'static str,
    seed: u64,
    host_os: &'static str,
    host_arch: &'static str,
    completed_at_unix_seconds: u64,
    wall_duration_ms: u128,
    logical_hours: u64,
    generated_key_presses: u64,
    generated_shortcuts: u64,
    stored_key_presses: u64,
    hourly_buckets: usize,
    recovery_checks: u64,
    cross_day_recovery_exercised: bool,
    injected_flush_failures: u64,
    successful_flushes: u64,
    rss_start_bytes: Option<u64>,
    rss_peak_bytes: Option<u64>,
    rss_end_bytes: Option<u64>,
    rss_growth_bytes: Option<i64>,
    database_peak_bytes: u64,
    database_final_bytes: u64,
    temporary_database_deleted: bool,
    invariants: Vec<&'static str>,
}

#[derive(Default)]
struct ExpectedAggregates {
    keys: BTreeMap<(i64, String), u64>,
    shortcuts: BTreeMap<(i64, String), u64>,
    today: BTreeMap<String, u64>,
    today_shortcuts: BTreeMap<String, u64>,
    total: u64,
    shortcut_total: u64,
}

struct TemporaryDatabase {
    path: PathBuf,
}

impl TemporaryDatabase {
    fn create() -> Result<Self, String> {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|error| error.to_string())?
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "moleboard-soak-{}-{nonce}.sqlite3",
            std::process::id()
        ));
        Ok(Self { path })
    }

    fn size_bytes(&self) -> u64 {
        database_paths(&self.path)
            .iter()
            .filter_map(|path| fs::metadata(path).ok())
            .map(|metadata| metadata.len())
            .sum()
    }

    fn cleanup(&self) -> Result<(), String> {
        for path in database_paths(&self.path) {
            match fs::remove_file(&path) {
                Ok(()) => {}
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => return Err(format!("could not remove {}: {error}", path.display())),
            }
        }
        Ok(())
    }

    fn is_deleted(&self) -> bool {
        database_paths(&self.path).iter().all(|path| !path.exists())
    }
}

impl Drop for TemporaryDatabase {
    fn drop(&mut self) {
        let _ = self.cleanup();
    }
}

struct FixedRng(u64);

impl FixedRng {
    fn next(&mut self) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        self.0
    }
}

fn database_paths(path: &Path) -> [PathBuf; 3] {
    [
        path.to_path_buf(),
        PathBuf::from(format!("{}-wal", path.display())),
        PathBuf::from(format!("{}-shm", path.display())),
    ]
}

fn parse_options() -> Result<Options, String> {
    let mut options = Options {
        mode: Mode::Accelerated,
        events: 250_000,
        logical_hours: 72,
        duration_seconds: 60,
        seed: DEFAULT_SEED,
        report_path: PathBuf::from("artifacts/soak/latest.json"),
    };
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let mut index = 0;
    while index < arguments.len() {
        let argument = &arguments[index];
        let value = arguments
            .get(index + 1)
            .ok_or_else(|| format!("missing value for {argument}"))?;
        match argument.as_str() {
            "--mode" => {
                options.mode = match value.as_str() {
                    "accelerated" => Mode::Accelerated,
                    "realtime" => Mode::Realtime,
                    other => return Err(format!("unknown mode: {other}")),
                }
            }
            "--events" => options.events = value.parse().map_err(|_| "invalid --events")?,
            "--logical-hours" => {
                options.logical_hours = value.parse().map_err(|_| "invalid --logical-hours")?
            }
            "--duration-seconds" => {
                options.duration_seconds =
                    value.parse().map_err(|_| "invalid --duration-seconds")?
            }
            "--seed" => options.seed = value.parse().map_err(|_| "invalid --seed")?,
            "--report" => options.report_path = PathBuf::from(value),
            other => return Err(format!("unknown argument: {other}")),
        }
        index += 2;
    }
    if options.events == 0 || options.logical_hours == 0 || options.duration_seconds == 0 {
        return Err("events, logical hours, and duration must be positive".to_owned());
    }
    Ok(options)
}

fn sample_rss_bytes() -> Option<u64> {
    #[cfg(unix)]
    {
        let process_id = std::process::id().to_string();
        let output = Command::new("ps")
            .args(["-o", "rss=", "-p", &process_id])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let kibibytes = String::from_utf8(output.stdout)
            .ok()?
            .trim()
            .parse::<u64>()
            .ok()?;
        Some(kibibytes * 1024)
    }
    #[cfg(windows)]
    {
        let script = format!("(Get-Process -Id {}).WorkingSet64", std::process::id());
        let output = Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        String::from_utf8(output.stdout).ok()?.trim().parse().ok()
    }
}

fn logical_bucket(options: &Options, event_index: u64, elapsed: Duration) -> (i64, i64, u64) {
    let hour_index = match options.mode {
        Mode::Accelerated => event_index.saturating_mul(options.logical_hours) / options.events,
        Mode::Realtime => elapsed.as_secs() / 3_600,
    };
    let hour_start = 1_700_000_000_i64 + (hour_index as i64 * 3_600);
    let day_index = hour_index / 24;
    let day_start = 1_699_920_000_i64 + (day_index as i64 * 86_400);
    (hour_start, day_start, hour_index)
}

fn flush(collector: &Collector, storage: &Storage, inject_failure: bool) -> Result<bool, String> {
    let batch = collector.drain_pending();
    if inject_failure {
        collector.restore_pending(batch);
        return Ok(false);
    }
    if let Err(error) = storage.flush(&batch) {
        collector.restore_pending(batch);
        return Err(error);
    }
    Ok(true)
}

fn verify_rows(storage: &Storage, expected: &ExpectedAggregates) -> Result<usize, String> {
    let rows: Vec<ExportRow> =
        serde_json::from_str(&storage.export("json")?).map_err(|error| error.to_string())?;
    let mut actual_keys = BTreeMap::new();
    let mut actual_shortcuts = BTreeMap::new();
    for row in rows {
        let target = match row.aggregate_type.as_str() {
            "key" => &mut actual_keys,
            "shortcut" => &mut actual_shortcuts,
            other => return Err(format!("unexpected aggregate type: {other}")),
        };
        target.insert((row.hour_start, row.name), row.count);
    }
    if actual_keys != expected.keys {
        return Err("stored key aggregates do not match generated totals".to_owned());
    }
    if actual_shortcuts != expected.shortcuts {
        return Err("stored shortcut aggregates do not match generated totals".to_owned());
    }
    Ok(storage.query(None)?.hourly_totals.len())
}

fn run(options: &Options) -> Result<SoakReport, String> {
    let temporary_database = TemporaryDatabase::create()?;
    let storage = Storage::open(&temporary_database.path)?;
    let collector = Collector::new(PermissionStatus::Granted, 1_699_920_000);
    let started = Instant::now();
    let deadline = Duration::from_secs(options.duration_seconds);
    let mut rng = FixedRng(options.seed);
    let mut expected = ExpectedAggregates::default();
    let mut event_index = 0_u64;
    let mut active_day = 1_699_920_000_i64;
    let mut logical_hours_seen = 1_u64;
    let mut recovery_checks = 0_u64;
    let mut injected_failures = 0_u64;
    let mut successful_flushes = 0_u64;
    let mut flush_attempts = 0_u64;
    let rss_start = sample_rss_bytes();
    let mut rss_peak = rss_start;
    let mut database_peak = temporary_database.size_bytes();
    let mut last_resource_sample = Instant::now();

    loop {
        let elapsed = started.elapsed();
        if (options.mode == Mode::Accelerated && event_index >= options.events)
            || (options.mode == Mode::Realtime && elapsed >= deadline)
        {
            break;
        }
        let (hour_start, day_start, hour_index) = logical_bucket(options, event_index, elapsed);
        logical_hours_seen = logical_hours_seen.max(hour_index + 1);
        if day_start != active_day {
            if !collector.roll_day(day_start) || collector.roll_day(day_start) {
                return Err("day recovery was not idempotent".to_owned());
            }
            expected.today.clear();
            expected.today_shortcuts.clear();
            active_day = day_start;
            recovery_checks += 2;
        }

        let key = KEYS[(rng.next() as usize) % KEYS.len()];
        let shortcut = if rng.next().is_multiple_of(17) {
            Some(SHORTCUTS[(rng.next() as usize) % SHORTCUTS.len()])
        } else {
            None
        };
        if !collector.record(key, shortcut, hour_start, day_start) {
            return Err("collector unexpectedly rejected a generated aggregate".to_owned());
        }
        *expected
            .keys
            .entry((hour_start, key.to_owned()))
            .or_insert(0) += 1;
        *expected.today.entry(key.to_owned()).or_insert(0) += 1;
        expected.total += 1;
        if let Some(shortcut) = shortcut {
            *expected
                .shortcuts
                .entry((hour_start, shortcut.to_owned()))
                .or_insert(0) += 1;
            *expected
                .today_shortcuts
                .entry(shortcut.to_owned())
                .or_insert(0) += 1;
            expected.shortcut_total += 1;
        }
        event_index += 1;

        let should_flush = event_index.is_multiple_of(997)
            || (options.mode == Mode::Realtime && event_index.is_multiple_of(100));
        if should_flush {
            flush_attempts += 1;
            let inject_failure = flush_attempts == 3;
            if flush(&collector, &storage, inject_failure)? {
                successful_flushes += 1;
            } else {
                injected_failures += 1;
            }
            database_peak = database_peak.max(temporary_database.size_bytes());
        }
        if last_resource_sample.elapsed() >= Duration::from_secs(1)
            || (options.mode == Mode::Accelerated && event_index.is_multiple_of(25_000))
        {
            if let Some(rss) = sample_rss_bytes() {
                rss_peak = Some(rss_peak.unwrap_or(rss).max(rss));
            }
            database_peak = database_peak.max(temporary_database.size_bytes());
            last_resource_sample = Instant::now();
        }
        if options.mode == Mode::Realtime {
            thread::sleep(Duration::from_millis(10));
        }
    }

    if flush(&collector, &storage, false)? {
        successful_flushes += 1;
    }
    database_peak = database_peak.max(temporary_database.size_bytes());
    let database_final = temporary_database.size_bytes();
    let hourly_buckets = verify_rows(&storage, &expected)?;
    let stored = storage.query(None)?;
    if stored.total != expected.total
        || stored.shortcuts.values().sum::<u64>() != expected.shortcut_total
    {
        return Err("stored summary totals do not match generated totals".to_owned());
    }
    let snapshot = collector.snapshot();
    if snapshot.counts != expected.today
        || snapshot.shortcuts != expected.today_shortcuts
        || snapshot.total != expected.today.values().sum::<u64>()
    {
        return Err("today snapshot does not match the final logical day".to_owned());
    }
    if injected_failures != 1 {
        return Err("the deterministic flush failure was not injected exactly once".to_owned());
    }

    let rss_end = sample_rss_bytes();
    if let Some(rss) = rss_end {
        rss_peak = Some(rss_peak.unwrap_or(rss).max(rss));
    }
    drop(storage);
    temporary_database.cleanup()?;
    let temporary_database_deleted = temporary_database.is_deleted();
    if !temporary_database_deleted {
        return Err("temporary soak database was not deleted".to_owned());
    }

    let mut invariants = vec![
        "stored key and shortcut aggregates equal generated totals",
        "flush failure restore caused no loss or duplication",
        "today snapshot contains only the final logical day",
        "temporary SQLite, WAL, and SHM files were deleted",
    ];
    if recovery_checks > 0 {
        invariants.insert(
            2,
            "cross-day recovery was idempotent and fabricated no counts",
        );
    }

    Ok(SoakReport {
        schema_version: 1,
        status: "passed",
        mode: match options.mode {
            Mode::Accelerated => "accelerated",
            Mode::Realtime => "realtime",
        },
        seed: options.seed,
        host_os: std::env::consts::OS,
        host_arch: std::env::consts::ARCH,
        completed_at_unix_seconds: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|error| error.to_string())?
            .as_secs(),
        wall_duration_ms: started.elapsed().as_millis(),
        logical_hours: logical_hours_seen,
        generated_key_presses: expected.total,
        generated_shortcuts: expected.shortcut_total,
        stored_key_presses: stored.total,
        hourly_buckets,
        recovery_checks,
        cross_day_recovery_exercised: recovery_checks > 0,
        injected_flush_failures: injected_failures,
        successful_flushes,
        rss_start_bytes: rss_start,
        rss_peak_bytes: rss_peak,
        rss_end_bytes: rss_end,
        rss_growth_bytes: rss_start
            .zip(rss_end)
            .map(|(start, end)| end as i64 - start as i64),
        database_peak_bytes: database_peak,
        database_final_bytes: database_final,
        temporary_database_deleted,
        invariants,
    })
}

fn write_json(path: &Path, value: &impl Serialize) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let contents = serde_json::to_string_pretty(value).map_err(|error| error.to_string())?;
    fs::write(path, format!("{contents}\n")).map_err(|error| error.to_string())
}

fn main() {
    let result = (|| {
        let options = parse_options()?;
        write_json(
            &options.report_path,
            &serde_json::json!({
                "schemaVersion": 1,
                "status": "running",
                "mode": match options.mode { Mode::Accelerated => "accelerated", Mode::Realtime => "realtime" },
                "processId": std::process::id(),
                "plannedDurationSeconds": if options.mode == Mode::Realtime { Some(options.duration_seconds) } else { None },
            }),
        )?;
        let report = match run(&options) {
            Ok(report) => report,
            Err(error) => {
                let _ = write_json(
                    &options.report_path,
                    &serde_json::json!({ "schemaVersion": 1, "status": "failed", "error": error }),
                );
                return Err(error);
            }
        };
        write_json(&options.report_path, &report)?;
        println!(
            "Moleboard soak passed: {} key presses, {} hours, report {}",
            report.generated_key_presses,
            report.logical_hours,
            options.report_path.display()
        );
        Ok::<(), String>(())
    })();
    if let Err(error) = result {
        eprintln!("Moleboard soak failed: {error}");
        std::process::exit(1);
    }
}
