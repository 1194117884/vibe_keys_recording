import type { KeyCounts } from "./aggregation";

export const ONBOARDING_STORAGE_KEY = "moleboard.onboarding-complete";
export const COLLECTION_CONSENT_STORAGE_KEY = "moleboard.collection-consent";
export type ExportFormat = "json" | "csv";

export function onboardingComplete(storedValue: string | null): boolean {
  return storedValue === "true";
}

export function collectionConsent(storedValue: string | null): boolean {
  return storedValue === "true";
}

export function buildBrowserExport(
  counts: KeyCounts,
  shortcuts: KeyCounts,
  format: ExportFormat,
): string {
  const rows = [
    ...Object.entries(counts).map(([name, count]) => ({ aggregate_type: "key", name, count })),
    ...Object.entries(shortcuts).map(([name, count]) => ({ aggregate_type: "shortcut", name, count })),
  ];
  if (format === "json") return JSON.stringify(rows, null, 2);
  return `aggregate_type,name,count\n${rows.map((row) => `${row.aggregate_type},"${row.name.replaceAll('"', '""')}",${row.count}`).join("\n")}`;
}
