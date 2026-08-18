#!/usr/bin/env node

import {
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const MAX_REPORTS = 50;
const MAX_REPORT_BYTES = 16 * 1024;
const MAX_COUNTER = 1_000_000;
const TOP_LEVEL_KEYS = [
  "activeDays",
  "daysSinceOptIn",
  "permissionOutcome",
  "privacyOmissions",
  "reportViews",
  "retainedAfterDay7",
  "schemaVersion",
];
const VIEW_KEYS = ["allTime", "sevenDays", "thirtyDays", "today"];
const PRIVACY_KEYS = [
  "appContextIncluded",
  "deviceIdentifiersIncluded",
  "eventDatesIncluded",
  "keyStatisticsIncluded",
  "originalTextIncluded",
];
const PERMISSION_OUTCOMES = ["granted", "required", "unsupported"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value, keys) {
  return isPlainObject(value)
    && JSON.stringify(Object.keys(value).sort()) === JSON.stringify(keys);
}

function isCounter(value, maximum = MAX_COUNTER) {
  return Number.isInteger(value) && value >= 0 && value <= maximum;
}

export function validateBetaReport(value) {
  if (!hasExactKeys(value, TOP_LEVEL_KEYS)) return false;
  if (value.schemaVersion !== 1) return false;
  if (!isCounter(value.daysSinceOptIn, 36_500)) return false;
  if (!Number.isInteger(value.activeDays)
    || value.activeDays < 1
    || value.activeDays > value.daysSinceOptIn + 1) return false;
  if (typeof value.retainedAfterDay7 !== "boolean") return false;
  if (value.retainedAfterDay7
    && (value.daysSinceOptIn < 7 || value.activeDays < 2)) return false;
  if (!PERMISSION_OUTCOMES.includes(value.permissionOutcome)) return false;
  if (!hasExactKeys(value.reportViews, VIEW_KEYS)
    || !VIEW_KEYS.every((key) => isCounter(value.reportViews[key]))) return false;
  if (!hasExactKeys(value.privacyOmissions, PRIVACY_KEYS)
    || !PRIVACY_KEYS.every((key) => value.privacyOmissions[key] === false)) return false;
  return true;
}

function ratio(numerator, denominator) {
  return denominator === 0 ? null : Math.round((numerator / denominator) * 1_000) / 1_000;
}

export function summarizeReports(reports, rejectedReports = 0) {
  const permissionOutcomes = { granted: 0, required: 0, unsupported: 0 };
  const reportViewTotals = { today: 0, sevenDays: 0, thirtyDays: 0, allTime: 0 };
  let eligibleForDay7 = 0;
  let retainedAfterDay7 = 0;
  let reportViewers = 0;
  let activeDaysTotal = 0;

  for (const report of reports) {
    permissionOutcomes[report.permissionOutcome] += 1;
    activeDaysTotal += report.activeDays;
    if (report.daysSinceOptIn >= 7) {
      eligibleForDay7 += 1;
      if (report.retainedAfterDay7) retainedAfterDay7 += 1;
    }
    const viewTotal = VIEW_KEYS.reduce((total, key) => total + report.reportViews[key], 0);
    if (viewTotal > 0) reportViewers += 1;
    for (const key of VIEW_KEYS) reportViewTotals[key] += report.reportViews[key];
  }

  return {
    schemaVersion: 1,
    acceptedReports: reports.length,
    rejectedReports,
    permissionOutcomes,
    permissionAuthorizationRate: ratio(permissionOutcomes.granted, reports.length),
    day7Retention: {
      eligibleReports: eligibleForDay7,
      retainedReports: retainedAfterDay7,
      rate: ratio(retainedAfterDay7, eligibleForDay7),
    },
    reportEngagement: {
      viewerReports: reportViewers,
      rate: ratio(reportViewers, reports.length),
      viewTotals: reportViewTotals,
    },
    averageActiveDays: ratio(activeDaysTotal, reports.length),
  };
}

export function summarizeDirectory(directory) {
  const resolvedDirectory = resolve(directory);
  if (!statSync(resolvedDirectory).isDirectory()) {
    throw new Error("input must be a directory");
  }
  const reportFiles = readdirSync(resolvedDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && extname(entry.name).toLowerCase() === ".json")
    .map((entry) => resolve(resolvedDirectory, entry.name))
    .sort();
  if (reportFiles.length > MAX_REPORTS) {
    throw new Error(`input contains more than ${MAX_REPORTS} JSON reports`);
  }

  const accepted = [];
  let rejected = 0;
  for (const path of reportFiles) {
    try {
      if (statSync(path).size > MAX_REPORT_BYTES) throw new Error("report is too large");
      const report = JSON.parse(readFileSync(path, "utf8"));
      if (!validateBetaReport(report)) throw new Error("report schema is invalid");
      accepted.push(report);
    } catch {
      rejected += 1;
    }
  }
  return summarizeReports(accepted, rejected);
}

function usage() {
  return "Usage: npm run beta:summary -- <report-directory> [--output <summary.json>]";
}

function runCli(argumentsList) {
  const [directory, option, outputPath, ...rest] = argumentsList;
  if (!directory || rest.length > 0 || (option && option !== "--output") || (option && !outputPath)) {
    throw new Error(usage());
  }
  const summary = summarizeDirectory(directory);
  const rendered = `${JSON.stringify(summary, null, 2)}\n`;
  if (outputPath) {
    if (extname(outputPath).toLowerCase() !== ".json") {
      throw new Error("summary output path must end in .json");
    }
    writeFileSync(resolve(outputPath), rendered, { encoding: "utf8", flag: "wx" });
  } else {
    process.stdout.write(rendered);
  }
}

const isMain = process.argv[1]
  && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

