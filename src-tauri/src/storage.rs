use crate::collector::{KeyCounts, PendingBatch};
use crate::shortcut::is_approved_id;
use rusqlite::{params, Connection};
use serde::Serialize;
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;

const SCHEMA_VERSION: i64 = 2;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoricalStatistics {
    pub counts: KeyCounts,
    pub shortcuts: KeyCounts,
    pub hourly_totals: BTreeMap<i64, u64>,
    pub total: u64,
}

#[derive(Serialize)]
struct ExportRow {
    aggregate_type: &'static str,
    hour_start: i64,
    name: String,
    count: u64,
}

pub struct Storage {
    connection: Mutex<Connection>,
}

impl Storage {
    pub fn open(path: &Path) -> Result<Self, String> {
        let connection = Connection::open(path).map_err(|error| error.to_string())?;
        migrate(&connection).map_err(|error| error.to_string())?;
        Ok(Self {
            connection: Mutex::new(connection),
        })
    }

    #[cfg(test)]
    fn in_memory() -> Self {
        let connection = Connection::open_in_memory().unwrap();
        migrate(&connection).unwrap();
        Self {
            connection: Mutex::new(connection),
        }
    }

    pub fn flush(&self, batch: &PendingBatch) -> Result<(), String> {
        if batch.key_counts.is_empty() && batch.shortcut_counts.is_empty() {
            return Ok(());
        }

        let mut connection = self
            .connection
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let transaction = connection
            .transaction()
            .map_err(|error| error.to_string())?;
        {
            let mut statement = transaction
                .prepare(
                    "INSERT INTO hourly_key_counts (hour_start, key, count)
                     VALUES (?1, ?2, ?3)
                     ON CONFLICT(hour_start, key) DO UPDATE SET count = count + excluded.count",
                )
                .map_err(|error| error.to_string())?;
            for (hour_start, counts) in &batch.key_counts {
                for (key, count) in counts {
                    statement
                        .execute(params![hour_start, key, count])
                        .map_err(|error| error.to_string())?;
                }
            }
        }
        {
            let mut statement = transaction
                .prepare(
                    "INSERT INTO hourly_shortcut_counts (hour_start, shortcut, count)
                     VALUES (?1, ?2, ?3)
                     ON CONFLICT(hour_start, shortcut) DO UPDATE SET count = count + excluded.count",
                )
                .map_err(|error| error.to_string())?;
            for (hour_start, counts) in &batch.shortcut_counts {
                for (shortcut, count) in counts {
                    if !is_approved_id(shortcut) {
                        return Err(format!("shortcut is not approved: {shortcut}"));
                    }
                    statement
                        .execute(params![hour_start, shortcut, count])
                        .map_err(|error| error.to_string())?;
                }
            }
        }
        transaction.commit().map_err(|error| error.to_string())
    }

    pub fn query(&self, since: Option<i64>) -> Result<HistoricalStatistics, String> {
        let connection = self
            .connection
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let mut counts = BTreeMap::new();
        let mut shortcuts = BTreeMap::new();
        let mut hourly_totals = BTreeMap::new();
        let rows = read_rows(&connection, "hourly_key_counts", "key", since)?;
        for row in rows {
            *counts.entry(row.name).or_insert(0) += row.count;
            *hourly_totals.entry(row.hour_start).or_insert(0) += row.count;
        }
        for row in read_rows(&connection, "hourly_shortcut_counts", "shortcut", since)? {
            *shortcuts.entry(row.name).or_insert(0) += row.count;
        }
        let total = counts.values().sum();
        Ok(HistoricalStatistics {
            counts,
            shortcuts,
            hourly_totals,
            total,
        })
    }

    pub fn clear(&self) -> Result<(), String> {
        self.connection
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .execute_batch("DELETE FROM hourly_key_counts; DELETE FROM hourly_shortcut_counts;")
            .map_err(|error| error.to_string())
    }

    pub fn health_check(&self) -> bool {
        self.connection
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .query_row("PRAGMA quick_check(1)", [], |row| row.get::<_, String>(0))
            .is_ok_and(|result| result == "ok")
    }

    pub fn export(&self, format: &str) -> Result<String, String> {
        let connection = self
            .connection
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let mut rows = read_rows(&connection, "hourly_key_counts", "key", None)?;
        rows.extend(read_rows(
            &connection,
            "hourly_shortcut_counts",
            "shortcut",
            None,
        )?);
        match format {
            "json" => {
                let export_rows: Vec<_> = rows
                    .into_iter()
                    .map(|row| ExportRow {
                        aggregate_type: row.aggregate_type,
                        hour_start: row.hour_start,
                        name: row.name,
                        count: row.count,
                    })
                    .collect();
                serde_json::to_string_pretty(&export_rows).map_err(|error| error.to_string())
            }
            "csv" => {
                let mut output = String::from("aggregate_type,hour_start,name,count\n");
                for row in rows {
                    output.push_str(&format!(
                        "{},{},\"{}\",{}\n",
                        row.aggregate_type,
                        row.hour_start,
                        row.name.replace('"', "\"\""),
                        row.count
                    ));
                }
                Ok(output)
            }
            _ => Err("export format must be json or csv".to_owned()),
        }
    }
}

fn migrate(connection: &Connection) -> rusqlite::Result<()> {
    connection.execute_batch(&format!(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         CREATE TABLE IF NOT EXISTS hourly_key_counts (
           hour_start INTEGER NOT NULL,
           key TEXT NOT NULL,
           count INTEGER NOT NULL CHECK(count >= 0),
           PRIMARY KEY (hour_start, key)
         ) WITHOUT ROWID;
         CREATE TABLE IF NOT EXISTS hourly_shortcut_counts (
           hour_start INTEGER NOT NULL,
           shortcut TEXT NOT NULL,
           count INTEGER NOT NULL CHECK(count >= 0),
           PRIMARY KEY (hour_start, shortcut)
         ) WITHOUT ROWID;
         PRAGMA user_version = {SCHEMA_VERSION};"
    ))
}

#[derive(Clone, Debug)]
struct StoredRow {
    aggregate_type: &'static str,
    hour_start: i64,
    name: String,
    count: u64,
}

fn read_rows(
    connection: &Connection,
    table: &'static str,
    name_column: &'static str,
    since: Option<i64>,
) -> Result<Vec<StoredRow>, String> {
    let aggregate_type = if table == "hourly_key_counts" {
        "key"
    } else {
        "shortcut"
    };
    let (sql, parameter) = match since {
        Some(value) => (
            format!("SELECT hour_start, {name_column}, count FROM {table} WHERE hour_start >= ?1 ORDER BY hour_start, {name_column}"),
            value,
        ),
        None => (
            format!("SELECT hour_start, {name_column}, count FROM {table} ORDER BY hour_start, {name_column}"),
            i64::MIN,
        ),
    };
    let mut statement = connection
        .prepare(&sql)
        .map_err(|error| error.to_string())?;
    if since.is_some() {
        statement
            .query_map([parameter], |row| row_from_sql(row, aggregate_type))
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())
    } else {
        statement
            .query_map([], |row| row_from_sql(row, aggregate_type))
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())
    }
}

fn row_from_sql(
    row: &rusqlite::Row<'_>,
    aggregate_type: &'static str,
) -> rusqlite::Result<StoredRow> {
    Ok(StoredRow {
        aggregate_type,
        hour_start: row.get(0)?,
        name: row.get(1)?,
        count: row.get(2)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn batch(hour: i64, key: &str, count: u64) -> PendingBatch {
        PendingBatch {
            key_counts: BTreeMap::from([(hour, BTreeMap::from([(key.to_owned(), count)]))]),
            shortcut_counts: BTreeMap::new(),
        }
    }

    #[test]
    fn migration_creates_only_hourly_aggregate_columns() {
        let storage = Storage::in_memory();
        let connection = storage.connection.lock().unwrap();
        let version: i64 = connection
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        let mut statement = connection
            .prepare("SELECT name FROM pragma_table_info('hourly_key_counts') ORDER BY cid")
            .unwrap();
        let columns: Vec<String> = statement
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();

        assert_eq!(version, SCHEMA_VERSION);
        assert_eq!(columns, ["hour_start", "key", "count"]);
        let shortcut_columns: Vec<String> = connection
            .prepare("SELECT name FROM pragma_table_info('hourly_shortcut_counts') ORDER BY cid")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<rusqlite::Result<_>>()
            .unwrap();
        assert_eq!(shortcut_columns, ["hour_start", "shortcut", "count"]);
    }

    #[test]
    fn flush_is_additive_and_query_respects_range() {
        let storage = Storage::in_memory();
        storage.flush(&batch(3_600, "A", 2)).unwrap();
        storage.flush(&batch(3_600, "A", 3)).unwrap();
        storage.flush(&batch(7_200, "Space", 4)).unwrap();

        let all = storage.query(None).unwrap();
        assert_eq!(all.total, 9);
        assert_eq!(all.counts["A"], 5);
        let recent = storage.query(Some(7_200)).unwrap();
        assert_eq!(recent.counts, BTreeMap::from([("Space".to_owned(), 4)]));
    }

    #[test]
    fn exports_and_clears_aggregates() {
        let storage = Storage::in_memory();
        storage.flush(&batch(3_600, "=", 2)).unwrap();
        assert!(storage.export("json").unwrap().contains("hour_start"));
        assert!(storage.export("csv").unwrap().contains("key,3600,\"=\",2"));
        storage.clear().unwrap();
        assert_eq!(storage.query(None).unwrap().total, 0);
    }

    #[test]
    fn migrates_v1_without_losing_key_counts() {
        let connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE hourly_key_counts (
                   hour_start INTEGER NOT NULL,
                   key TEXT NOT NULL,
                   count INTEGER NOT NULL,
                   PRIMARY KEY (hour_start, key)
                 ) WITHOUT ROWID;
                 INSERT INTO hourly_key_counts VALUES (3600, 'A', 7);
                 PRAGMA user_version = 1;",
            )
            .unwrap();
        migrate(&connection).unwrap();
        let storage = Storage {
            connection: Mutex::new(connection),
        };

        assert_eq!(storage.query(None).unwrap().counts["A"], 7);
        assert_eq!(storage.query(None).unwrap().shortcuts.len(), 0);
    }

    #[test]
    fn stores_only_approved_shortcut_names() {
        let storage = Storage::in_memory();
        let approved = PendingBatch {
            key_counts: BTreeMap::new(),
            shortcut_counts: BTreeMap::from([(3_600, BTreeMap::from([("copy".to_owned(), 3)]))]),
        };
        storage.flush(&approved).unwrap();
        assert_eq!(storage.query(None).unwrap().shortcuts["copy"], 3);

        let rejected = PendingBatch {
            key_counts: BTreeMap::new(),
            shortcut_counts: BTreeMap::from([(
                3_600,
                BTreeMap::from([("secret_combo".to_owned(), 1)]),
            )]),
        };
        assert!(storage.flush(&rejected).is_err());
        assert!(!storage
            .query(None)
            .unwrap()
            .shortcuts
            .contains_key("secret_combo"));
    }
}
