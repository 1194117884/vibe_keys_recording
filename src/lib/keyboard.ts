export type KeyboardLayoutId = "ansi" | "iso" | "jis" | "custom";

export interface KeyboardKey {
  id: string;
  label: string;
}

export interface KeyboardLayout {
  id: KeyboardLayoutId;
  name: string;
  rows: KeyboardKey[][];
}

export interface CustomLayoutResult {
  layout: KeyboardLayout | null;
  error: string;
}

export const KEYBOARD_LAYOUT_STORAGE_KEY = "moleboard.keyboard-layout";
export const CUSTOM_LAYOUT_STORAGE_KEY = "moleboard.custom-keyboard-layout";

const LABELS: Record<string, string> = {
  IntlKey: "<>\\",
  IntlYen: "¥",
  IntlRo: "ろ",
  Eisu: "英数",
  Kana: "かな",
  Convert: "変換",
  NonConvert: "無変換",
};

const ANSI_ROWS = [
  ["Esc", "`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "Backspace"],
  ["Tab", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "\\"],
  ["CapsLock", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "Enter"],
  ["Shift", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "Shift"],
  ["Control", "Alt", "Meta", "Space", "Meta", "Alt", "←", "↑", "↓", "→"],
];

const ISO_ROWS = [
  ANSI_ROWS[0],
  ["Tab", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "Enter"],
  ["CapsLock", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "\\", "Enter"],
  ["Shift", "IntlKey", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "Shift"],
  ANSI_ROWS[4],
];

const JIS_ROWS = [
  ["Esc", "`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "IntlYen", "Backspace"],
  ["Tab", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "Enter"],
  ["CapsLock", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "\\", "Enter"],
  ["Shift", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "IntlRo", "Shift"],
  ["Control", "Alt", "Meta", "Eisu", "NonConvert", "Space", "Convert", "Kana", "Meta", "Alt", "←", "↑", "↓", "→"],
];

function toKeys(rows: readonly (readonly string[])[]): KeyboardKey[][] {
  return rows.map((row) => row.map((id) => ({ id, label: LABELS[id] ?? id })));
}

export const KEYBOARD_LAYOUTS: Record<Exclude<KeyboardLayoutId, "custom">, KeyboardLayout> = {
  ansi: { id: "ansi", name: "ANSI", rows: toKeys(ANSI_ROWS) },
  iso: { id: "iso", name: "ISO", rows: toKeys(ISO_ROWS) },
  jis: { id: "jis", name: "JIS", rows: toKeys(JIS_ROWS) },
};

export const KEYBOARD_KEYS = [
  ...new Set(Object.values(KEYBOARD_LAYOUTS).flatMap((layout) => layout.rows.flatMap((row) => row.map((key) => key.id)))),
];

const SUPPORTED_KEYS = new Set(KEYBOARD_KEYS);
const MAX_SOURCE_LENGTH = 2_000;
const MAX_ROWS = 6;
const MAX_KEYS_PER_ROW = 24;
const MAX_LABEL_LENGTH = 12;

export const DEFAULT_CUSTOM_LAYOUT = ANSI_ROWS.map((row) => row.join(" ")).join("\n");

export function parseKeyboardLayoutId(value: string | null): KeyboardLayoutId {
  return value === "iso" || value === "jis" || value === "custom" ? value : "ansi";
}

export function parseCustomLayout(source: string): CustomLayoutResult {
  if (source.length === 0 || source.length > MAX_SOURCE_LENGTH) {
    return { layout: null, error: "自定义布局需为 1–2000 个字符。" };
  }
  const sourceRows = source.split(/\r?\n/).filter((row) => row.trim().length > 0);
  if (sourceRows.length === 0 || sourceRows.length > MAX_ROWS) {
    return { layout: null, error: "自定义布局需包含 1–6 行。" };
  }

  const rows: KeyboardKey[][] = [];
  for (const sourceRow of sourceRows) {
    const tokens = sourceRow.trim().split(/\s+/);
    if (tokens.length > MAX_KEYS_PER_ROW) {
      return { layout: null, error: "每行最多可以放 24 个键。" };
    }
    const row: KeyboardKey[] = [];
    for (const token of tokens) {
      const separator = token.indexOf("=");
      const id = separator > 0 ? token.slice(0, separator) : token;
      const label = separator > 0 ? token.slice(separator + 1) : LABELS[id] ?? id;
      if (!SUPPORTED_KEYS.has(id)) {
        return { layout: null, error: `不支持的键 ID：${id}` };
      }
      if (label.length === 0 || label.length > MAX_LABEL_LENGTH) {
        return { layout: null, error: `键 ${id} 的标签需为 1–12 个字符。` };
      }
      row.push({ id, label });
    }
    rows.push(row);
  }

  return {
    layout: { id: "custom", name: "自定义", rows },
    error: "",
  };
}

export function resolveKeyboardLayout(id: KeyboardLayoutId, customSource: string): KeyboardLayout {
  if (id !== "custom") return KEYBOARD_LAYOUTS[id];
  return parseCustomLayout(customSource).layout ?? KEYBOARD_LAYOUTS.ansi;
}
