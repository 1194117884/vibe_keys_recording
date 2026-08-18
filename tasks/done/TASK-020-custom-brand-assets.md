# TASK-020

状态：2026-08-17 完成。

目标：
把 `src-tauri/icons/my_design/` 中的用户设计接入 Moleboard 的 macOS／Windows 应用图标、窗口主视觉与状态栏／托盘按键动画，同时保留设计源文件。

验收标准：

- `application_logo.png` 生成桌面端所需的 PNG、ICNS 和 ICO 图标。
- `status_bar_idle.png` 默认显示地鼠，`status_bar_hit.png` 在有效按键时显示，并在短暂反馈后恢复。
- 托盘派生资源保持透明背景，macOS 使用模板图适配深浅色菜单栏。
- 高清 idle／hit 帧替换窗口内旧的 CSS 图形，且两帧提前加载。
- 用户设计源文件不被覆盖；自动测试和完整工程门禁通过。
- 在当前 macOS 机器启动应用，人工确认窗口主视觉与菜单栏图标可见。

完成：

- 从 `application_logo.png` 生成并替换 Tauri 桌面 PNG、`icon.icns`、`icon.ico` 与 Windows Square 图标。
- 从 400×400 透明状态栏源图生成 32×32 idle／hit PNG；再派生固定 4096 字节 RGBA，编译时嵌入 Rust，避免运行时解码和新增依赖。
- `TrayIconBuilder` 在 macOS 使用 Template Icon；既有 110ms 按键反馈与动画开关保持不变。
- React 品牌小标使用状态栏两帧，首页主视觉使用高清两帧；两张图片同时渲染并切换透明度，首次按键不会临时加载 hit 图。
- 删除旧的 Rust 像素方块托盘绘制和前端 CSS 地鼠占位图。
- 保留 `my_design` 五张源图，完成前后 SHA-256 一致。

限制：

- Windows 托盘在系统深浅色主题中的对比度、安装后 Start Menu／任务栏图标仍待用户真机确认。
- 高清前端两帧合计约 3 MB；当前本地桌面应用可接受，若以后重视安装体积再在不改变视觉的前提下压缩。

验证：

- `npm run verify`：前端 42/42、Node 3/3、Rust 38/38，lint、typecheck、production build、release config 与 Cargo check 全通过。
- `cargo clippy --offline --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`：通过。
- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`：通过。
- 当前 macOS 15.7.7 Intel 开发版启动成功；窗口 idle 主视觉、顶部品牌小标和菜单栏地鼠图标可见。

证据：[`TASK-020 本机验收`](../../docs/verification/TASK-020-local.md)。
