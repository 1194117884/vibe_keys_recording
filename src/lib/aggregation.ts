export type KeyCounts = Record<string, number>;

export interface KeySummary {
  total: number;
  busiestKey: string;
  busiestCount: number;
}

export function addKeyPress(counts: KeyCounts, key: string): KeyCounts {
  const normalized = normalizeKey(key);
  return { ...counts, [normalized]: (counts[normalized] ?? 0) + 1 };
}

export function summarize(counts: KeyCounts): KeySummary {
  let total = 0;
  let busiestKey = "—";
  let busiestCount = 0;

  for (const [key, count] of Object.entries(counts)) {
    total += count;
    if (count > busiestCount) {
      busiestKey = key;
      busiestCount = count;
    }
  }

  return { total, busiestKey, busiestCount };
}

export function heatLevel(count: number, maximum: number): number {
  if (count === 0 || maximum === 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / maximum) * 4)));
}

function normalizeKey(key: string): string {
  if (key === " ") return "Space";
  if (key.length === 1) return key.toUpperCase();
  return key;
}
