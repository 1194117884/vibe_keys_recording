# TASK-017

状态：2026-08-17 完成。

目标：
让 ANSI、ISO、JIS 和采用自定义键帽排列的用户看到与自己键盘一致的热力图，同时保持现有“只统计实体位置聚合、不解析输入文字”的隐私边界。

完成：

- 新增 ANSI、ISO、JIS 三套稳定 `id + label` 键盘布局与页面选择器。
- macOS 新增 ISO Section、JIS Yen／Underscore／Eisu／Kana；Windows 新增 OEM 102、Kana／Convert／NonConvert 映射。
- 平台字符不确定的 OEM／ISO 键使用 `IntlKey`，不通过输入法或字符翻译猜测内容。
- 自定义布局支持固定键 ID 排列与短键帽别名；严格限制长度、行数、每行键数和标签长度，未知 ID 不保存。
- 布局与自定义文本仅存 localStorage；切换不会修改、复制或清除 SQLite 聚合。
- 国际键已加入前端手指负荷和 Rust 托盘左右手模型，实体位置语义一致。

验证：

- 完整门禁：前端 37/37、Rust 33/33、lint、typecheck、production build、release config、Clippy 与 fmt 全通过。
- 250,000 次、72 个逻辑小时 soak CI 通过。
- macOS 原生页面确认 ANSI 入口；ISO／JIS 实测 `clientWidth = scrollWidth = 1040px`，无横向溢出。
- 自定义无效输入拒绝、合法短标签套用及刷新恢复均通过。

证据：
[`TASK-017 macOS 验收`](../../docs/verification/TASK-017-macos.md)、[`前端架构`](../../docs/architecture/frontend.md#keyboard-layouts) 与 [`系统架构`](../../docs/architecture/system.md#international-keyboard-keys)。
