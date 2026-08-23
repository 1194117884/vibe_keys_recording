# TASK-022

状态：2026-08-23 完成代码；macOS 真机验收待用户确认。

目标：

- 后台常驻时 Moleboard 不占用 Cmd+Tab 应用切换器与 Dock，只有打开面板时才出现。

方案：

- macOS `NSApplication.setActivationPolicy` 动态切换：
  - 窗口可见（打开面板/正常启动）→ `.Regular`（Dock 图标 + Cmd+Tab 可见）。
  - 窗口隐藏（点红点收起、`--hidden` 静默启动）→ `.Accessory`（完全退出 Cmd+Tab 与 Dock），通过菜单栏图标唤出。
- 挂载点：`show_main_window`（→Regular）、启动 `--hidden` 分支（→Accessory）、`CloseRequested` 收起分支（→Accessory，仅在 `window.hide()` 成功后）。
- 仅 macOS；Windows 隐藏窗口本来就不出现在任务栏/Alt+Tab。

验证：

- `cargo fmt --check` 通过；`cargo check` 仅剩既有 Linux `RunEvent::Reopen` 错误（与本次无关）。
- objc2-app-kit 0.3.2 源码核实 `setActivationPolicy` 签名与 `Regular/Accessory` 常量；调用模式与既有 `activateIgnoringOtherApps` 一致（均为 safe 方法）。

剩余限制：

- 面板可见时按 Cmd+H 隐藏应用不会切换回 Accessory（macOS 无统一"应用被隐藏"事件），此时仍会留在 Cmd+Tab；关窗或再次打开面板后恢复正常。如后续需要可监听 `NSApplicationDidHideNotification`。
