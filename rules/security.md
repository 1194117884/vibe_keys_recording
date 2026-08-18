# Security and privacy rules

- 持久化统计只能包含时间桶、标准化键码、审核过的快捷键语义 ID、计数和用户主动启用的应用分类。
- 不持久化事件时间戳序列；最小持久化粒度为一小时。
- 快捷键只统计审核过的白名单，不保存任意组合。
- macOS Input Monitoring/Accessibility 与 Windows Hook 权限必须最小化并在 UI 中解释。
- 默认本地运行；联网功能必须独立、可关闭并获得用户明确同意。
