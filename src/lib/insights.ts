import type { KeyCounts } from "./aggregation";
import { KEYBOARD_KEYS } from "./keyboard";

export type FingerId =
  | "left-pinky"
  | "left-ring"
  | "left-middle"
  | "left-index"
  | "thumbs"
  | "right-index"
  | "right-middle"
  | "right-ring"
  | "right-pinky";

interface FingerPart {
  finger: FingerId;
  share: number;
}

interface KeyProfile {
  parts: FingerPart[];
  reach: number;
}

export interface FingerLoad {
  id: FingerId;
  label: string;
  load: number;
}

export interface KeyboardInsights {
  mappedPresses: number;
  leftShare: number;
  rightShare: number;
  dominantHand: "left" | "right" | "balanced" | "none";
  busiestFinger: FingerLoad | null;
  sleepyKey: { key: string; count: number } | null;
  backspaceRatio: number;
  headline: string;
  detail: string;
  fingerLoads: FingerLoad[];
}

const FINGER_LABELS: Record<FingerId, string> = {
  "left-pinky": "左小指",
  "left-ring": "左无名指",
  "left-middle": "左中指",
  "left-index": "左食指",
  thumbs: "双拇指",
  "right-index": "右食指",
  "right-middle": "右中指",
  "right-ring": "右无名指",
  "right-pinky": "右小指",
};

const FINGER_WEIGHTS: Record<FingerId, number> = {
  "left-pinky": 1.35,
  "left-ring": 1.2,
  "left-middle": 1,
  "left-index": 0.9,
  thumbs: 0.85,
  "right-index": 0.9,
  "right-middle": 1,
  "right-ring": 1.2,
  "right-pinky": 1.35,
};

const LEFT_FINGERS = new Set<FingerId>(["left-pinky", "left-ring", "left-middle", "left-index"]);
const RIGHT_FINGERS = new Set<FingerId>(["right-index", "right-middle", "right-ring", "right-pinky"]);

const profiles = new Map<string, KeyProfile>();

function mapKeys(keys: readonly string[], finger: FingerId, reach = 1) {
  for (const key of keys) profiles.set(key, { parts: [{ finger, share: 1 }], reach });
}

mapKeys(["A"], "left-pinky");
mapKeys(["Q", "Z", "IntlKey"], "left-pinky", 1.08);
mapKeys(["1", "`", "Esc", "Tab", "CapsLock"], "left-pinky", 1.2);
mapKeys(["S"], "left-ring");
mapKeys(["W", "X"], "left-ring", 1.08);
mapKeys(["2"], "left-ring", 1.2);
mapKeys(["D"], "left-middle");
mapKeys(["E", "C"], "left-middle", 1.08);
mapKeys(["3"], "left-middle", 1.2);
mapKeys(["F"], "left-index");
mapKeys(["R", "T", "G", "V", "B"], "left-index", 1.08);
mapKeys(["4", "5"], "left-index", 1.2);

mapKeys(["H", "J"], "right-index");
mapKeys(["Y", "U", "N", "M"], "right-index", 1.08);
mapKeys(["6", "7"], "right-index", 1.2);
mapKeys(["K"], "right-middle");
mapKeys(["I", ","], "right-middle", 1.08);
mapKeys(["8"], "right-middle", 1.2);
mapKeys(["L"], "right-ring");
mapKeys(["O", "."], "right-ring", 1.08);
mapKeys(["9"], "right-ring", 1.2);
mapKeys([";"], "right-pinky");
mapKeys(["P", "[", "]", "'", "/", "IntlRo"], "right-pinky", 1.08);
mapKeys(["0", "-", "=", "\\", "IntlYen", "Backspace", "Enter", "←", "↑", "↓", "→"], "right-pinky", 1.2);

profiles.set("Space", { parts: [{ finger: "thumbs", share: 1 }], reach: 1 });
profiles.set("Shift", {
  parts: [{ finger: "left-pinky", share: 0.5 }, { finger: "right-pinky", share: 0.5 }],
  reach: 1.12,
});
profiles.set("Control", {
  parts: [{ finger: "left-pinky", share: 0.5 }, { finger: "right-pinky", share: 0.5 }],
  reach: 1.2,
});
for (const key of ["Alt", "Meta", "Eisu", "Kana", "Convert", "NonConvert"]) {
  profiles.set(key, { parts: [{ finger: "thumbs", share: 1 }], reach: 1.08 });
}

export function analyzeInsights(counts: KeyCounts): KeyboardInsights {
  const rawLoads = new Map<FingerId, number>();
  let mappedPresses = 0;
  let leftPresses = 0;
  let rightPresses = 0;

  for (const [key, count] of Object.entries(counts)) {
    const profile = profiles.get(key);
    if (!profile || count <= 0 || !Number.isFinite(count)) continue;
    mappedPresses += count;

    for (const part of profile.parts) {
      const presses = count * part.share;
      const load = presses * profile.reach * FINGER_WEIGHTS[part.finger];
      rawLoads.set(part.finger, (rawLoads.get(part.finger) ?? 0) + load);
      if (LEFT_FINGERS.has(part.finger)) leftPresses += presses;
      if (RIGHT_FINGERS.has(part.finger)) rightPresses += presses;
    }
  }

  const handPresses = leftPresses + rightPresses;
  const leftShare = handPresses === 0 ? 0 : leftPresses / handPresses;
  const rightShare = handPresses === 0 ? 0 : rightPresses / handPresses;
  const fingerLoads = (Object.keys(FINGER_LABELS) as FingerId[])
    .map((id) => ({ id, label: FINGER_LABELS[id], load: round(rawLoads.get(id) ?? 0) }));
  const busiestFinger = mappedPresses === 0
    ? null
    : fingerLoads.reduce((busiest, item) => item.load > busiest.load ? item : busiest);
  const sleepyKey = mappedPresses === 0 ? null : KEYBOARD_KEYS.reduce(
    (sleepiest, key) => (counts[key] ?? 0) < sleepiest.count ? { key, count: counts[key] ?? 0 } : sleepiest,
    { key: KEYBOARD_KEYS[0], count: counts[KEYBOARD_KEYS[0]] ?? 0 },
  );
  const dominantHand = handPresses === 0
    ? "none"
    : leftShare >= 0.6
      ? "left"
      : rightShare >= 0.6
        ? "right"
        : "balanced";
  const backspaceRatio = mappedPresses === 0 ? 0 : (counts.Backspace ?? 0) / mappedPresses;
  const { headline, detail } = reportCopy(mappedPresses, dominantHand, backspaceRatio, busiestFinger);

  return {
    mappedPresses,
    leftShare,
    rightShare,
    dominantHand,
    busiestFinger,
    sleepyKey,
    backspaceRatio,
    headline,
    detail,
    fingerLoads,
  };
}

function reportCopy(
  mappedPresses: number,
  dominantHand: KeyboardInsights["dominantHand"],
  backspaceRatio: number,
  busiestFinger: FingerLoad | null,
) {
  if (mappedPresses === 0) {
    return { headline: "地鼠们还没上班", detail: "敲几个键，第一份键报就会从洞里冒出来。" };
  }
  if (backspaceRatio >= 0.15) {
    return { headline: "Backspace 今天反复返工", detail: `删改占了 ${formatPercent(backspaceRatio)}，${busiestFinger?.label ?? "手指们"}依然最忙。` };
  }
  if (dominantHand === "left" || dominantHand === "right") {
    const hand = dominantHand === "left" ? "左手" : "右手";
    return { headline: `${hand}承包了大部分工作`, detail: `${busiestFinger?.label ?? "手指们"}拿下本期劳模，记得偶尔松松手。` };
  }
  return { headline: "左右手今天配合默契", detail: `${busiestFinger?.label ?? "手指们"}是本期最忙手指。` };
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
