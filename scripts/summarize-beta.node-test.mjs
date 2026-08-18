import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import {
  summarizeDirectory,
  validateBetaReport,
} from "./summarize-beta.mjs";

function report(overrides = {}) {
  return {
    schemaVersion: 1,
    daysSinceOptIn: 9,
    activeDays: 3,
    retainedAfterDay7: true,
    permissionOutcome: "granted",
    reportViews: { today: 1, sevenDays: 2, thirtyDays: 0, allTime: 0 },
    privacyOmissions: {
      keyStatisticsIncluded: false,
      originalTextIncluded: false,
      eventDatesIncluded: false,
      appContextIncluded: false,
      deviceIdentifiersIncluded: false,
    },
    ...overrides,
  };
}

test("accepts the exact privacy-safe report schema", () => {
  assert.equal(validateBetaReport(report()), true);
  assert.equal(validateBetaReport(report({ daysSinceOptIn: 2, retainedAfterDay7: true })), false);
  assert.equal(validateBetaReport({ ...report(), keyCounts: { Space: 42 } }), false);
  assert.equal(validateBetaReport(report({
    privacyOmissions: {
      ...report().privacyOmissions,
      originalTextIncluded: true,
    },
  })), false);
});

test("summarizes only cohort-level metrics and counts rejected reports", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "moleboard-beta-summary-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const reports = [
    report(),
    report({
      daysSinceOptIn: 8,
      activeDays: 1,
      retainedAfterDay7: false,
      permissionOutcome: "required",
      reportViews: { today: 0, sevenDays: 0, thirtyDays: 1, allTime: 0 },
    }),
    report({
      daysSinceOptIn: 2,
      activeDays: 1,
      retainedAfterDay7: false,
      permissionOutcome: "granted",
      reportViews: { today: 0, sevenDays: 0, thirtyDays: 0, allTime: 0 },
    }),
  ];
  reports.forEach((value, index) => {
    writeFileSync(join(directory, `participant-${index}.json`), JSON.stringify(value));
  });
  writeFileSync(join(directory, "rejected.json"), JSON.stringify({ ...report(), email: "private@example.com" }));

  const summary = summarizeDirectory(directory);
  assert.deepEqual(summary, {
    schemaVersion: 1,
    acceptedReports: 3,
    rejectedReports: 1,
    permissionOutcomes: { granted: 2, required: 1, unsupported: 0 },
    permissionAuthorizationRate: 0.667,
    day7Retention: { eligibleReports: 2, retainedReports: 1, rate: 0.5 },
    reportEngagement: {
      viewerReports: 2,
      rate: 0.667,
      viewTotals: { today: 1, sevenDays: 2, thirtyDays: 1, allTime: 0 },
    },
    averageActiveDays: 1.667,
  });
  const serialized = JSON.stringify(summary);
  assert.equal(serialized.includes("participant-"), false);
  assert.equal(serialized.includes("private@example.com"), false);
  assert.equal(serialized.includes("Space"), false);
});

test("returns null rates when no reports are accepted", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "moleboard-empty-summary-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const summary = summarizeDirectory(directory);
  assert.equal(summary.acceptedReports, 0);
  assert.equal(summary.permissionAuthorizationRate, null);
  assert.equal(summary.day7Retention.rate, null);
  assert.equal(summary.reportEngagement.rate, null);
  assert.equal(summary.averageActiveDays, null);
});
