# TASK-020 本机验收

日期：2026-08-17  
机器：macOS 15.7.7，Intel x86_64

## 资源检查

- 用户源图：`application_logo.png`、`hd_image_idle.png`、`hd_image_hit.png`、`status_bar_idle.png`、`status_bar_hit.png` 均保留在 `src-tauri/icons/my_design/`。
- 应用图标：生成 32／64／128／256／512 PNG、macOS ICNS、Windows ICO 与 Windows Square 图标。
- 状态栏：idle／hit PNG 均为 32×32 RGBA；对应原始 RGBA 均为 4096 字节。
- Rust 单测在编译期和运行期确认两帧尺寸、像素长度一致。
- 源图 SHA-256 在接入前后保持一致。

## 自动门禁

执行 `npm run verify`：

- ESLint：通过，0 warning。
- TypeScript：通过。
- Vitest：10 个文件，42 项测试通过。
- Beta 离线汇总：3 项测试通过。
- Vite production build：通过。
- Release configuration：通过。
- Cargo check：通过。
- Rust：38 项测试通过，其中新增托盘资源测试 1 项。

额外执行：

- `cargo clippy --offline --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`：通过。
- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`：通过。

## macOS 实机视觉

- `npm run tauri -- dev` 成功启动应用。
- 首页高清 idle 地鼠与现有暖色背景融合正常，没有明显白色方形边界。
- 顶部品牌区的透明地鼠小标在 50×50 布局内清晰可辨。
- 菜单栏显示新的 idle 地鼠轮廓；启用 Template Icon 后由 macOS 处理菜单栏主题颜色。
- 未用模拟按键捕获 hit 截图，避免向用户现有本地统计写入测试计数；hit 使用与 idle 相同的已验证嵌入和切帧路径。

## 隐私与性能

- 没有修改输入采集、统计、数据库或权限逻辑。
- 没有新增依赖、网络请求或遥测。
- 32×32 RGBA 在编译时嵌入；托盘切帧不读取磁盘、不解码 PNG，也不分配像素缓冲区。

## 待用户验证

- Windows 10／11 托盘 idle／hit 对比度。
- Windows 安装后任务栏、Start Menu、卸载器与文件属性中的新图标。
