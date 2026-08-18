use serde::{Deserialize, Serialize};

pub const BETA_METRICS_SCHEMA_VERSION: u8 = 1;
const MAX_COUNTER: u32 = 1_000_000;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PermissionOutcome {
    Granted,
    Required,
    Unsupported,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReportViews {
    pub today: u32,
    pub seven_days: u32,
    pub thirty_days: u32,
    pub all_time: u32,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PrivacyOmissions {
    pub key_statistics_included: bool,
    pub original_text_included: bool,
    pub event_dates_included: bool,
    pub app_context_included: bool,
    pub device_identifiers_included: bool,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BetaMetricsReport {
    pub schema_version: u8,
    pub days_since_opt_in: u16,
    pub active_days: u16,
    pub retained_after_day7: bool,
    pub permission_outcome: PermissionOutcome,
    pub report_views: ReportViews,
    pub privacy_omissions: PrivacyOmissions,
}

impl BetaMetricsReport {
    pub fn validate(&self) -> Result<(), String> {
        if self.schema_version != BETA_METRICS_SCHEMA_VERSION {
            return Err("beta metrics schema version is unsupported".to_owned());
        }
        if self.days_since_opt_in > 36_500
            || self.active_days == 0
            || self.active_days > self.days_since_opt_in.saturating_add(1)
        {
            return Err("beta metrics active-day total is invalid".to_owned());
        }
        if self.retained_after_day7 && (self.days_since_opt_in < 7 || self.active_days < 2) {
            return Err("beta metrics retention state is invalid".to_owned());
        }
        if [
            self.report_views.today,
            self.report_views.seven_days,
            self.report_views.thirty_days,
            self.report_views.all_time,
        ]
        .into_iter()
        .any(|count| count > MAX_COUNTER)
        {
            return Err("beta metrics report-view total is invalid".to_owned());
        }
        if self.privacy_omissions != PrivacyOmissions::default() {
            return Err("beta metrics privacy omissions must remain excluded".to_owned());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn report() -> BetaMetricsReport {
        BetaMetricsReport {
            schema_version: BETA_METRICS_SCHEMA_VERSION,
            days_since_opt_in: 9,
            active_days: 3,
            retained_after_day7: true,
            permission_outcome: PermissionOutcome::Granted,
            report_views: ReportViews {
                today: 1,
                seven_days: 2,
                thirty_days: 0,
                all_time: 0,
            },
            privacy_omissions: PrivacyOmissions::default(),
        }
    }

    #[test]
    fn accepts_only_consistent_relative_aggregates() {
        assert!(report().validate().is_ok());

        let mut invalid = report();
        invalid.days_since_opt_in = 2;
        assert!(invalid.validate().is_err());

        let mut invalid = report();
        invalid.active_days = 11;
        assert!(invalid.validate().is_err());
    }

    #[test]
    fn strict_schema_rejects_sensitive_or_unknown_fields() {
        let mut value = serde_json::to_value(report()).unwrap();
        value["keyCounts"] = serde_json::json!({ "Space": 42 });
        assert!(serde_json::from_value::<BetaMetricsReport>(value).is_err());
    }

    #[test]
    fn privacy_flags_cannot_be_enabled() {
        let mut invalid = report();
        invalid.privacy_omissions.event_dates_included = true;
        assert!(invalid.validate().is_err());
    }
}
