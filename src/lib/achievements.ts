import type { KeyCounts } from "./aggregation";

export interface StreakSummary {
  current: number;
  best: number;
  activeDays: number;
}

export interface MoleAchievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  current: number;
  target: number;
  progressLabel: string;
  unlocked: boolean;
}

export interface AchievementSummary {
  achievements: MoleAchievement[];
  unlockedCount: number;
  streak: StreakSummary;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export function analyzeAchievements(
  counts: KeyCounts,
  shortcuts: KeyCounts,
  hourlyTotals: Record<string, number>,
  now = new Date(),
): AchievementSummary {
  const total = sumCounts(counts);
  const shortcutTotal = sumCounts(shortcuts);
  const exploredLetters = LETTERS.filter((key) => positiveCount(counts[key]) > 0).length;
  const streak = analyzeStreak(hourlyTotals, now);
  const achievements = [
    achievement("first-bonk", "第一拍", "完成第一次键盘拍地鼠", "·", total, 1, "次命中"),
    achievement("hundred-hits", "百发百中", "累计命中 100 次", "100", total, 100, "次命中"),
    achievement("thousand-hits", "千锤百炼", "累计命中 1,000 次", "1K", total, 1_000, "次命中"),
    achievement("ten-thousand-hits", "万鼠归仓", "累计命中 10,000 次", "10K", total, 10_000, "次命中"),
    achievement("space-launcher", "空格跳板", "Space 出没 500 次", "␣", positiveCount(counts.Space), 500, "次 Space"),
    achievement("backspace-patrol", "返工巡逻队", "Backspace 出没 250 次", "⌫", positiveCount(counts.Backspace), 250, "次 Backspace"),
    achievement("alphabet-scout", "字母侦察队", "让 26 只字母地鼠都出没", "AZ", exploredLetters, 26, "只字母地鼠"),
    achievement("shortcut-squad", "搭档集合哨", "白名单快捷键累计 100 次", "⌘", shortcutTotal, 100, "次快捷键"),
    achievement("three-day-streak", "三日不冬眠", "连续 3 个活跃日", "3D", streak.best, 3, "天最佳连续"),
    achievement("seven-day-streak", "七日穴居者", "连续 7 个活跃日", "7D", streak.best, 7, "天最佳连续"),
  ];

  return {
    achievements,
    unlockedCount: achievements.filter((item) => item.unlocked).length,
    streak,
  };
}

export function analyzeStreak(hourlyTotals: Record<string, number>, now = new Date()): StreakSummary {
  const today = dayOrdinal(now);
  const activeDays = new Set<number>();

  for (const [hourStart, total] of Object.entries(hourlyTotals)) {
    const timestamp = Number(hourStart);
    if (!Number.isFinite(timestamp) || positiveCount(total) === 0) continue;
    const date = new Date(timestamp * 1_000);
    if (Number.isNaN(date.getTime())) continue;
    const day = dayOrdinal(date);
    if (day <= today) activeDays.add(day);
  }

  const days = [...activeDays].sort((left, right) => left - right);
  let best = 0;
  let run = 0;
  let previous: number | undefined;
  for (const day of days) {
    run = previous !== undefined && day === previous + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }

  const currentEnd = activeDays.has(today) ? today : today - 1;
  let current = 0;
  for (let day = currentEnd; activeDays.has(day); day -= 1) current += 1;

  return { current, best, activeDays: activeDays.size };
}

function achievement(
  id: string,
  name: string,
  description: string,
  icon: string,
  current: number,
  target: number,
  unit: string,
): MoleAchievement {
  const boundedCurrent = Math.min(Math.floor(positiveCount(current)), target);
  return {
    id,
    name,
    description,
    icon,
    current: boundedCurrent,
    target,
    progressLabel: `${boundedCurrent.toLocaleString()} / ${target.toLocaleString()} ${unit}`,
    unlocked: boundedCurrent >= target,
  };
}

function sumCounts(counts: KeyCounts): number {
  return Object.values(counts).reduce((total, count) => total + positiveCount(count), 0);
}

function positiveCount(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

function dayOrdinal(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}
