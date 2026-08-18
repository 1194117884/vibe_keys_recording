# ADR-0002：只保存白名单快捷键小时聚合

日期：2026-08-16  
状态：已采用

## 决策

Schema v2 新增 `hourly_shortcut_counts(hour_start, shortcut, count)`，复合主键为 `(hour_start, shortcut)`。`shortcut` 只能是代码中审核过的十个语义 ID，不保存通用组合字符串。

平台监听器只把当前按键和 Meta、Control、Alt、Shift 四个布尔状态传给同步白名单过滤器。命中后立即转为固定 ID；未命中组合立即丢弃。聚合边界之外不存在按键顺序、精确时间、窗口或应用信息。

## Migration

v1 升级使用幂等 `CREATE TABLE IF NOT EXISTS` 新建快捷键表，再设置 `PRAGMA user_version = 2`。原 `hourly_key_counts` 表不重建、不复制，因此旧按键计数保持不变；历史快捷键为空，不从单键数据反推。

## 防御边界

输入层只生成白名单 ID，存储层在事务内再次验证 ID。任一未知 ID 会使整个批次回滚并返回内存重试，避免任意组合落盘。

## Rollback

回退到 schema v1 应停止写入快捷键表但保留该表，不删除用户数据。重新升级后可以继续读取；用户主动清除数据时两个聚合表一起清空。
