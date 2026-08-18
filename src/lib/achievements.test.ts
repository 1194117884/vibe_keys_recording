import { describe, expect, it } from "vitest";
import { analyzeAchievements, analyzeStreak } from "./achievements";

function localHour(year: number, month: number, day: number, hour = 12): number {
  return Math.floor(new Date(year, month - 1, day, hour).getTime() / 1_000);
}

describe("mole achievements", () => {
  it("defines ten locked achievements for empty aggregates", () => {
    const result = analyzeAchievements({}, {}, {}, new Date(2026, 7, 17, 12));
    expect(result.achievements).toHaveLength(10);
    expect(result.unlockedCount).toBe(0);
    expect(result.streak).toEqual({ current: 0, best: 0, activeDays: 0 });
  });

  it("unlocks deterministic count, key, alphabet, and shortcut thresholds", () => {
    const letters = Object.fromEntries("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((key) => [key, 1]));
    const result = analyzeAchievements(
      { ...letters, Space: 500, Backspace: 250, Enter: 9_224 },
      { copy: 60, paste: 40 },
      {},
    );
    const unlocked = result.achievements.filter((item) => item.unlocked).map((item) => item.id);
    expect(unlocked).toEqual([
      "first-bonk",
      "hundred-hits",
      "thousand-hits",
      "ten-thousand-hits",
      "space-launcher",
      "backspace-patrol",
      "alphabet-scout",
      "shortcut-squad",
    ]);
  });

  it("ignores invalid and negative aggregate values", () => {
    const result = analyzeAchievements({ A: Number.NaN, B: -3 }, { copy: Infinity }, {});
    expect(result.unlockedCount).toBe(0);
  });
});

describe("activity streaks", () => {
  const now = new Date(2026, 7, 17, 9);

  it("continues through yesterday before today's first input", () => {
    const streak = analyzeStreak({
      [localHour(2026, 8, 14)]: 10,
      [localHour(2026, 8, 15)]: 10,
      [localHour(2026, 8, 16)]: 10,
    }, now);
    expect(streak).toEqual({ current: 3, best: 3, activeDays: 3 });
  });

  it("counts multiple hours once, crosses months, and preserves the best run after a gap", () => {
    const streak = analyzeStreak({
      [localHour(2026, 7, 30, 8)]: 4,
      [localHour(2026, 7, 30, 15)]: 5,
      [localHour(2026, 7, 31)]: 3,
      [localHour(2026, 8, 1)]: 2,
      [localHour(2026, 8, 16)]: 1,
      [localHour(2026, 8, 17)]: 1,
    }, now);
    expect(streak).toEqual({ current: 2, best: 3, activeDays: 5 });
  });

  it("ignores future, zero, and malformed buckets", () => {
    const streak = analyzeStreak({
      [localHour(2026, 8, 16)]: 2,
      [localHour(2026, 8, 17)]: 0,
      [localHour(2026, 8, 18)]: 9,
      nope: 12,
    }, now);
    expect(streak).toEqual({ current: 1, best: 1, activeDays: 1 });
  });
});
