use serde::Serialize;
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, AtomicU8, Ordering};
use std::sync::Mutex;

pub type KeyCounts = BTreeMap<String, u64>;
pub type PendingCounts = BTreeMap<i64, KeyCounts>;

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct PendingBatch {
    pub key_counts: PendingCounts,
    pub shortcut_counts: PendingCounts,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PermissionStatus {
    Granted,
    Required,
    Unsupported,
}

impl PermissionStatus {
    fn as_u8(self) -> u8 {
        match self {
            Self::Granted => 0,
            Self::Required => 1,
            Self::Unsupported => 2,
        }
    }

    fn from_u8(value: u8) -> Self {
        match value {
            0 => Self::Granted,
            1 => Self::Required,
            _ => Self::Unsupported,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatisticsSnapshot {
    pub counts: KeyCounts,
    pub shortcuts: KeyCounts,
    pub total: u64,
    pub paused: bool,
    pub permission: PermissionStatus,
}

pub struct Collector {
    counts: Mutex<KeyCounts>,
    shortcuts: Mutex<KeyCounts>,
    pending: Mutex<PendingBatch>,
    total: AtomicU64,
    active_day: AtomicI64,
    paused: AtomicBool,
    permission: AtomicU8,
    revision: AtomicU64,
    listener_started: AtomicBool,
}

impl Collector {
    pub fn new(permission: PermissionStatus, day_start: i64) -> Self {
        Self {
            counts: Mutex::new(BTreeMap::new()),
            shortcuts: Mutex::new(BTreeMap::new()),
            pending: Mutex::new(PendingBatch::default()),
            total: AtomicU64::new(0),
            active_day: AtomicI64::new(day_start),
            paused: AtomicBool::new(false),
            permission: AtomicU8::new(permission.as_u8()),
            revision: AtomicU64::new(0),
            listener_started: AtomicBool::new(false),
        }
    }

    pub fn record(
        &self,
        key: &'static str,
        shortcut: Option<&'static str>,
        hour_start: i64,
        day_start: i64,
    ) -> bool {
        if self.paused.load(Ordering::Relaxed) {
            return false;
        }

        let mut counts = self
            .counts
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        self.roll_day_locked(day_start, &mut counts);
        *counts.entry(key.to_owned()).or_insert(0) += 1;
        self.total.fetch_add(1, Ordering::Relaxed);
        drop(counts);

        let mut pending = self
            .pending
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        *pending
            .key_counts
            .entry(hour_start)
            .or_default()
            .entry(key.to_owned())
            .or_insert(0) += 1;
        if let Some(shortcut) = shortcut {
            *self
                .shortcuts
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .entry(shortcut.to_owned())
                .or_insert(0) += 1;
            *pending
                .shortcut_counts
                .entry(hour_start)
                .or_default()
                .entry(shortcut.to_owned())
                .or_insert(0) += 1;
        }
        self.revision.fetch_add(1, Ordering::Release);
        true
    }

    pub fn roll_day(&self, day_start: i64) -> bool {
        let mut counts = self
            .counts
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if !self.roll_day_locked(day_start, &mut counts) {
            return false;
        }
        self.revision.fetch_add(1, Ordering::Release);
        true
    }

    fn roll_day_locked(&self, day_start: i64, counts: &mut KeyCounts) -> bool {
        if self.active_day.load(Ordering::Relaxed) == day_start {
            return false;
        }
        counts.clear();
        self.shortcuts
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clear();
        self.total.store(0, Ordering::Relaxed);
        self.active_day.store(day_start, Ordering::Relaxed);
        true
    }

    pub fn seed_day(&self, day_start: i64, counts: KeyCounts, shortcuts: KeyCounts) {
        let total = counts.values().sum();
        *self
            .counts
            .lock()
            .unwrap_or_else(|error| error.into_inner()) = counts;
        *self
            .shortcuts
            .lock()
            .unwrap_or_else(|error| error.into_inner()) = shortcuts;
        self.total.store(total, Ordering::Relaxed);
        self.active_day.store(day_start, Ordering::Relaxed);
        self.revision.fetch_add(1, Ordering::Release);
    }

    pub fn drain_pending(&self) -> PendingBatch {
        std::mem::take(
            &mut *self
                .pending
                .lock()
                .unwrap_or_else(|error| error.into_inner()),
        )
    }

    pub fn restore_pending(&self, batch: PendingBatch) {
        let mut pending = self
            .pending
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        merge_pending(&mut pending.key_counts, batch.key_counts);
        merge_pending(&mut pending.shortcut_counts, batch.shortcut_counts);
    }

    pub fn clear_all(&self, day_start: i64) {
        self.counts
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clear();
        *self
            .pending
            .lock()
            .unwrap_or_else(|error| error.into_inner()) = PendingBatch::default();
        self.shortcuts
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clear();
        self.total.store(0, Ordering::Relaxed);
        self.active_day.store(day_start, Ordering::Relaxed);
        self.revision.fetch_add(1, Ordering::Release);
    }

    pub fn set_paused(&self, paused: bool) {
        self.paused.store(paused, Ordering::Relaxed);
        self.revision.fetch_add(1, Ordering::Release);
    }

    pub fn set_permission(&self, permission: PermissionStatus) {
        if self.permission.swap(permission.as_u8(), Ordering::Relaxed) != permission.as_u8() {
            self.revision.fetch_add(1, Ordering::Release);
        }
    }

    pub fn mark_listener_started(&self) -> bool {
        self.listener_started
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Relaxed)
            .is_ok()
    }

    pub fn reset_listener_started(&self) {
        self.listener_started.store(false, Ordering::Release);
    }

    pub fn revision(&self) -> u64 {
        self.revision.load(Ordering::Acquire)
    }

    pub fn diagnostic_status(&self) -> (PermissionStatus, bool) {
        (
            PermissionStatus::from_u8(self.permission.load(Ordering::Relaxed)),
            self.paused.load(Ordering::Relaxed),
        )
    }

    pub fn snapshot(&self) -> StatisticsSnapshot {
        StatisticsSnapshot {
            counts: self
                .counts
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .clone(),
            shortcuts: self
                .shortcuts
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .clone(),
            total: self.total.load(Ordering::Relaxed),
            paused: self.paused.load(Ordering::Relaxed),
            permission: PermissionStatus::from_u8(self.permission.load(Ordering::Relaxed)),
        }
    }
}

fn merge_pending(target: &mut PendingCounts, batch: PendingCounts) {
    for (hour, counts) in batch {
        let target_counts = target.entry(hour).or_default();
        for (key, count) in counts {
            *target_counts.entry(key).or_insert(0) += count;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aggregates_without_storing_event_order() {
        let collector = Collector::new(PermissionStatus::Granted, 0);
        collector.record("A", None, 3_600, 0);
        collector.record("Space", None, 3_600, 0);
        collector.record("A", Some("select_all"), 3_600, 0);

        let snapshot = collector.snapshot();
        assert_eq!(snapshot.total, 3);
        assert_eq!(snapshot.counts.get("A"), Some(&2));
        assert_eq!(snapshot.shortcuts.get("select_all"), Some(&1));
        let pending = collector.drain_pending();
        assert_eq!(pending.key_counts[&3_600]["A"], 2);
        assert_eq!(pending.shortcut_counts[&3_600]["select_all"], 1);
    }

    #[test]
    fn pause_stops_collection_at_the_native_boundary() {
        let collector = Collector::new(PermissionStatus::Granted, 0);
        collector.set_paused(true);
        assert!(!collector.record("A", Some("select_all"), 0, 0));
        assert_eq!(collector.snapshot().total, 0);
        assert!(collector.snapshot().shortcuts.is_empty());
    }

    #[test]
    fn failed_batches_can_be_merged_back_without_losing_new_counts() {
        let collector = Collector::new(PermissionStatus::Granted, 0);
        collector.record("A", Some("select_all"), 0, 0);
        let failed_batch = collector.drain_pending();
        collector.record("A", Some("select_all"), 0, 0);
        collector.restore_pending(failed_batch);

        let pending = collector.drain_pending();
        assert_eq!(pending.key_counts[&0]["A"], 2);
        assert_eq!(pending.shortcut_counts[&0]["select_all"], 2);
    }

    #[test]
    fn recovery_rolls_today_without_fabricating_or_dropping_pending_counts() {
        let collector = Collector::new(PermissionStatus::Granted, 0);
        collector.record("A", Some("select_all"), 82_800, 0);

        assert!(collector.roll_day(86_400));
        let recovered_revision = collector.revision();
        assert!(!collector.roll_day(86_400));
        collector.set_permission(PermissionStatus::Granted);
        assert_eq!(collector.revision(), recovered_revision);
        assert_eq!(collector.snapshot().total, 0);
        assert!(collector.snapshot().counts.is_empty());
        assert!(collector.snapshot().shortcuts.is_empty());

        let pending = collector.drain_pending();
        assert_eq!(pending.key_counts[&82_800]["A"], 1);
        assert_eq!(pending.shortcut_counts[&82_800]["select_all"], 1);
    }

    #[test]
    fn first_press_after_cross_day_recovery_uses_the_new_hour_bucket() {
        let collector = Collector::new(PermissionStatus::Granted, 0);
        collector.record("A", None, 82_800, 0);
        collector.roll_day(86_400);
        collector.record("B", None, 90_000, 86_400);

        let snapshot = collector.snapshot();
        assert_eq!(snapshot.total, 1);
        assert_eq!(snapshot.counts.get("B"), Some(&1));
        let pending = collector.drain_pending();
        assert_eq!(pending.key_counts[&82_800]["A"], 1);
        assert_eq!(pending.key_counts[&90_000]["B"], 1);
    }
}
