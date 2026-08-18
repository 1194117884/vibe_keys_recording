# TASK-020

状态：2026-08-17 进行中。

目标：
把 `src-tauri/icons/my_design/` 中的用户设计接入 Moleboard 的 macOS／Windows 应用图标与状态栏／托盘按键动画，同时保留设计源文件。

验收标准：

- `application_logo.png` 生成桌面端所需的 PNG、ICNS 和 ICO 图标。
- `status_bar_idle.png` 默认显示地鼠，`status_bar_hit.png` 在有效按键时显示，并在短暂反馈后恢复。
- 托盘派生资源保持透明背景，macOS 使用模板图适配深浅色菜单栏。
- 用户设计源文件不被覆盖；自动测试和完整工程门禁通过。
- 在当前 macOS 机器启动应用，人工确认应用图标与菜单栏两帧可见。

非目标：

- 不修改用户提供的插画内容。
- 不改变统计、权限、存储或隐私边界。
- Windows 视觉效果继续由用户真机确认。
