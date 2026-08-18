# ADR-0001：仅保存小时级按键聚合

日期：2026-08-16  
状态：已采用

补充：该决策描述 schema v1 的普通键表；schema v2 的白名单快捷键独立聚合见 ADR-0002，未改变本决策禁止逐事件数据的边界。

## 决策

使用应用私有目录中的 SQLite。唯一统计表 `hourly_key_counts` 只包含：

- `hour_start`：本地小时边界对应的 Unix 时间戳；
- `key`：标准化物理键名；
- `count`：该小时累计次数。

复合主键为 `(hour_start, key)`。禁止增加逐事件时间、字符内容或按键顺序字段。

## 写入与恢复

原生监听先写入内存小时桶，每 30 秒使用事务和 upsert 刷盘。事务失败时，整个批次合并回内存，避免覆盖新计数。意外退出最多损失尚未刷盘的 30 秒数据。

## Migration

Schema v1 使用 `PRAGMA user_version = 1`。新安装创建表；重复启动执行幂等 `CREATE TABLE IF NOT EXISTS`。

## Rollback

回退到无持久化版本时停止打开和写入数据库，保留 `moleboard.sqlite3` 文件，不自动删除用户数据。恢复该版本后可继续读取；用户主动“清除数据”才执行删除记录。
