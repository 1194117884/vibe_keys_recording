# TASK-015

状态：2026-08-17 完成，Windows 通知可见性待真机。

目标：
由常驻的 Moleboard 在本机生成每周键报通知；用户明确开启后，每周最多一次，关闭后不再检查或发送。

完成：

- 接入官方 Tauri 2 notification 插件与最小 capability，macOS／Windows 共用同一通知入口。
- 每周通知默认关闭；只有用户开启动作才检查／请求系统权限，系统权限被撤销时自动关闭设置。
- 每周一 09:00 本机时间后发送最近 7 天聚合摘要；错过时当周下次启动补发，同一周最多一次。
- 通知只包含总敲击、鼠王与鼠王次数；无统计数据不发送。
- 开关与最后发送周 ID 只保存在 WebView localStorage，不保存通知正文或另一份统计。
- 常驻 WebView 每 15 分钟检查一次；关闭开关立即清理 interval，在途查询用 `disposed` 阻止发送。
- 自动／测试通知发送前把现有页面预置为 7 天范围；测试通知不写入每周去重纪录。
- macOS 增加 `RunEvent::Reopen`：关闭窗口常驻后，从系统重新打开应用可恢复并聚焦唯一主窗口。
- 官方插件桌面后端不实现 action listener；已移除不可用的自定义通知动作，不采用第三方通知插件或虚报支持。

验证：

- 排程专项测试 5/5；完整门禁前端 32/32、Rust 26/26、lint、typecheck、build、release config、clippy、fmt 全通过。
- 250,000 次、72 逻辑小时 soak CI 通过。
- macOS debug `.app` 实机：开关开启／关闭、测试通知调用、状态文案、7 天预置与关窗后 Reopen 均通过；测试结束已恢复关闭并退出应用。

待补：

- macOS 前景运行时系统未展示 banner；需在后台／通知中心人工确认最终可见样式。
- Windows 10/11 需真机确认 toast 可见性、应用重新打开与 7 天页面。

证据：
[`TASK-015 macOS 验收`](../../docs/verification/TASK-015-macos.md)、[`前端架构`](../../docs/architecture/frontend.md#weekly-local-notifications) 与 [`系统架构`](../../docs/architecture/system.md#local-notifications)。
