export const BETA_METRICS_ENABLED_KEY = "moleboard.beta-metrics-enabled";
export const BETA_METRICS_STATE_KEY = "moleboard.beta-metrics-state";

export type BetaMetricRange = "today" | "7d" | "30d" | "all";
export type BetaPermissionOutcome = "granted" | "required" | "unsupported";

export interface BetaMetricViews {
  today: number;
  sevenDays: number;
  thirtyDays: number;
  allTime: number;
}

export interface BetaMetricsState {
  schemaVersion: 1;
  joinedDate: string;
  lastActiveDate: string;
  activeDays: number;
  retainedAfterDay7: boolean;
  reportViews: BetaMetricViews;
}

export interface BetaMetricsReport {
  schemaVersion: 1;
  daysSinceOptIn: number;
  activeDays: number;
  retainedAfterDay7: boolean;
  permissionOutcome: BetaPermissionOutcome;
  reportViews: BetaMetricViews;
  privacyOmissions: {
    keyStatisticsIncluded: false;
    originalTextIncluded: false;
    eventDatesIncluded: false;
    appContextIncluded: false;
    deviceIdentifiersIncluded: false;
  };
}

const MAX_COUNTER = 1_000_000;
const MAX_ACTIVE_DAYS = 36_501;

export function createBetaMetricsState(now: Date): BetaMetricsState {
  const date = localDateId(now);
  return {
    schemaVersion: 1,
    joinedDate: date,
    lastActiveDate: date,
    activeDays: 1,
    retainedAfterDay7: false,
    reportViews: emptyViews(),
  };
}

export function parseBetaMetricsState(raw: string | null): BetaMetricsState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<BetaMetricsState>;
    if (
      value.schemaVersion !== 1
      || !validDateId(value.joinedDate)
      || !validDateId(value.lastActiveDate)
      || dateNumber(value.lastActiveDate) < dateNumber(value.joinedDate)
      || !validCounter(value.activeDays, 1)
      || Number(value.activeDays) > Math.min(
        MAX_ACTIVE_DAYS,
        differenceInDays(value.joinedDate, value.lastActiveDate) + 1,
      )
      || typeof value.retainedAfterDay7 !== "boolean"
      || !validViews(value.reportViews)
    ) return null;
    return value as BetaMetricsState;
  } catch {
    return null;
  }
}

export function recordActiveDay(state: BetaMetricsState, now: Date): BetaMetricsState {
  const currentDate = localDateId(now);
  if (dateNumber(currentDate) <= dateNumber(state.lastActiveDate)) return state;
  const daysSinceJoining = differenceInDays(state.joinedDate, currentDate);
  return {
    ...state,
    lastActiveDate: currentDate,
    activeDays: Math.min(MAX_ACTIVE_DAYS, state.activeDays + 1),
    retainedAfterDay7: state.retainedAfterDay7 || daysSinceJoining >= 7,
  };
}

export function recordReportView(state: BetaMetricsState, range: BetaMetricRange): BetaMetricsState {
  const field: Record<BetaMetricRange, keyof BetaMetricViews> = {
    today: "today",
    "7d": "sevenDays",
    "30d": "thirtyDays",
    all: "allTime",
  };
  const key = field[range];
  return {
    ...state,
    reportViews: { ...state.reportViews, [key]: increment(state.reportViews[key]) },
  };
}

export function buildBetaMetricsReport(
  state: BetaMetricsState,
  permissionOutcome: BetaPermissionOutcome,
  now: Date,
): BetaMetricsReport {
  return {
    schemaVersion: 1,
    daysSinceOptIn: Math.max(0, Math.min(36_500, differenceInDays(state.joinedDate, localDateId(now)))),
    activeDays: state.activeDays,
    retainedAfterDay7: state.retainedAfterDay7,
    permissionOutcome,
    reportViews: { ...state.reportViews },
    privacyOmissions: {
      keyStatisticsIncluded: false,
      originalTextIncluded: false,
      eventDatesIncluded: false,
      appContextIncluded: false,
      deviceIdentifiersIncluded: false,
    },
  };
}

function emptyViews(): BetaMetricViews {
  return { today: 0, sevenDays: 0, thirtyDays: 0, allTime: 0 };
}

function increment(value: number): number {
  return Math.min(MAX_COUNTER, value + 1);
}

function validCounter(value: unknown, minimum = 0): value is number {
  return Number.isInteger(value) && Number(value) >= minimum && Number(value) <= MAX_COUNTER;
}

function validViews(value: unknown): value is BetaMetricViews {
  if (!value || typeof value !== "object") return false;
  const views = value as Partial<BetaMetricViews>;
  return validCounter(views.today)
    && validCounter(views.sevenDays)
    && validCounter(views.thirtyDays)
    && validCounter(views.allTime);
}

function localDateId(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function validDateId(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

function dateNumber(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function differenceInDays(start: string, end: string): number {
  return Math.floor((dateNumber(end) - dateNumber(start)) / 86_400_000);
}
