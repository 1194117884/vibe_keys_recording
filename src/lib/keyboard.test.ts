import { describe, expect, it } from "vitest";
import {
  DEFAULT_CUSTOM_LAYOUT,
  KEYBOARD_LAYOUTS,
  parseCustomLayout,
  parseKeyboardLayoutId,
  resolveKeyboardLayout,
} from "./keyboard";

describe("keyboard layouts", () => {
  it("provides stable international key IDs in ISO and JIS presets", () => {
    const isoIds = KEYBOARD_LAYOUTS.iso.rows.flat().map((key) => key.id);
    const jisIds = KEYBOARD_LAYOUTS.jis.rows.flat().map((key) => key.id);

    expect(isoIds).toContain("IntlKey");
    expect(jisIds).toEqual(expect.arrayContaining(["IntlYen", "IntlRo", "Eisu", "Kana", "Convert", "NonConvert"]));
  });

  it("parses a custom geometry with short local labels", () => {
    const result = parseCustomLayout("Esc Q=' W=, E=. Backspace\nShift IntlKey=§ Space Shift");

    expect(result.error).toBe("");
    expect(result.layout?.rows[0]).toEqual([
      { id: "Esc", label: "Esc" },
      { id: "Q", label: "'" },
      { id: "W", label: "," },
      { id: "E", label: "." },
      { id: "Backspace", label: "Backspace" },
    ]);
    expect(result.layout?.rows[1][1]).toEqual({ id: "IntlKey", label: "§" });
  });

  it("rejects unknown IDs and oversized labels without a partial layout", () => {
    expect(parseCustomLayout("A PasswordField").layout).toBeNull();
    expect(parseCustomLayout("A=1234567890123").layout).toBeNull();
  });

  it("falls back safely for invalid stored preferences", () => {
    expect(parseKeyboardLayoutId("unknown")).toBe("ansi");
    expect(resolveKeyboardLayout("custom", "MysteryKey")).toBe(KEYBOARD_LAYOUTS.ansi);
    expect(parseCustomLayout(DEFAULT_CUSTOM_LAYOUT).layout?.rows).toEqual(KEYBOARD_LAYOUTS.ansi.rows);
  });
});
