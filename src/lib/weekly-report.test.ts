import { describe, expect, it } from "vitest";
import { buildWeeklyNotification, shouldSendWeeklyReport, weeklyPeriodId } from "./weekly-report";

describe("weekly report schedule", () => {
  it("waits until Monday at 09:00 and sends at most once in the local week", () => {
    const before = new Date(2026, 7, 17, 8, 59, 59);
    const due = new Date(2026, 7, 17, 9, 0, 0);
    expect(shouldSendWeeklyReport(true, null, before)).toBe(false);
    expect(shouldSendWeeklyReport(true, null, due)).toBe(true);
    expect(shouldSendWeeklyReport(true, "2026-08-17", new Date(2026, 7, 23, 22))).toBe(false);
  });

  it("catches up after Monday and respects the disabled preference", () => {
    const thursday = new Date(2026, 7, 20, 13);
    expect(shouldSendWeeklyReport(true, null, thursday)).toBe(true);
    expect(shouldSendWeeklyReport(false, null, thursday)).toBe(false);
  });

  it("uses the Monday date as a stable period id across a year boundary", () => {
    expect(weeklyPeriodId(new Date(2027, 0, 1, 12))).toBe("2026-12-28");
    expect(weeklyPeriodId(new Date(2027, 0, 3, 23))).toBe("2026-12-28");
    expect(weeklyPeriodId(new Date(2027, 0, 4, 9))).toBe("2027-01-04");
  });
});

describe("weekly report notification copy", () => {
  it("summarizes only aggregate counts", () => {
    expect(buildWeeklyNotification({ Space: 30, A: 12 })).toEqual({
      title: "Moleboard 周报出洞了",
      body: "最近 7 天命中 42 次，鼠王 Space 出没 30 次。",
    });
  });

  it("does not send an empty report", () => {
    expect(buildWeeklyNotification({})).toBeNull();
  });
});
