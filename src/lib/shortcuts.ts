import type { KeyCounts } from "./aggregation";

export interface ShortcutDefinition {
  id: string;
  label: string;
  keys: string;
}

export interface RankedShortcut extends ShortcutDefinition {
  count: number;
}

export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  { id: "copy", label: "复制", keys: "⌘/Ctrl + C" },
  { id: "paste", label: "粘贴", keys: "⌘/Ctrl + V" },
  { id: "cut", label: "剪切", keys: "⌘/Ctrl + X" },
  { id: "undo", label: "撤销", keys: "⌘/Ctrl + Z" },
  { id: "redo", label: "重做", keys: "⌘⇧Z / Ctrl+Y" },
  { id: "save", label: "保存", keys: "⌘/Ctrl + S" },
  { id: "find", label: "查找", keys: "⌘/Ctrl + F" },
  { id: "select_all", label: "全选", keys: "⌘/Ctrl + A" },
  { id: "switch_app", label: "切换应用", keys: "⌘/Alt + Tab" },
  { id: "switch_window", label: "切换窗口", keys: "⌘/Alt + `" },
];

export function rankShortcuts(counts: KeyCounts): RankedShortcut[] {
  return SHORTCUT_DEFINITIONS
    .map((definition) => ({ ...definition, count: counts[definition.id] ?? 0 }))
    .filter((shortcut) => shortcut.count > 0)
    .sort((left, right) => right.count - left.count);
}
