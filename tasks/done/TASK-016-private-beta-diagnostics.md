# TASK-016

状态：2026-08-17 完成。

目标：
让 Beta 用户一键导出可用于排查环境与配置问题的 JSON 诊断包，同时从结构上保证文件不包含键位统计、快捷键统计、原始文字、输入顺序、窗口／应用／网址、文件路径或设备身份。

完成：

- 新增 Rust 白名单诊断 schema，包含日期级生成时间、版本／平台／架构与六类固定状态检查。
- Collector 提供不复制统计内容的权限／暂停状态读取；SQLite 健康检查只返回布尔结果。
- 异常摘要使用固定枚举问题码，不采集自由文本日志或底层错误详情。
- 保存入口仅接受 64 KB 内的 `.json`，严格拒绝未知字段、环境篡改和隐私排除位篡改，并由 Rust 规范化后写入。
- 数据管理区新增桌面端“导出诊断包”，保存成功明确说明不含键位统计、输入内容、窗口信息或设备身份。
- 没有新增网络请求、账号、设备标识、数据库表、通用文件系统权限或第三方依赖。

验证：

- 完整门禁：前端 32/32、Rust 31/31、lint、typecheck、production build、release config、Clippy 与 fmt 全通过。
- 250,000 次、72 个逻辑小时 soak CI 通过。
- macOS 原生页面成功启动，入口和五按钮布局无裁切／溢出。
- 专项测试证明未知或敏感字段不能进入保存 schema。

证据：
[`TASK-016 macOS 验收`](../../docs/verification/TASK-016-macos.md)、[`前端架构`](../../docs/architecture/frontend.md#first-run-and-data-controls) 与 [`系统架构`](../../docs/architecture/system.md#privacy-safe-diagnostics)。
