# TASK-015 macOS 验收记录

日期：2026-08-17。机器：macOS 15.7.7，x86_64。

## 自动验证

状态：通过。

- `npm run verify`：ESLint、TypeScript strict、Vite production build、release config、前端 32/32 与 Rust 26/26 全通过。
- Rust clippy 与 fmt：通过。
- `npm run soak:ci`：250,000 次合成按键、72 个逻辑小时通过。
- 5 个专项测试覆盖周一 09:00 边界、当周补发、开关关闭、同周去重、跨年周 ID、无数据与聚合文案。

## 原生 `.app` 实机

状态：核心路径通过，可见 banner 待人工补看。

- debug build 成功生成 `src-tauri/target/debug/bundle/macos/Moleboard.app`；后续 DMG 包装脚本失败，不影响本次 `.app` 验收，也不记为 DMG 通过。
- `.app` 以 `com.moleboard.desktop` 身份启动，通知设置默认关闭且测试按钮禁用。
- 点击开关后显示开启状态与每周一 09:00 文案，无不可用 action listener 错误。
- 点击“发送测试通知”后显示“测试通知已发出，不会占用本周键报名额”；调用前 7 天聚合查询成功，页面预置为 7 天范围。
- 应用在前景时未观察到 macOS banner；插件桌面发送 API 返回成功。最终通知中心样式仍需应用在后台时人工确认，不虚报可见性通过。
- 关闭主窗口后进程保留且窗口数为 0；再次 `open Moleboard.app` 后窗口数恢复为 1、应用 frontmost 为 true，验证 `RunEvent::Reopen`。
- 测试结束开关恢复未选中，页面显示不会继续检查或发送；随后正常退出应用。

## 桌面 action 限制

官方 JavaScript 参考暴露 `registerActionTypes`／`onAction`，但 `tauri-plugin-notification 2.3.3` 的桌面 Rust `invoke_handler` 只注册 `notify`、`request_permission` 与 `is_permission_granted`。原生实测得到 `notification.registerListener not allowed / Command not found`，因此最终实现移除了桌面不可用路径。

当前可靠交互是：通知发送时预置现有 7 天报告；系统或 Dock 重新打开隐藏应用时由 Tauri Reopen 恢复窗口。Windows toast 激活行为仍待 Windows 真机确认。
