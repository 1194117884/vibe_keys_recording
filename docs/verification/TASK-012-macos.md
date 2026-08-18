# TASK-012 macOS 验收

日期：2026-08-16

环境：当前 Intel macOS 开发机，Tauri debug 应用。

## 自动验证

- `npm run verify`：通过。
- 前端：21 个测试通过；ESLint、TypeScript strict 与 Vite production build 通过。
- Rust：24 个测试通过；`cargo check` 与 `cargo clippy --all-targets -- -D warnings` 通过。
- `npm run soak:ci`：250,000 次按键、72 个逻辑小时通过。

## 状态栏实机验证

- 左键点击键盘拍地鼠图标后，原生菜单可见。
- 菜单显示非零的“今日敲击”、当前“鼠王”和格式为 `左% / 右%` 的左右手比例；实际个人聚合数不写入项目文档。
- 点击“暂停统计”后重新打开菜单，操作文字立即变成“恢复统计”；随后恢复成功。
- 从 Finder 位于前台的状态点击“打开 Moleboard”后，辅助功能树返回 `frontmost=true` 且主窗口数为 1。
- 开发实例已在验收后正常停止。

## 限制

- Windows 原生托盘菜单仍需用户真机验收。
- 关闭窗口后常驻、开机启动与静默启动属于 TASK-013，不在本任务范围。
