# TASK-018

状态：2026-08-17 完成。

目标：
用明确选择加入的方式衡量输入权限结果、7 日留存和键报查看情况，同时不收集按键统计、输入内容、设备身份或精确活动时间。

完成：

- 指标默认关闭；开启后只在 localStorage 保存加入日、最后活跃日、活跃天数、7 日留存位与四范围查看计数。
- 关闭开关或“清除全部数据”会删除指标状态并退出加入。
- 对外报告不含本机日期，只含相对天数、聚合天数、留存、权限结果和固定查看计数。
- 页面在导出前展示完整 JSON；文件只能由用户主动保存，没有自动上传或接收端。
- Rust 保存入口使用 16 KB 严格白名单 schema，拒绝未知字段、不一致数值和隐私排除位篡改。
- 未新增网络请求、安装／设备 ID、数据库表、capability 或第三方依赖。

验证：

- 完整门禁：前端 42/42、Rust 37/37、lint、typecheck、production build、release config、Clippy 与 fmt 全通过。
- 250,000 次、72 个逻辑小时 soak CI 通过。
- macOS 原生数据区默认关闭状态、禁用预览、说明文案和布局通过；冷启动页面完整。
- 9 个专项测试覆盖本机聚合、隐私报告与原生保存边界。

证据：
[`TASK-018 macOS 验收`](../../docs/verification/TASK-018-macos.md)、[`前端架构`](../../docs/architecture/frontend.md#opt-in-beta-metrics) 与 [`系统架构`](../../docs/architecture/system.md#opt-in-beta-metrics)。
