import { describe, expect, it } from "vitest";
import { animationsEnabled, parseAnimationMode } from "./animation";

describe("animation preferences", () => {
  it("follows the system reduced-motion preference by default", () => {
    expect(animationsEnabled("system", false)).toBe(true);
    expect(animationsEnabled("system", true)).toBe(false);
  });

  it("supports explicit on and off overrides", () => {
    expect(animationsEnabled("on", true)).toBe(true);
    expect(animationsEnabled("off", false)).toBe(false);
  });

  it("falls back to system for invalid stored values", () => {
    expect(parseAnimationMode("fast")).toBe("system");
    expect(parseAnimationMode(null)).toBe("system");
  });
});
