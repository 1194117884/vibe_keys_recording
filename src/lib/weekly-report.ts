import { summarize, type KeyCounts } from "./aggregation";

export const WEEKLY_NOTIFICATION_ENABLED_KEY = "moleboard.weekly-notification-enabled";
export const WEEKLY_NOTIFICATION_LAST_SENT_KEY = "moleboard.weekly-notification-last-sent";
export interface WeeklyNotificationCopy {
  title: string;
  body: string;
}

export function weeklyPeriodId(now: Date): string {
  const monday = mondayAtNine(now);
  return `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}`;
}

export function shouldSendWeeklyReport(
  enabled: boolean,
  lastSentPeriod: string | null,
  now: Date,
): boolean {
  if (!enabled || now.getTime() < mondayAtNine(now).getTime()) return false;
  return lastSentPeriod !== weeklyPeriodId(now);
}

export function buildWeeklyNotification(counts: KeyCounts): WeeklyNotificationCopy | null {
  const summary = summarize(counts);
  if (summary.total === 0) return null;
  return {
    title: "Moleboard 周报出洞了",
    body: `最近 7 天命中 ${summary.total.toLocaleString()} 次，鼠王 ${summary.busiestKey} 出没 ${summary.busiestCount.toLocaleString()} 次。`,
  };
}

function mondayAtNine(now: Date): Date {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  const daysSinceMonday = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - daysSinceMonday);
  return monday;
}

function pad(value: number): string {
  return value.toString().padStart(2, "0");
}
