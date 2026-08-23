# TASK-021

状态：2026-08-23 完成代码与资产；macOS／Windows 真机视觉验收待用户确认。

目标：

- 修复 macOS 应用图标显示为正方形的问题（最低支持 10.13，10.13–10.15 不会自动圆角）。
- macOS／Windows 暗黑模式下状态栏／托盘图标变为白色，深浅色切换自适应。

根因：

- `icon.icns` 由全出血正方形设计生成，四角为白色不透明；macOS 11+ 由系统自动加圆角遮罩，但 10.13–10.15 不会，因此图标显示为正方形。
- macOS 托盘：tray-icon 0.24.2 的 `TrayIcon::set_icon` 内部硬编码 `icon_is_template=false`（已读源码确认），每次按键动画调用 `tray.set_icon()` 后模板标志丢失，菜单栏图标不再随深浅色自动变黑／白。
- Windows 托盘：系统不会自适应任务栏主题，必须自己检测深浅色并切换图标。

完成：

- 新增 `scripts/generate-brand-assets.py`：从 `icons/icon.png` 生成圆角（Apple HIG 模板半径 185/1024）＋透明角的 1024 源图 `icons/icon-macos-rounded-1024.png`，重建 `icon.icns`（16–1024 全尺寸含 @2x，PNG 块格式），并从现有 32×32 托盘帧派生白色变体。脚本幂等，输出可复现。
- macOS 托盘：所有图标切换（按键动画 hit／恢复、关闭动画）改用 `set_icon_with_as_template(..., true)`，原子地保持模板标志，由 macOS 自动按菜单栏深浅色渲染黑／白。
- Windows 托盘：新增 `windows_tray_dark_mode()`（读注册表 `HKCU\...\Themes\Personalize\SystemUsesLightTheme`，跟随“默认 Windows 模式”）；`start_tray_theme_monitor` 每 5 秒轮询一次，主题翻转时切换白色变体；启动时先读主题再建托盘，避免暗色任务栏闪烁浅色图标。
- 新增 `tray-idle-white.rgba`／`tray-hit-white.rgba`（白色＋原 alpha，编译期嵌入）；`tray_image(hit, dark)` 按当前主题选帧，动画切帧同步适配。
- `src-tauri/Cargo.toml`：windows-sys 增加 `Win32_System_Registry` feature（读注册表必需）。
- 新增 Rust 测试：四帧尺寸一致；白色变体与源帧 alpha 通道一致。
- Windows/Linux 图标保持全出血方形（Windows 任务栏／开始菜单无系统遮罩，圆角反而难看）；`my_design/` 源图未改动。

验证：

- 本机（Linux）`npm run lint`、`npm run typecheck`、`npm run test`（42/42）、`npm run beta:summary:test`、`npm run build`、`node scripts/release.mjs check` 全通过。
- `cargo check`：除既有 Linux 目标不支持 `RunEvent::Reopen`（与本次无关，macOS 上正常）外无错误。
- Windows 专属代码无法在本机全量交叉编译（缺 mingw 头文件），已将 `windows_tray_dark_mode` 原样放入独立 crate 以 `x86_64-pc-windows-gnu` target 通过 `cargo check`；windows-sys 0.61 各 API 签名与 `w!` 宏行为均对照源码核实。
- `cargo fmt --check` 通过。
- 资产校验：icns 11 个 PNG 块尺寸与像素规格全部匹配；白色变体 4096 字节且 alpha 与源一致；脚本重跑输出哈希一致。

隐私与性能：

- 不读取任何输入内容；注册表只读个人化主题键（每 5 秒一次短查询，仅在 Windows）。
- 无新增依赖（仅给既有 windows-sys 增加一个 feature）；无网络请求、无遥测。

剩余限制与待确认：

- macOS 10.13–10.15 与 macOS 11+、Windows 10/11 深浅色切换的实机视觉由用户真机确认。
- 建议验收项：Dock/Finder 图标为圆角矩形；菜单栏深色下图标为白、浅色下为黑；Windows 暗色任务栏下托盘为白色变体，切换主题约 5 秒内跟随。
