import { describe, expect, it } from "vitest";
import { addKeyPress, heatLevel, summarize } from "./aggregation";

describe("keyboard aggregation", () => {
  it("normalizes printable keys without retaining their order", () => {
    const counts = addKeyPress(addKeyPress({}, "a"), " ");
    expect(counts).toEqual({ A: 1, Space: 1 });
  });

  it("summarizes totals and the busiest key", () => {
    expect(summarize({ A: 2, Space: 5 })).toEqual({
      total: 7,
      busiestKey: "Space",
      busiestCount: 5,
    });
  });

  it("maps counts into a bounded heat level", () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(5, 10)).toBe(2);
    expect(heatLevel(10, 10)).toBe(4);
  });
});
