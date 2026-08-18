import { describe, expect, it } from "vitest";
import { rankShortcuts } from "./shortcuts";

describe("shortcut ranking", () => {
  it("ranks approved shortcuts by aggregate count", () => {
    expect(rankShortcuts({ paste: 3, copy: 8, undo: 2 }).map(({ id, count }) => ({ id, count })))
      .toEqual([{ id: "copy", count: 8 }, { id: "paste", count: 3 }, { id: "undo", count: 2 }]);
  });

  it("does not render unknown shortcut identifiers", () => {
    expect(rankShortcuts({ secret_combo: 99, copy: 1 })).toHaveLength(1);
    expect(rankShortcuts({ secret_combo: 99 })[0]).toBeUndefined();
  });

  it("returns an empty state for pre-v2 or unused data", () => {
    expect(rankShortcuts({})).toEqual([]);
  });
});
