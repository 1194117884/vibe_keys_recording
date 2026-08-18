# TASK-013 macOS 验收

日期：2026-08-17

环境：当前 Intel macOS 开发机，Tauri debug 应用。

## 自动验证

- `npm run verify`：通过；ESLint、TypeScript strict、21 个前端测试、production build、release 配置、`cargo check` 与 26 个 Rust 测试全部通过。
- `cargo fmt --check --manifest-path src-tauri/Cargo.toml`：通过。
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`：通过。
- `npm run soak:ci`：250,000 次按键、72 个逻辑小时通过。
- 生命周期单元测试确认只有精确的 `--hidden` 参数触发静默启动，且只有主窗口的关闭请求会改为隐藏。

## 生命周期实机验证

- 普通启动后主窗口可见且存在。
- 点击窗口关闭按钮后，窗口数变为 0，进程和状态栏图标继续存在。
- 从状态栏点击“打开 Moleboard”后，主窗口恢复为 `visible=true`、`frontmost=true`；macOS 使用 AppKit 激活以避免窗口只显示但不置前。
- 使用 `npm run tauri -- dev -- -- --hidden` 启动时，主窗口为 `visible=false`、`frontmost=false`、窗口数为 0，状态栏菜单仍可使用；从状态栏可恢复并聚焦窗口。
- 开发实例在验收后正常停止，用户原有登录启动状态保持关闭。

## 登录启动开关

- 开关默认关闭；读取、开启、关闭命令由官方 Tauri autostart 插件提供，启动项固定附带 `--hidden`。
- 当前 UI 自动化无法稳定操作 WebView 内的 checkbox，因此没有把 LaunchAgent 的实际创建／删除误记为实机通过。发布前需人工点选一次：开启后确认启动项含 `--hidden`，关闭后确认启动项消失。

## Windows

状态：等待 Windows 10/11 真机。需要验证开关创建／移除登录启动项、登录后无窗口闪现、关闭窗口常驻、托盘恢复窗口及托盘退出进程。
