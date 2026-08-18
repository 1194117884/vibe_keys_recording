import { describe, expect, it } from "vitest";
import { analyzeInsights } from "./insights";

describe("keyboard insights", () => {
  it("produces stable, explainable loads for a fixed sample", () => {
    const result = analyzeInsights({ A: 10, J: 20, Space: 5, Backspace: 2 });

    expect(result.mappedPresses).toBe(37);
    expect(result.leftShare).toBeCloseTo(10 / 32);
    expect(result.rightShare).toBeCloseTo(22 / 32);
    expect(result.dominantHand).toBe("right");
    expect(result.busiestFinger).toMatchObject({ id: "right-index", load: 18 });
    expect(result.sleepyKey).toEqual({ key: "Esc", count: 0 });
  });

  it("returns a friendly empty state", () => {
    const result = analyzeInsights({});

    expect(result.dominantHand).toBe("none");
    expect(result.busiestFinger).toBeNull();
    expect(result.sleepyKey).toBeNull();
    expect(result.headline).toBe("地鼠们还没上班");
  });

  it("handles one-handed input", () => {
    const result = analyzeInsights({ A: 50, Q: 25 });

    expect(result.leftShare).toBe(1);
    expect(result.rightShare).toBe(0);
    expect(result.dominantHand).toBe("left");
  });

  it("ignores unknown keys instead of inventing a hand assignment", () => {
    const result = analyzeInsights({ MysteryKey: 100, A: 10 });

    expect(result.mappedPresses).toBe(10);
    expect(result.leftShare).toBe(1);
    expect(result.busiestFinger?.id).toBe("left-pinky");
  });

  it("splits side-ambiguous modifiers evenly", () => {
    const result = analyzeInsights({ Shift: 20 });

    expect(result.leftShare).toBe(0.5);
    expect(result.rightShare).toBe(0.5);
    expect(result.dominantHand).toBe("balanced");
  });

  it("assigns international physical keys without interpreting their characters", () => {
    const result = analyzeInsights({ IntlKey: 10, IntlYen: 5, IntlRo: 5, Kana: 4 });

    expect(result.mappedPresses).toBe(24);
    expect(result.leftShare).toBe(0.5);
    expect(result.rightShare).toBe(0.5);
    expect(result.fingerLoads.find((finger) => finger.id === "thumbs")?.load).toBeGreaterThan(0);
  });
});
