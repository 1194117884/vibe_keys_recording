import { describe, expect, it } from "vitest";
import { summarize } from "./aggregation";
import { analyzeInsights } from "./insights";
import { buildShareCardModel } from "./share-card";

const counts = { A: 40, J: 30, Space: 10 };
const summary = summarize(counts);
const insights = analyzeInsights(counts);

describe("share card privacy", () => {
  it("hides absolute counts by default", () => {
    const card = buildShareCardModel("今天", summary, insights);

    expect(card.totalLine).toBeUndefined();
    expect(card.kingLine).toBeUndefined();
    expect(JSON.stringify(card)).not.toContain("80");
    expect(card.handBalance).toContain("左手");
  });

  it("adds absolute counts only after explicit opt-in", () => {
    const card = buildShareCardModel("7 天", summary, insights, true);

    expect(card.totalLine).toBe("共敲击 80 次");
    expect(card.kingLine).toBe("鼠王 A · 40 次");
  });

  it("contains no device, user, monitored app, or exact-time fields", () => {
    const card = buildShareCardModel("今天", summary, insights);

    expect(Object.keys(card)).toEqual([
      "rangeLabel", "headline", "detail", "handBalance", "busiestFinger", "sleepyKey",
    ]);
  });
});
