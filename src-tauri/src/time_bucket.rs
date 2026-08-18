use chrono::{DateTime, Days, Local, Timelike};

#[derive(Clone, Copy)]
pub struct TimeBucket {
    pub hour_start: i64,
    pub day_start: i64,
}

pub fn now() -> TimeBucket {
    from_datetime(Local::now())
}

pub fn start_days_ago(days: u64) -> i64 {
    let date = Local::now()
        .date_naive()
        .checked_sub_days(Days::new(days))
        .expect("valid local date range");
    date.and_hms_opt(0, 0, 0)
        .expect("midnight is valid")
        .and_local_timezone(Local)
        .earliest()
        .expect("local day has a start")
        .timestamp()
}

fn from_datetime(now: DateTime<Local>) -> TimeBucket {
    let hour_start = now
        .with_minute(0)
        .and_then(|time| time.with_second(0))
        .and_then(|time| time.with_nanosecond(0))
        .expect("valid hour boundary")
        .timestamp();
    let day_start = now
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .expect("midnight is valid")
        .and_local_timezone(Local)
        .earliest()
        .expect("local day has a start")
        .timestamp();
    TimeBucket {
        hour_start,
        day_start,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn truncates_to_local_hour_and_day() {
        let instant = Local.with_ymd_and_hms(2026, 8, 16, 14, 37, 52).unwrap();
        let bucket = from_datetime(instant);
        assert_eq!(bucket.hour_start % 60, 0);
        assert!(bucket.hour_start >= bucket.day_start);
    }
}
