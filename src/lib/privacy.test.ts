import { describe, expect, it } from "vitest";
import { buildBrowserExport, collectionConsent, onboardingComplete } from "./privacy";

describe("privacy controls", () => {
  it("shows onboarding unless the single local flag is exactly true", () => {
    expect(onboardingComplete(null)).toBe(false);
    expect(onboardingComplete("false")).toBe(false);
    expect(onboardingComplete("true")).toBe(true);
  });

  it("does not infer collection consent from seeing onboarding", () => {
    expect(collectionConsent(null)).toBe(false);
    expect(collectionConsent("false")).toBe(false);
    expect(collectionConsent("true")).toBe(true);
  });

  it("exports aggregates without inventing timestamps or event order", () => {
    const json = buildBrowserExport({ A: 2 }, { copy: 1 }, "json");
    expect(json).toContain('"aggregate_type": "key"');
    expect(json).toContain('"aggregate_type": "shortcut"');
    expect(json).not.toContain("hour_start");
    expect(json).not.toContain("sequence");
  });

  it("escapes aggregate names in CSV", () => {
    expect(buildBrowserExport({ 'Quote"Key': 1 }, {}, "csv")).toContain('"Quote""Key"');
  });
});
