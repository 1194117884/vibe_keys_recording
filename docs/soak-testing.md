# Moleboard 长时间稳定性测试

## 隐私边界

Soak runner 是独立的 Rust 检查工程，直接复用生产 `Collector`、`Storage` 与快捷键白名单源码，但不会启动 Tauri、CGEventTap 或 Windows Hook。它只生成固定 seed 的合成聚合，数据库位于系统临时目录，结束或失败时删除 SQLite、WAL 与 SHM 文件。

报告仅包含合成总数、小时桶数量、资源用量和不变量结果，不包含真实按键、逐键顺序、窗口信息或用户数据库路径。

## 快速确定性验证

```sh
npm run soak:ci
```

默认生成 250,000 次合成按键，覆盖 72 个逻辑小时、两次跨日恢复和一次确定性刷盘失败。重复运行时 seed 和最终计数应一致。

## 当前机器真实墙钟验证

一分钟 smoke：

```sh
npm run soak:realtime
```

完整八小时：

```sh
npm run soak:8h
```

报告分别写入 `artifacts/soak/realtime.json` 与 `artifacts/soak/8h.json`。runner 启动时先写入带进程 ID 的 `running` 状态，成功或失败后原位更新。进程每秒通过系统只读进程查询采样 RSS；macOS/Linux 使用 `ps`，Windows 使用 PowerShell `Get-Process`。

## 验收规则

- `generatedKeyPresses == storedKeyPresses`。
- `injectedFlushFailures == 1`。
- `temporaryDatabaseDeleted == true`。
- 加速报告中的五项 `invariants` 全部存在；未实际跨日的实时报告会明确写入 `crossDayRecoveryExercised: false`，不会冒充跨日验收。runner 任一比较失败都会返回非零退出码。
- 八小时报告需人工查看 `rssStartBytes`、`rssPeakBytes`、`rssEndBytes` 与 `rssGrowthBytes`。RSS 峰值可以因 SQLite/allocator 缓存高于起点，但终点不应持续单调逼近峰值；若增长明显，延长采样后再定位。
- Windows 必须在 Windows 10/11 真机运行，未取得报告前不得标记 Windows 八小时验收完成。
