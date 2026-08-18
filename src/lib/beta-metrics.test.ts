import { describe, expect, it } from "vitest";
import {
  buildBetaMetricsReport,
  createBetaMetricsState,
  parseBetaMetricsState,
  recordActiveDay,
  recordReportView,
} from "./beta-metrics";

describe("opt-in beta metrics", () => {
  it("starts with one coarse active day and no report views", () => {
    expect(createBetaMetricsState(new Date(2026, 7, 17, 23, 59))).toMatchObject({
      joinedDate: "2026-08-17",
      lastActiveDate: "2026-08-17",
      activeDays: 1,
      retainedAfterDay7: false,
      reportViews: { today: 0, sevenDays: 0, thirtyDays: 0, allTime: 0 },
    });
  });

  it("deduplicates days and marks retention only after day seven", () => {
    const initial = createBetaMetricsState(new Date(2026, 7, 1));
    const sameDay = recordActiveDay(initial, new Date(2026, 7, 1, 22));
    const daySix = recordActiveDay(sameDay, new Date(2026, 7, 7));
    const daySeven = recordActiveDay(daySix, new Date(2026, 7, 8));

    expect(sameDay).toBe(initial);
    expect(daySix).toMatchObject({ activeDays: 2, retainedAfterDay7: false });
    expect(daySeven).toMatchObject({ activeDays: 3, retainedAfterDay7: true });
  });

  it("counts only fixed report ranges and caps counters", () => {
    let state = createBetaMetricsState(new Date(2026, 7, 17));
    state = recordReportView(state, "7d");
    state = recordReportView(state, "all");
    state.reportViews.today = 1_000_000;

    expect(recordReportView(state, "today").reportViews).toEqual({
      today: 1_000_000,
      sevenDays: 1,
      thirtyDays: 0,
      allTime: 1,
    });
  });

  it("rejects corrupted or impossible persisted state", () => {
    expect(parseBetaMetricsState("not json")).toBeNull();
    expect(parseBetaMetricsState(JSON.stringify({
      ...createBetaMetricsState(new Date(2026, 7, 17)),
      lastActiveDate: "2026-02-30",
    }))).toBeNull();
  });

  it("exports only relative aggregates and fixed privacy omissions", () => {
    const state = recordActiveDay(createBetaMetricsState(new Date(2026, 7, 1)), new Date(2026, 7, 8));
    const report = buildBetaMetricsReport(state, "granted", new Date(2026, 7, 10));
    const json = JSON.stringify(report);

    expect(report).toMatchObject({ daysSinceOptIn: 9, activeDays: 2, retainedAfterDay7: true });
    expect(json).not.toContain("2026-08");
    expect(json).not.toContain("counts");
    expect(report).not.toHaveProperty("deviceId");
  });
});
