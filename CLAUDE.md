# Moleboard Engineering Guide

## 1. Project identity

Moleboard（键出没）是 macOS/Windows 本地优先的趣味按键统计工具。用户敲真实键盘时，虚拟键盘拍下地鼠；产品只分析聚合次数与人体工学负荷，绝不保存输入内容或可还原的按键序列。

架构为 Tauri 2 + Rust 原生采集/聚合层 + React/TypeScript 展示层 + SQLite 持久化层。

## 2. Engineering principles

1. 隐私正确性高于功能数量。
2. 常驻性能和稳定性高于动画炫技。
3. 原始事件只存在内存，持久层最细粒度为小时聚合。
4. UI 不得直接访问平台原始按键事件。
5. 跨平台核心共享，系统权限与 Hook 必须按平台隔离。
6. 用可解释规则生成洞察，不把健康估算包装成医疗结论。
7. 小步交付；没有现实用例时不新增抽象。

## 3. Workflow

开始任务前阅读相关文档和当前 task；先写可验证计划，经用户已授权后小步实现；每步执行 lint、typecheck、test、build；结束时更新任务状态和 `.ai/memory.md`。

## 4. Context rules

- 改 UI 前读 `docs/architecture/frontend.md` 和 `rules/frontend.md`。
- 改原生监听、存储或数据模型前读 `docs/architecture/system.md` 和 `rules/security.md`。
- 改依赖、构建或发布配置前读全部 `rules/`，说明必要性后再改。
- 开始任何功能前读 `tasks/doing/`；完成后移至 `tasks/done/`。

## 5. Coding rules

遵守 `rules/coding-rules.md`。TypeScript strict；Rust 不允许未解释的 `unsafe`；平台 API 留在 `src-tauri/src/input/`；共享统计逻辑必须有单元测试。

## 6. Safety rules

- 禁止保存普通按键的顺序、原文、窗口标题、剪贴板或密码字段内容。
- 未经明确批准，不增加遥测、账户、联网同步或第三方分析。
- 数据库 schema、权限声明和代码签名配置属于敏感变更，修改时必须提供迁移或回滚说明。
- 不在日志中打印原始按键事件。

## 7. Verification

本地质量门禁依次为：lint → typecheck → unit tests → frontend build → Rust check。任何失败都不得宣称完成。

## 8. Task output

每次交付说明：完成内容、验证命令及结果、隐私/性能影响、剩余限制和下一任务。
