# TASK-014 本地验收记录

日期：2026-08-17。机器：macOS 15.7.7，x86_64；浏览器预览与 Tauri 共用同一 React 页面。

## 自动验证

状态：通过。

- `npm run verify`：ESLint、TypeScript strict、Vite production build、release config、前端 27/27 与 Rust 26/26 全通过。
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`：通过。
- `cargo fmt --check --manifest-path src-tauri/Cargo.toml`：通过。
- `npm run soak:ci`：250,000 次合成按键、72 个逻辑小时通过。

成就专项 6 个测试覆盖：

- 空聚合固定产生 10 个冬眠成就，连续与活跃日均为零。
- 累计敲击、指定键、26 个字母与白名单快捷键在精确门槛解锁。
- NaN、Infinity、负数、零值、无效时间桶和未来时间桶不产生进度。
- 同一天多个小时只算一个活跃日；跨月份连续正确。
- 今天尚未输入时，连续纪录允许结束于昨天；断档后当前与最佳值分别计算。

## 页面实测

状态：通过。

- 仪表板展示 10 张成就卡、当前连续、最佳连续与解锁数。
- 1180px 主内容区域中为 5 × 2 排列；实测单卡约 200 × 154px，`scrollWidth < width`、`scrollHeight < height`，没有裁切或溢出。
- 解锁与冬眠不只依赖颜色，同时显示文字、图标和数值进度。
- 10 个进度均以 `role=progressbar` 暴露名称、当前值与目标值。
- 点击“清除全部数据”并二次确认后，页面消息为“全部本地统计已清除，当前与历史范围均已归零。”；当前连续 0、最佳连续 0、解锁 0/10，已解锁卡数量为 0。

## 隐私与一致性检查

- 未新增数据库表、schema migration、网络请求、账号、解锁日期或成就副本。
- 所有成就只读取既有 `counts`、`shortcuts` 与 `hourlyTotals`。
- 原生历史刷新在输入停顿 800ms 后进行，避免持续输入时高频 SQLite flush。
- 刷新请求带 generation；清除动作会取消定时器并使在途旧响应失效，旧成就不能在清除后回写。
- 活跃日按读取时的本机日历时区解释既有小时桶；跨设备／跨时区同步不在当前本地产品范围内。
