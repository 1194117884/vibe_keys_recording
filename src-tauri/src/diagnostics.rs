use crate::collector::PermissionStatus;
use serde::{Deserialize, Serialize};

pub const DIAGNOSTIC_SCHEMA_VERSION: u8 = 1;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum InputPermissionCheck {
    Granted,
    Required,
    Unsupported,
}

impl From<PermissionStatus> for InputPermissionCheck {
    fn from(value: PermissionStatus) -> Self {
        match value {
            PermissionStatus::Granted => Self::Granted,
            PermissionStatus::Required => Self::Required,
            PermissionStatus::Unsupported => Self::Unsupported,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CollectionCheck {
    Running,
    Paused,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum HealthCheck {
    Ok,
    Error,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum OptionalSettingCheck {
    Enabled,
    Disabled,
    Unavailable,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum NotificationPermissionCheck {
    Granted,
    Denied,
    Unavailable,
}

impl NotificationPermissionCheck {
    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "granted" => Ok(Self::Granted),
            "denied" => Ok(Self::Denied),
            "unavailable" => Ok(Self::Unavailable),
            _ => Err("notification permission must be granted, denied, or unavailable".to_owned()),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DiagnosticIssue {
    InputPermissionRequired,
    InputUnsupported,
    DatabaseCheckFailed,
    LaunchAtLoginUnavailable,
    NotificationPermissionDenied,
    NotificationPermissionUnavailable,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DiagnosticChecks {
    pub input_permission: InputPermissionCheck,
    pub collection: CollectionCheck,
    pub database: HealthCheck,
    pub launch_at_login: OptionalSettingCheck,
    pub weekly_notification: OptionalSettingCheck,
    pub notification_permission: NotificationPermissionCheck,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PrivacyOmissions {
    pub content_statistics_included: bool,
    pub original_text_included: bool,
    pub event_timeline_included: bool,
    pub app_context_included: bool,
    pub device_identifiers_included: bool,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DiagnosticReport {
    pub schema_version: u8,
    pub generated_date: String,
    pub app_version: String,
    pub operating_system: String,
    pub architecture: String,
    pub checks: DiagnosticChecks,
    pub issues: Vec<DiagnosticIssue>,
    pub privacy_omissions: PrivacyOmissions,
}

pub struct DiagnosticInputs<'a> {
    pub generated_date: &'a str,
    pub app_version: &'a str,
    pub operating_system: &'a str,
    pub architecture: &'a str,
    pub permission: PermissionStatus,
    pub paused: bool,
    pub database_ok: bool,
    pub launch_at_login: Option<bool>,
    pub weekly_notification_enabled: bool,
    pub notification_permission: NotificationPermissionCheck,
}

impl DiagnosticReport {
    pub fn build(inputs: DiagnosticInputs<'_>) -> Self {
        let input_permission = inputs.permission.into();
        let database = if inputs.database_ok {
            HealthCheck::Ok
        } else {
            HealthCheck::Error
        };
        let launch_at_login = match inputs.launch_at_login {
            Some(true) => OptionalSettingCheck::Enabled,
            Some(false) => OptionalSettingCheck::Disabled,
            None => OptionalSettingCheck::Unavailable,
        };
        let weekly_notification = if inputs.weekly_notification_enabled {
            OptionalSettingCheck::Enabled
        } else {
            OptionalSettingCheck::Disabled
        };
        let mut issues = Vec::new();
        match input_permission {
            InputPermissionCheck::Required => issues.push(DiagnosticIssue::InputPermissionRequired),
            InputPermissionCheck::Unsupported => issues.push(DiagnosticIssue::InputUnsupported),
            InputPermissionCheck::Granted => {}
        }
        if database == HealthCheck::Error {
            issues.push(DiagnosticIssue::DatabaseCheckFailed);
        }
        if launch_at_login == OptionalSettingCheck::Unavailable {
            issues.push(DiagnosticIssue::LaunchAtLoginUnavailable);
        }
        if inputs.weekly_notification_enabled {
            match inputs.notification_permission {
                NotificationPermissionCheck::Denied => {
                    issues.push(DiagnosticIssue::NotificationPermissionDenied)
                }
                NotificationPermissionCheck::Unavailable => {
                    issues.push(DiagnosticIssue::NotificationPermissionUnavailable)
                }
                NotificationPermissionCheck::Granted => {}
            }
        }

        Self {
            schema_version: DIAGNOSTIC_SCHEMA_VERSION,
            generated_date: inputs.generated_date.to_owned(),
            app_version: inputs.app_version.to_owned(),
            operating_system: inputs.operating_system.to_owned(),
            architecture: inputs.architecture.to_owned(),
            checks: DiagnosticChecks {
                input_permission,
                collection: if inputs.paused {
                    CollectionCheck::Paused
                } else {
                    CollectionCheck::Running
                },
                database,
                launch_at_login,
                weekly_notification,
                notification_permission: inputs.notification_permission,
            },
            issues,
            privacy_omissions: PrivacyOmissions::default(),
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.schema_version != DIAGNOSTIC_SCHEMA_VERSION {
            return Err("diagnostic report schema version is unsupported".to_owned());
        }
        if self.generated_date.len() != 10
            || !self
                .generated_date
                .bytes()
                .enumerate()
                .all(|(index, byte)| {
                    matches!(index, 4 | 7) && byte == b'-'
                        || !matches!(index, 4 | 7) && byte.is_ascii_digit()
                })
        {
            return Err("diagnostic report date must use YYYY-MM-DD".to_owned());
        }
        if self.app_version != env!("CARGO_PKG_VERSION")
            || self.operating_system != std::env::consts::OS
            || self.architecture != std::env::consts::ARCH
        {
            return Err("diagnostic report environment does not match this application".to_owned());
        }
        if self.privacy_omissions != PrivacyOmissions::default() {
            return Err("diagnostic report privacy omissions must remain excluded".to_owned());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn inputs() -> DiagnosticInputs<'static> {
        DiagnosticInputs {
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
        }
    }

    #[test]
    fn healthy_report_contains_only_coarse_environment_and_fixed_checks() {
        let report = DiagnosticReport::build(inputs());
        let json = serde_json::to_string_pretty(&report).unwrap();

        assert!(report.issues.is_empty());
        assert!(!json.contains("counts"));
        assert!(!json.contains("shortcuts"));
        assert!(!json.contains("hour_start"));
        assert!(!json.contains("window"));
        assert!(!json.contains("url"));
        assert!(!json.contains("hostname"));
        assert!(!json.contains("filePath"));
        assert!(!json.contains("Space"));
    }

    #[test]
    fn issues_are_fixed_codes_without_error_details() {
        let mut values = inputs();
        values.permission = PermissionStatus::Required;
        values.database_ok = false;
        values.launch_at_login = None;
        values.weekly_notification_enabled = true;
        values.notification_permission = NotificationPermissionCheck::Unavailable;
        let report = DiagnosticReport::build(values);

        assert_eq!(
            report.issues,
            vec![
                DiagnosticIssue::InputPermissionRequired,
                DiagnosticIssue::DatabaseCheckFailed,
                DiagnosticIssue::LaunchAtLoginUnavailable,
                DiagnosticIssue::NotificationPermissionUnavailable,
            ]
        );
    }

    #[test]
    fn strict_schema_rejects_unknown_fields() {
        let report = DiagnosticReport::build(inputs());
        let mut value = serde_json::to_value(report).unwrap();
        value["counts"] = serde_json::json!({ "Space": 42 });

        assert!(serde_json::from_value::<DiagnosticReport>(value).is_err());
    }

    #[test]
    fn validation_rejects_changed_environment_and_privacy_flags() {
        let mut report = DiagnosticReport::build(inputs());
        report.operating_system = "invented".to_owned();
        assert!(report.validate().is_err());

        let mut report = DiagnosticReport::build(inputs());
        report.privacy_omissions.original_text_included = true;
        assert!(report.validate().is_err());
    }
}
