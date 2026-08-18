# TASK-003

状态：2026-08-16 完成。

目标：
增加 SQLite 小时级聚合存储和查询。

完成：

- Schema v1 与幂等 migration。
- 30 秒批量刷盘、事务 upsert 和失败批次恢复。
- 按本地日期边界查询今天、7 天、30 天和全部数据。
- 清除数据及 JSON/CSV 导出命令。
- 启动恢复今日计数和时间范围 UI。
- 正常启动时在应用私有目录成功创建 SQLite/WAL。

隐私验证：
唯一统计表只有 `hour_start`、`key`、`count`，不存在逐键事件或输入顺序。

自动验证：
9 个 Rust 测试、3 个前端测试、lint、typecheck、生产构建和真实 Tauri 启动均通过。
